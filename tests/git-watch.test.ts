import { describe, expect, it, vi } from 'vitest';
import { GitWatchService, gitWatchTargets } from '../loadFix/services/git-watch';
import type { GitStatus } from '../shared/protocol';

// 监视器不碰真实文件系统：这里注入一个假 watch，手动触发变更，专测
// 「合并、去重、去回声、取消订阅后不再推送」这几条逻辑。
interface FakeWatch {
  target: string;
  emit: (filename?: string) => void;
  close: ReturnType<typeof vi.fn>;
}

function makeHarness(options: {
  directories?: { gitDir: string; commonDir: string } | undefined;
  statuses: GitStatus[];
}) {
  const watches: FakeWatch[] = [];
  let readCount = 0;
  const service = new GitWatchService({
    resolveDirectories: async () => options.directories,
    readStatus: async () => {
      const status = options.statuses[Math.min(readCount, options.statuses.length - 1)];
      readCount += 1;
      return status;
    },
    watchDirectory: (target, onChange) => {
      const entry: FakeWatch = { target, emit: (filename) => onChange(filename), close: vi.fn() };
      watches.push(entry);
      return entry;
    }
  });
  return { service, watches, reads: () => readCount };
}

function statusWith(branch: string, changes: string[] = []): GitStatus {
  return {
    isRepo: true,
    repoRoot: '/repo',
    branch,
    upstream: 'origin/main',
    ahead: 0,
    behind: 0,
    truncated: false,
    identity: { name: '测试用户', email: 'test@example.com' },
    changes: changes.map((file) => ({ path: file, kind: 'modified', staged: false }))
  };
}

/** 等合并窗口（180ms）过去，让 flush 完成。 */
async function settle(): Promise<void> {
  await new Promise((resolve) => { setTimeout(resolve, 260); });
}

const directories = { gitDir: '/repo/.git', commonDir: '/repo/.git' };

describe('gitWatchTargets', () => {
  it('watches .git and refs, deduplicated when git dir equals common dir', () => {
    expect(gitWatchTargets('/repo/.git', '/repo/.git')).toEqual(['/repo/.git', '/repo/.git/refs']);
  });

  it('covers the common dir separately for worktrees and submodules', () => {
    expect(gitWatchTargets('/repo/.git/worktrees/wt1', '/repo/.git')).toEqual([
      '/repo/.git/worktrees/wt1',
      '/repo/.git/worktrees/wt1/refs',
      '/repo/.git',
      '/repo/.git/refs'
    ]);
  });
});

describe('GitWatchService', () => {
  it('pushes the fresh status once after the repository changes', async () => {
    const { service, watches } = makeHarness({
      directories,
      statuses: [statusWith('main', ['a.ts']), statusWith('main')]
    });
    const listener = vi.fn();
    const unsubscribe = service.subscribe('/repo', listener);

    // 首次挂载只建立监视，不主动推送（状态由 renderer 自己的 gitStatus 拉取负责）。
    await settle();
    expect(watches).toHaveLength(2);
    expect(listener).not.toHaveBeenCalled();

    // 终端里提交：HEAD/index/refs 一起变，只该收到一次推送。
    watches[0].emit('HEAD');
    watches[0].emit('index');
    watches[1].emit('main');
    await settle();

    expect(listener).toHaveBeenCalledTimes(1);
    // 推的是重读出来的完整状态，不是「变了」的信号。
    expect(listener.mock.calls[0][0].changes.map((change: GitStatus['changes'][number]) => change.path)).toEqual(['a.ts']);
    unsubscribe();
    service.disposeAll();
  });

  it('stays silent when a re-read produces the same content (self-inflicted echo)', async () => {
    const same = statusWith('main', ['a.ts']);
    const { service, watches } = makeHarness({ directories, statuses: [same] });
    const listener = vi.fn();
    const unsubscribe = service.subscribe('/repo', listener);

    // 应用自己跑 git status 会刷新 .git/index；登记后重读到同样内容应当静默。
    service.remember('/repo', same);
    await settle();
    watches[0].emit('index');
    await settle();

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
    service.disposeAll();
  });

  it('pushes again when the content actually changes later', async () => {
    const first = statusWith('main', ['a.ts']);
    const second = statusWith('main');
    const { service, watches } = makeHarness({ directories, statuses: [first, second] });
    const listener = vi.fn();
    const unsubscribe = service.subscribe('/repo', listener);

    service.remember('/repo', first);
    await settle();
    watches[0].emit('index');
    await settle();
    expect(listener).not.toHaveBeenCalled();

    // 换成新内容后必须推：去重只压回声，不能把真实变更一起吞掉。
    watches[0].emit('index');
    await settle();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    service.disposeAll();
  });

  it('closes every watcher when the last subscriber leaves', async () => {
    const { service, watches } = makeHarness({ directories, statuses: [statusWith('main')] });
    const unsubscribeA = service.subscribe('/repo', vi.fn());
    const unsubscribeB = service.subscribe('/repo', vi.fn());
    await settle();
    // 同一仓库只挂一套监视器，多一个窗口不重复开。
    expect(watches).toHaveLength(2);

    unsubscribeA();
    expect(watches.every((watch) => watch.close.mock.calls.length === 0)).toBe(true);
    unsubscribeB();
    expect(watches.every((watch) => watch.close.mock.calls.length === 1)).toBe(true);
    service.disposeAll();
  });

  it('falls back to watching the root when the target is not a repository yet', async () => {
    const { service, watches } = makeHarness({ directories: undefined, statuses: [statusWith('main')] });
    const unsubscribe = service.subscribe('/repo', vi.fn());
    await settle();

    // 不是仓库：没有 .git 可盯，只盯根目录等它出现。
    expect(watches).toHaveLength(1);
    expect(watches[0].target).toBe('/repo');
    unsubscribe();
    service.disposeAll();
  });

  it('re-resolves the repository when .git shows up in the fallback watch', async () => {
    let directories_: { gitDir: string; commonDir: string } | undefined;
    const watches: FakeWatch[] = [];
    const service = new GitWatchService({
      resolveDirectories: async () => directories_,
      readStatus: async () => statusWith('main'),
      watchDirectory: (target, onChange) => {
        const entry: FakeWatch = { target, emit: (filename) => onChange(filename), close: vi.fn() };
        watches.push(entry);
        return entry;
      }
    });
    const unsubscribe = service.subscribe('/repo', vi.fn());
    await settle();

    // 还不是仓库：只盯根目录。
    expect(watches.map((watch) => watch.target)).toEqual(['/repo']);

    // 用户在终端里 git init：根目录出现 `.git`，应当重新解析并改挂到 .git 上。
    directories_ = directories;
    watches[0].emit('.git');
    await settle();
    expect(watches.map((watch) => watch.target)).toEqual([
      '/repo',
      '/repo/.git',
      '/repo/.git/refs'
    ]);
    // 兜底监视在接管后应当关掉，不再留着白占一个句柄。
    expect(watches[0].close).toHaveBeenCalled();

    unsubscribe();
    service.disposeAll();
  });

  it('does not re-resolve the repository for unrelated files in the fallback watch', async () => {
    let resolves = 0;
    const watches: FakeWatch[] = [];
    const service = new GitWatchService({
      resolveDirectories: async () => {
        resolves += 1;
        return undefined;
      },
      readStatus: async () => statusWith('main'),
      watchDirectory: (target, onChange) => {
        const entry: FakeWatch = { target, emit: (filename) => onChange(filename), close: vi.fn() };
        watches.push(entry);
        return entry;
      }
    });
    const unsubscribe = service.subscribe('/repo', vi.fn());
    await settle();
    const before = resolves;

    // 保存普通文件也会触发根目录事件；那不是仓库出现的信号，不该每次保存都解析一遍。
    watches[0].emit('App.tsx');
    watches[0].emit('package.json');
    await settle();
    expect(resolves).toBe(before);

    unsubscribe();
    service.disposeAll();
  });
});
