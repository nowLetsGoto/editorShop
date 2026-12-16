import fs from 'node:fs';
import path from 'node:path';
import type { GitStatus } from '../../shared/protocol';

/** 一次 git 操作会连写 HEAD、index、refs 多个条目，合并成一次通知，别让面板刷 N 次。 */
const COALESCE_MS = 180;

interface Closeable {
  close(): void;
}

/**
 * 监视单个目录的变化。目标不存在时返回 undefined——由调用方决定兜底方式，
 * 这里不重试：重试要么靠定时器空转，要么靠子进程探测，两者都违背「空闲不做事」。
 */
function watchDirectory(target: string, onChange: (filename: string | undefined) => void): Closeable | undefined {
  let watcher: fs.FSWatcher;
  try {
    // persistent: false —— 只有 GUI 活着才有意义，不该拦着进程退出。
    watcher = fs.watch(target, { persistent: false }, (_event, filename) => onChange(filename ?? undefined));
  } catch {
    return undefined;
  }
  const close = (): void => {
    try {
      watcher.close();
    } catch {
      // 已因 error 关闭：忽略。
    }
  };
  watcher.on('error', close);
  return { close };
}

/**
 * 需要监视的目录：`.git` 本身与它的 `refs`。
 *
 * macOS 的 fs.watch 对目录是非递归的，只盯 `.git` 收不到 `.git/refs/heads/main` 的写入，
 * 所以 refs 要单独下一层。路径一律用 git 自己给的绝对路径，不拼 `${root}/.git`——
 * worktree、submodule、`core.worktree` 都会让 .git 不在期望的位置。
 *
 * 不枚举 `.git` 里的具体文件（index / HEAD / ORIG_HEAD / MERGE_HEAD …）：git 一次操作会
 * 连写多个，盯目录一次就够，也不用维护一份迟早漏项的白名单。
 */
export function gitWatchTargets(gitDir: string, commonDir: string): string[] {
  return [...new Set([
    gitDir,
    path.join(gitDir, 'refs'),
    commonDir,
    path.join(commonDir, 'refs')
  ])];
}

interface RepoWatch {
  root: string;
  listeners: Set<(status: GitStatus) => void>;
  watches: Closeable[];
  /** git 目录尚不可用时的兜底：盯住的父目录（等 `.git` 出现或被重建）。 */
  fallback?: Closeable;
  /** 最近一次已广播（或已被 IPC 登记）的状态快照，用于抑制自身写入引起的回声。 */
  snapshot?: string;
  running: boolean;
  dirty: boolean;
  closed: boolean;
  attaching: boolean;
}

export interface GitWatchOptions {
  /** 解析仓库的 git 目录；返回 undefined 表示当前不是仓库。 */
  resolveDirectories(root: string): Promise<{ gitDir: string; commonDir: string } | undefined>;
  /** 读一次完整状态。失败时不会广播，异常在这里被吞掉。 */
  readStatus(root: string): Promise<GitStatus>;
  /** 目录监视的实现（测试注入用）；默认走 fs.watch。 */
  watchDirectory?(target: string, onChange: (filename: string | undefined) => void): Closeable | undefined;
}

/**
 * 仓库级变化推送。
 *
 * 存在的理由：终端里的 `git commit` / `git push` 不经过本应用，主进程原先只按窗口焦点
 * 刷新状态——终端就在同一个窗口里，焦点从没离开过，于是提交完侧栏还挂着旧的文件列表。
 *
 * 两条设计约束：
 * 1. **按内容去重**，不按时间窗口静默。应用自己跑的 `git status` 也会刷新 `.git/index`，
 *    若只靠「屏蔽自己 500ms」，就会把用户在同一秒里的真实提交一起吞掉。
 *    去重后回声自然终止（重读到同样内容 → 不广播），也不依赖计时。
 * 2. **推送完整状态**，不只是「变了」的信号：渲染层拿到就能直接替换，不必再往返一次 IPC。
 */
export class GitWatchService {
  private readonly repos = new Map<string, RepoWatch>();

  constructor(private readonly options: GitWatchOptions) {}

  /**
   * 订阅某个根目录的变化。多个窗口订阅同一个仓库时共用一套监视器，只多挂一个监听者。
   * 返回取消函数；最后一个订阅者离开时关闭监视器。
   */
  subscribe(root: string, listener: (status: GitStatus) => void): () => void {
    let repo = this.repos.get(root);
    if (!repo) {
      repo = { root, listeners: new Set(), watches: [], running: false, dirty: false, closed: false, attaching: false };
      this.repos.set(root, repo);
      void this.attach(repo);
    }
    repo.listeners.add(listener);
    const current = repo;
    return () => {
      current.listeners.delete(listener);
      if (current.listeners.size > 0) return;
      this.dispose(root, current);
    };
  }

  /**
   * 记录一次「已知的当前状态」：IPC 读状态时顺手登记，这样紧接着由自己写入触发的
   * 监视事件重读到同样内容就会静默，省掉一次无意义的广播。
   */
  remember(root: string, status: GitStatus): void {
    const repo = this.repos.get(root);
    if (repo) repo.snapshot = snapshotOf(status);
  }

  /** 释放全部监视器（窗口销毁 / 应用退出）。 */
  disposeAll(): void {
    for (const [root, repo] of [...this.repos]) this.dispose(root, repo);
  }

  private dispose(root: string, repo: RepoWatch): void {
    repo.closed = true;
    for (const watch of repo.watches.splice(0)) watch.close();
    repo.fallback?.close();
    repo.fallback = undefined;
    // 只有还停留在同一实例时才删：期间可能已被重新订阅并换成新实例。
    if (this.repos.get(root) === repo) this.repos.delete(root);
  }

  /**
   * 建立（或补齐）监视目标。失败时不轮询重试，改为盯住仓库根目录：
   * `.git` 被创建、被删掉重建、或目录暂时不可读时，根目录的变动都会把我们叫回来再试一次。
   */
  private async attach(repo: RepoWatch): Promise<void> {
    if (repo.closed || repo.attaching) return;
    repo.attaching = true;
    try {
      const directories = await this.options.resolveDirectories(repo.root).catch(() => undefined);
      if (repo.closed) return;
      for (const watch of repo.watches.splice(0)) watch.close();
      repo.fallback?.close();
      repo.fallback = undefined;

      const targets = directories ? gitWatchTargets(directories.gitDir, directories.commonDir) : [];
      // 注入点：测试用它替换 fs.watch，避免依赖真实文件系统事件的时序。
      const watch = this.options.watchDirectory ?? watchDirectory;
      let attached = 0;
      for (const target of targets) {
        const entry = watch(target, () => void this.flush(repo));
        if (entry) {
          repo.watches.push(entry);
          attached += 1;
        }
      }
      // 一个都没挂上（不是仓库 / .git 刚被删）：盯父目录本身。
      // 只在文件名是 `.git` 时重试，免得普通文件保存也去解析一次仓库。
      // 注意空数组也得走这条路：`0 < 0` 为假，漏掉这一条就再也不会有下次机会。
      if (targets.length === 0 || attached < targets.length) {
        repo.fallback = watch(repo.root, (filename) => {
          if (filename === undefined || filename === '.git') void this.attach(repo);
        });
      }
    } finally {
      repo.attaching = false;
    }
  }

  /** 合并同一批事件；同时只跑一个重读，期间的后续事件用 dirty 记下、结束后补跑一次。 */
  private async flush(repo: RepoWatch): Promise<void> {
    if (repo.closed || repo.listeners.size === 0) return;
    if (repo.running) {
      repo.dirty = true;
      return;
    }
    repo.running = true;
    try {
      // 让同一个操作里的连写落在一次重读里。
      await new Promise<void>((resolve) => { setTimeout(resolve, COALESCE_MS); });
      if (repo.closed) return;
      const status = await this.options.readStatus(repo.root);
      if (repo.closed) return;
      const next = snapshotOf(status);
      if (next === repo.snapshot) return;
      repo.snapshot = next;
      // 先复制再遍历：监听者可能在回调里取消订阅（例如窗口正在关闭）。
      for (const listener of [...repo.listeners]) listener(status);
    } catch {
      // 读状态失败（权限、index.lock 竞争）：不广播，等下一次事件。
    } finally {
      repo.running = false;
      if (repo.dirty) {
        repo.dirty = false;
        void this.flush(repo);
      }
    }
  }
}

/**
 * 状态的稳定快照：只比较「面板会显示的东西」。
 * identity 一并计入——用户在终端里刚配好 user.name 也该让面板更新。
 */
function snapshotOf(status: GitStatus): string {
  return JSON.stringify([
    status.isRepo,
    status.repoRoot,
    status.branch ?? '',
    status.upstream ?? '',
    status.ahead,
    status.behind,
    status.truncated,
    status.identity.name ?? '',
    status.identity.email ?? '',
    status.changes.map((change) => [change.path, change.kind, change.staged, change.origPath ?? ''])
  ]);
}
