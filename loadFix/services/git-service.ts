import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shellAdapter } from '../platform/shell';
import { promisify } from 'node:util';
import type {
  BlameSource,
  GitBlameLine,
  GitChangeKind,
  GitCommitFile,
  GitCommitFilesResult,
  GitCommitResult,
  GitDiffHunk,
  GitDiffResult,
  GitFileDiff,
  GitGraphNode,
  GitGraphResult,
  GitIdentity,
  GitLineRange,
  GitLogResult,
  GitStatus
} from '../../shared/protocol';
import {
  parseBlame,
  parseCommitFiles,
  parseGraph,
  parseHunks,
  parseLog,
  parseStatus,
  rangesFromHunks,
  safeRepoPath,
  safeRevision
} from './git-parse';

const execFileAsync = promisify(execFile);

const GIT_TIMEOUT_MS = 10_000;
const MAX_BUFFER = 8 * 1024 * 1024;
const MAX_DIFF_CHARS = 400_000;
// 单侧内容的上限：只是防止几十兆的文件塞进渲染进程。
// 常见的 pnpm-lock.yaml 有 700KB / 1.5 万行，压在 400KB 会把大半文件切掉，
// 后面的 hunk 全都落到模型外——截断点之前的部分也一起变得不可信。
const MAX_SIDE_CHARS = 4_000_000;
const MAX_LOG_LIMIT = 50;
const MAX_PATHS = 200;
// 提交图一次取多少条：再多侧栏也看不完，取太多只会拖慢首屏。
const MAX_GRAPH_NODES = 200;

// 非仓库是「可预期的状态」而不是故障：状态栏/面板要显示空态，不能弹错误。
export class GitNotRepositoryError extends Error {
  constructor() {
    super('当前文件夹不是 Git 仓库');
  }
}

// git 输出的路径一律相对仓库根。若打开的是仓库子目录，直接以 root 为 cwd 会让
// 「status 给出的路径」和「add/diff 解析的路径」落在两套基准上，暂存与差异都会失败。
// 因此所有命令统一在仓库根执行；解析结果缓存，只缓存成功（用户可能在终端里刚 git init）。
const toplevelCache = new Map<string, string>();

async function resolveCwd(root: string): Promise<string> {
  const cached = toplevelCache.get(root);
  if (cached) return cached;
  const { stdout } = await run(root, ['rev-parse', '--show-toplevel']);
  const toplevel = stdout.trim();
  const cwd = toplevel && path.isAbsolute(toplevel) ? toplevel : root;
  toplevelCache.set(root, cwd);
  return cwd;
}

// 用户可能通过符号链接打开仓库（macOS 上 /var → /private/var 就是现成的例子），
// 而 git 只报真实路径。渲染层要用 repoRoot 算文件的相对路径，两边写法不一致就会算不出来，
// 所以这里把仓库根映射回用户看到的写法；真正执行命令仍用真实路径。
function rebaseToplevel(root: string, toplevel: string): string {
  if (path.resolve(root) === toplevel) return toplevel;
  try {
    const realRoot = realpathSync(root);
    if (realRoot === toplevel) return root;
    if (realRoot.startsWith(`${toplevel}${path.sep}`)) {
      return path.join(root, path.relative(realRoot, toplevel));
    }
  } catch {
    // 目录已被删除或不可读：退回 git 给的路径。
  }
  return toplevel;
}

export async function readGitStatus(root: string): Promise<GitStatus> {
  try {
    const cwd = await resolveCwd(root);
    // -uall：未跟踪的目录要展开成具体文件。默认的 -unormal 会把整个目录折叠成
    // 一条 `dir/`，那样面板里既看不到文件、单文件暂存与 diff 也无从下手。
    const { stdout } = await run(cwd, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']);
    const parsed = parseStatus(stdout);
    return { isRepo: true, repoRoot: rebaseToplevel(root, cwd), ...parsed, identity: await readIdentity(cwd) };
  } catch (error) {
    if (error instanceof GitNotRepositoryError) {
      return { isRepo: false, repoRoot: root, ahead: 0, behind: 0, changes: [], truncated: false, identity: {} };
    }
    throw error;
  }
}

/**
 * 监视用的 git 目录：索引、HEAD、refs 全在这里面，任何一次 add/commit/push 都会碰它们。
 * 非仓库不是故障——返回 undefined，让调用方退化成「盯住工作区根目录，等 git init 出现」。
 * worktree 与 submodule 的 refs 放在 common dir 里，两个都要给。
 */
export async function resolveGitDirectories(root: string): Promise<{ gitDir: string; commonDir: string } | undefined> {
  let cwd: string;
  try {
    cwd = await resolveCwd(root);
  } catch (error) {
    if (error instanceof GitNotRepositoryError) return undefined;
    throw error;
  }
  // 空仓库（尚无首个提交）也能拿到 --absolute-git-dir：它只要求 .git 存在。
  const gitDir = (await run(cwd, ['rev-parse', '--absolute-git-dir'], [128])).stdout.trim();
  if (!gitDir) return undefined;
  // --git-common-dir 可能是相对路径（普通仓库下就是 ".git"），要按 cwd 展开成绝对路径。
  const common = (await run(cwd, ['rev-parse', '--git-common-dir'], [128])).stdout.trim();
  const commonDir = common ? (path.isAbsolute(common) ? common : path.resolve(cwd, common)) : gitDir;
  return { gitDir, commonDir };
}

export async function revealGitPath(root: string, filePath: string): Promise<void> {
  const cwd = await resolveCwd(root);
  const safe = requirePath(filePath);
  const absolute = path.resolve(cwd, safe);
  // 二次确认仍在仓库内：requirePath 已挡一次，这里防解析后再逃逸。
  if (absolute !== cwd && !absolute.startsWith(`${cwd}${path.sep}`)) {
    throw new Error('路径超出仓库范围');
  }
  shellAdapter.showItemInFolder(absolute);
}

export async function readGitDiff(root: string, filePath: string, staged: boolean): Promise<GitDiffResult> {
  const cwd = await resolveCwd(root);
  const safe = requirePath(filePath);
  const args = ['diff', '--no-color', '--unified=3'];
  if (staged) args.push('--cached');
  args.push('--', safe);
  let stdout = (await run(cwd, args)).stdout;

  // 未跟踪文件在 git diff 里没有输出：和 /dev/null 比一次，按「全新增」展示。
  if (!stdout && !staged) {
    const fallback = await run(cwd, ['diff', '--no-index', '--no-color', '--unified=3', '--', '/dev/null', safe], [1]);
    stdout = fallback.stdout;
  }
  return truncateDiff(stdout);
}

// 一个文件的两侧内容：左侧是这次改动的基线，右侧是改动后的样子。
// 暂存差异 = HEAD → 索引；工作区差异 = 索引 → 工作区文件。
// 左右内容与标色区间一次取回，渲染层不必再分别请求、也不必自己算行号。
export async function readGitFileDiff(root: string, filePath: string, staged: boolean): Promise<GitFileDiff> {
  const cwd = await resolveCwd(root);
  const safe = requirePath(filePath);

  // 前缀本身带冒号：`HEAD:` 取提交里的版本，`:` 取索引里的版本，拼上路径就是完整的 rev:path。
  const original = await showRevision(cwd, staged ? 'HEAD:' : ':', safe);
  // 工作区这一侧顺带回答「文件还在不在」：被删除的文件没有可编辑的实体，
  // 右侧只能当只读快照看；索引里的版本则永远不可编辑。
  const worktree = staged ? undefined : await readWorktreeFile(cwd, safe);
  const modified = worktree ? worktree.text : await showRevision(cwd, ':', safe);

  // 二进制不做文本差异：解码后的内容里会出现 NUL，靠它判断比再跑一次 git 便宜。
  if (original.includes('\0') || modified.includes('\0')) {
    return { original: '', modified: '', originalRanges: [], modifiedRanges: [], hunks: [], editable: false, binary: true, truncated: false };
  }

  const ranges = await readRanges(cwd, safe, staged, modified);
  const originalText = original.slice(0, MAX_SIDE_CHARS);
  const modifiedText = modified.slice(0, MAX_SIDE_CHARS);
  const truncated = original.length > MAX_SIDE_CHARS || modified.length > MAX_SIDE_CHARS;
  // 真的被截断时，后面的 hunk 在模型里没有对应行：留着会让标色和占位全挤到文件末尾，
  // 只保留两侧都还看得见的那部分。
  const hunks = truncated
    ? ranges.hunks.filter((hunk) => hunk.original.start <= countLines(originalText)
      && hunk.modified.start <= countLines(modifiedText))
    : ranges.hunks;
  const { originalRanges, modifiedRanges } = truncated ? rangesFromHunks(hunks) : ranges;

  return {
    original: originalText,
    modified: modifiedText,
    originalRanges,
    modifiedRanges,
    hunks,
    // 索引里的内容是「即将提交的快照」，改它没有意义；工作区文件才是可以继续编辑的那一侧。
    editable: worktree?.exists ?? false,
    binary: false,
    truncated
  };
}

export async function readGitLog(root: string, filePath?: string, limit = 20): Promise<GitLogResult> {
  const cwd = await resolveCwd(root);
  const count = Math.min(Math.max(1, Math.trunc(limit)), MAX_LOG_LIMIT);
  const args = ['log', `-n${count}`, '--date=unix', '--format=%H%x1f%h%x1f%an%x1f%at%x1f%s'];
  if (filePath) args.push('--', requirePath(filePath));
  // 空仓库（还没有首个提交）时 git log 退出码 128，属于正常空态。
  const { stdout } = await run(cwd, args, [128]);
  return { commits: parseLog(stdout) };
}

export async function readGitBlame(
  root: string,
  fileUri: string,
  line: number,
  source: BlameSource = 'worktree',
  revision?: string
): Promise<GitBlameLine | undefined> {
  const cwd = await resolveCwd(root);
  const relative = relativeInside(cwd, fileUri);
  if (!relative) throw new Error('文件不在当前仓库内');
  const lineNumber = Math.max(1, Math.trunc(line));
  const range = `${lineNumber},${lineNumber}`;
  if (source === 'index') return blameStagedContent(cwd, relative, range);
  // 历史提交里的内容：直接对该提交跑 blame，行号与只读快照一致。
  if (source === 'commit') {
    const safe = revision ? safeRevision(revision) : undefined;
    if (!safe) throw new Error('提交哈希无效');
    const { stdout } = await run(cwd, ['blame', '--porcelain', '-L', range, safe, '--', relative], [128]);
    return parseBlame(stdout);
  }
  // 未跟踪/忽略的文件没有 blame，git 退出码 128，按「没有信息」处理。
  const { stdout } = await run(cwd, ['blame', '--porcelain', '-L', range, '--', relative], [128]);
  return parseBlame(stdout);
}

/**
 * 暂存版本的 blame：索引里没有工作区副本，git blame 默认只认磁盘文件。
 * 把索引内容落成临时文件，用 --contents 让它充当「最终镜像」，
 * 行号才和右侧只读快照一一对应；否则有未暂存改动时整段会错位。
 */
async function blameStagedContent(cwd: string, relative: string, range: string): Promise<GitBlameLine | undefined> {
  const { stdout: content } = await run(cwd, ['show', `:0:${relative}`], [128]);
  if (!content) return undefined;

  const directory = await mkdtemp(path.join(os.tmpdir(), 'local-code-blame-'));
  const snapshot = path.join(directory, 'content');
  try {
    await writeFile(snapshot, content, 'utf8');
    const { stdout } = await run(
      cwd,
      ['blame', '--porcelain', '-L', range, '--contents', snapshot, '--', relative],
      [128]
    );
    return parseBlame(stdout);
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function stageGitPaths(root: string, paths: string[]): Promise<void> {
  const cwd = await resolveCwd(root);
  await run(cwd, ['add', '--', ...requirePaths(paths)]);
}

export async function unstageGitPaths(root: string, paths: string[]): Promise<void> {
  const cwd = await resolveCwd(root);
  const safe = requirePaths(paths);
  if (await hasCommit(cwd)) {
    await run(cwd, ['reset', '-q', 'HEAD', '--', ...safe]);
    return;
  }
  // 还没有首个提交：没有 HEAD 可回退，只能把条目从索引里摘掉（工作区文件不动）。
  // 这条分支必须由「HEAD 是否存在」显式判定——早先写成 reset 失败就回退到 rm --cached，
  // 会让锁冲突、权限问题等无关故障也把文件从索引里删掉，下次提交就变成删除该文件。
  await run(cwd, ['rm', '--cached', '-r', '-q', '--', ...safe]);
}

// 撤回改动：用 HEAD 同时覆盖索引与工作区，等于「这个文件回到上一次提交的样子」。
// 只对已跟踪且存在于 HEAD 的文件有意义——未跟踪/新加入索引的文件没有可回退的版本，
// 调用方（面板）也不会给这类行显示撤回按钮，这里再兜一层可读错误而不是让 git 原文透出。
export async function discardGitPaths(root: string, paths: string[]): Promise<void> {
  const cwd = await resolveCwd(root);
  const safe = requirePaths(paths);
  if (!(await hasCommit(cwd))) throw new Error('仓库还没有任何提交，无法撤回改动');
  await run(cwd, ['checkout', 'HEAD', '--', ...safe]);
}

export async function commitGitChanges(root: string, message: string, stageAll = false): Promise<GitCommitResult> {
  const cwd = await resolveCwd(root);
  const trimmed = message.trim();
  if (!trimmed) throw new Error('提交信息不能为空');
  if (trimmed.length > 5000) throw new Error('提交信息过长');
  // 暂存与提交放在同一次调用里：中途失败不会留下「已暂存但没提交」的半截状态，
  // 渲染层也不用关心两步之间的顺序与重试。
  if (stageAll) await run(cwd, ['add', '-A']);
  if (!(await hasStagedChanges(cwd))) {
    throw new Error('没有已暂存的更改。请先暂存要提交的文件，或勾选「暂存所有更改」。');
  }
  await run(cwd, ['commit', '-m', trimmed]);
  const { stdout } = await run(cwd, ['rev-parse', 'HEAD']);
  return { hash: stdout.trim() };
}

// 空仓库里 rev-parse HEAD 退出码 1，是正常状态而不是故障。
async function hasCommit(cwd: string): Promise<boolean> {
  return (await run(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD'], [1])).code === 0;
}

// diff --cached --quiet：退出码 0 = 索引与 HEAD 一致（没有可提交内容），1 = 有暂存改动。
async function hasStagedChanges(cwd: string): Promise<boolean> {
  return (await run(cwd, ['diff', '--cached', '--quiet'], [1])).code === 1;
}

// 文件历史里点某个提交：展示该提交对这份文件的改动（含提交头信息）。
export async function readGitCommitDiff(root: string, filePath: string, hash: string): Promise<GitDiffResult> {
  const cwd = await resolveCwd(root);
  const safe = requirePath(filePath);
  const revision = safeRevision(hash);
  if (!revision) throw new Error('提交哈希无效');
  const { stdout } = await run(cwd, ['show', '--no-color', '--format=medium', revision, '--', safe]);
  return truncateDiff(stdout);
}

// 提交图：一次把 parents 与 refs 一起取回来，画连线不需要再逐个提交查。
export async function readGitGraph(root: string, limit = 100): Promise<GitGraphResult> {
  const cwd = await resolveCwd(root);
  const count = Math.min(Math.max(1, Math.trunc(limit)), MAX_GRAPH_NODES);
  const format = '%H%x1f%h%x1f%an%x1f%at%x1f%s%x1f%P%x1f%D';
  // 空仓库（还没有首个提交）时 git log 退出码 128，属于正常空态。
  const { stdout } = await run(cwd, ['log', `-n${count}`, '--date=unix', `--format=${format}`], [128]);
  return { nodes: parseGraph(stdout) };
}

// 某个提交改了哪些文件：name-status 一行一个文件，比解析 diff 轻得多。
export async function readGitCommitFiles(root: string, hash: string): Promise<GitCommitFilesResult> {
  const cwd = await resolveCwd(root);
  const revision = safeRevision(hash);
  if (!revision) throw new Error('提交哈希无效');
  const { stdout } = await run(cwd, ['show', '--name-status', '--format=', revision]);
  return { files: parseCommitFiles(stdout) };
}

/**
 * 某个提交里单个文件的两侧内容：改动前取 `hash^`，改动后取 `hash`。
 * 根提交没有父版本，改动前就是空串——新增文件本来就是从无到有。
 * 标色区间直接复用 `git diff -U0` + parseHunks，不再自己实现一套行 diff。
 */
export async function readGitCommitFileSides(
  root: string,
  hash: string,
  path: string
): Promise<GitFileDiff> {
  const cwd = await resolveCwd(root);
  const revision = safeRevision(hash);
  if (!revision) throw new Error('提交哈希无效');
  const safe = requirePath(path);
  const parent = `${revision}^`;
  const hasParent = (await run(cwd, ['rev-parse', '--verify', '--quiet', parent], [1])).code === 0;

  const original = hasParent ? await showFile(cwd, parent, safe) : undefined;
  const modified = await showFile(cwd, revision, safe);
  // 二进制不做文本差异：NUL 是解码后最便宜的判据。
  if ((original ?? '').includes('\0') || (modified ?? '').includes('\0')) {
    return { original: '', modified: '', originalRanges: [], modifiedRanges: [], hunks: [], editable: false, binary: true, truncated: false };
  }

  const ranges = hasParent
    ? parseHunks((await run(cwd, ['diff', '-U0', '--no-color', parent, revision, '--', safe])).stdout)
    : { hunks: [] as GitDiffHunk[], originalRanges: [] as GitLineRange[], modifiedRanges: wholeFileRanges(modified ?? '') };

  return {
    original: original ?? '',
    modified: modified ?? '',
    originalRanges: ranges.originalRanges,
    modifiedRanges: ranges.modifiedRanges,
    hunks: ranges.hunks,
    // 历史提交是既成事实，两侧都只读。
    editable: false,
    binary: false,
    truncated: false
  };
}

// `git show <rev>:<path>` 取单个版本的内容；该版本里没有这个文件时返回 undefined。
async function showFile(cwd: string, revision: string, path: string): Promise<string | undefined> {
  const { stdout, code } = await run(cwd, ['show', `${revision}:${path}`], [128]);
  return code === 0 ? stdout : undefined;
}

// 根提交没有可比的父版本：整份文件都算新增。结尾换行不计一行。
function wholeFileRanges(text: string): GitLineRange[] {
  const lines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n');
  if (text === '' || lines.length === 0) return [];
  return [{ start: 1, end: lines.length + 1 }];
}

async function readIdentity(root: string): Promise<GitIdentity> {
  // 未设置时 git config --get 退出码 1，是正常状态。
  const name = (await run(root, ['config', '--get', 'user.name'], [1])).stdout.trim();
  const email = (await run(root, ['config', '--get', 'user.email'], [1])).stdout.trim();
  return { name: name || undefined, email: email || undefined };
}

interface RunResult { stdout: string; stderr: string; code: number; }

async function run(cwd: string, args: string[], allowExitCodes: number[] = []): Promise<RunResult> {
  try {
    const result = await execFileAsync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
      encoding: 'utf8',
      // 绝不弹凭据提示：GUI 进程里等输入会看起来像卡死。
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
    });
    return { stdout: result.stdout, stderr: result.stderr, code: 0 };
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & {
      stdout?: string;
      stderr?: string;
      code?: number | string;
      killed?: boolean;
    };
    if (failure.code === 'ENOENT') throw new Error('未找到 git 命令，请先安装 Git 命令行工具');
    if (failure.killed) throw new Error('git 命令超时，仓库可能过大');
    if (typeof failure.code === 'number' && allowExitCodes.includes(failure.code)) {
      return { stdout: failure.stdout ?? '', stderr: failure.stderr ?? '', code: failure.code };
    }
    const stderr = (failure.stderr ?? '').trim();
    if (/not a git repository/i.test(stderr)) throw new GitNotRepositoryError();
    throw new Error(friendlyGitError(stderr));
  }
}

function friendlyGitError(stderr: string): string {
  if (/Please tell me who you are|unable to auto-detect email|empty ident/i.test(stderr)) {
    return '未配置 Git 身份。请在终端执行：git config --global user.name "你的名字"，再执行 git config --global user.email "you@example.com"';
  }
  if (/nothing to commit|no changes added to commit/i.test(stderr)) return '没有可提交的更改';
  if (/index\.lock/i.test(stderr)) return '另一个 Git 操作正在进行（index.lock 被占用），请稍后重试';
  const first = stderr.split('\n').map((line) => line.trim()).find(Boolean);
  return first ? first.replace(/^fatal:\s*/i, '') : 'Git 命令执行失败';
}

function requirePath(value: string): string {
  const safe = safeRepoPath(value);
  if (!safe) throw new Error('文件路径无效');
  return safe;
}

function requirePaths(values: string[]): string[] {
  if (!Array.isArray(values) || values.length === 0) throw new Error('没有需要操作的文件');
  if (values.length > MAX_PATHS) throw new Error('一次操作的文件过多');
  return [...new Set(values.map(requirePath))];
}

// blame 的目标文件可能带着符号链接的写法，而 cwd 是 git 给的真实路径：
// 两种写法都试一次，任一命中即可（真实路径优先，避免把符号链接当作越界）。
function relativeInside(root: string, target: string): string | undefined {
  const pairs: Array<[string, string]> = [[path.resolve(root), path.resolve(target)]];
  try {
    pairs.push([realpathSync(root), realpathSync(target)]);
  } catch {
    // 目标可能刚被删除：只用字面路径比较。
  }
  for (const [base, file] of pairs) {
    const relative = path.relative(base, file);
    if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
      return safeRepoPath(relative.split(path.sep).join('/'));
    }
  }
  return undefined;
}

// `git show <前缀><path>`：该版本里没有这个文件时退出码 128，属于正常空态（新增/删除的一侧）。
async function showRevision(cwd: string, revisionPrefix: string, filePath: string): Promise<string> {
  const { code, stdout } = await run(cwd, ['show', `${revisionPrefix}${filePath}`], [128]);
  return code === 0 ? stdout : '';
}

// exists 与 text 一起返回：内容为空和文件不存在是两件事，
// 前者仍可编辑（空文件），后者连编辑的对象都没有。
async function readWorktreeFile(cwd: string, filePath: string): Promise<{ text: string; exists: boolean }> {
  try {
    return { text: await readFile(path.join(cwd, filePath), 'utf8'), exists: true };
  } catch {
    // 文件已被删除：这一侧就是空的。
    return { text: '', exists: false };
  }
}

async function readRanges(cwd: string, filePath: string, staged: boolean, modified: string): Promise<{
  hunks: GitDiffHunk[];
  originalRanges: GitLineRange[];
  modifiedRanges: GitLineRange[];
}> {
  const args = ['diff', '--no-color', '--unified=0'];
  if (staged) args.push('--cached');
  args.push('--', filePath);
  const ranges = parseHunks((await run(cwd, args, [128])).stdout);
  if (ranges.hunks.length > 0) return ranges;

  // 未跟踪文件不进 git diff：整份内容都算新增，标在右侧。
  const tracked = (await run(cwd, ['ls-files', '--error-unmatch', '--', filePath], [1])).code === 0;
  if (tracked) return ranges;
  const lines = countLines(modified);
  return { hunks: [], originalRanges: [], modifiedRanges: lines > 0 ? [{ start: 1, end: lines + 1 }] : [] };
}

// 末尾换行不算多出一行：编辑器里最后一行是内容而不是空行。
function countLines(text: string): number {
  if (text.length === 0) return 0;
  const breaks = text.split('\n').length;
  return text.endsWith('\n') ? breaks - 1 : breaks;
}

function truncateDiff(text: string): GitDiffResult {
  if (text.length <= MAX_DIFF_CHARS) return { text, truncated: false };
  return { text: `${text.slice(0, MAX_DIFF_CHARS)}\n…（diff 过长，已截断）`, truncated: true };
}
