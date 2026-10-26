import type {
  GitChange,
  GitChangeKind,
  GitCommitFile,
  GitCommitSummary,
  GitDiffHunk,
  GitGraphNode,
  GitLineRange
} from '../../shared/protocol';

// git status --porcelain=v2 -z 的解析：纯函数，便于单测。
// 记录格式见 git-status(1)：1=普通变更 2=重命名/复制 u=冲突 ?=未跟踪 ! =忽略。
export interface ParsedGitStatus {
  branch?: string;
  upstream?: string;
  ahead: number;
  behind: number;
  changes: GitChange[];
  truncated: boolean;
}

const DEFAULT_MAX_CHANGES = 2000;

export function parseStatus(output: string, maxChanges = DEFAULT_MAX_CHANGES): ParsedGitStatus {
  const tokens = output.split('\0');
  const changes: GitChange[] = [];
  let branch: string | undefined;
  let upstream: string | undefined;
  let ahead = 0;
  let behind = 0;
  let truncated = false;

  const push = (change: GitChange): void => {
    if (changes.length >= maxChanges) {
      truncated = true;
      return;
    }
    changes.push(change);
  };

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token) continue;

    if (token.startsWith('# ')) {
      const parts = token.slice(2).split(' ');
      const key = parts[0];
      const value = parts.slice(1).join(' ');
      if (key === 'branch.head') branch = value === '(detached)' ? undefined : value;
      else if (key === 'branch.upstream') upstream = value || undefined;
      else if (key === 'branch.ab') {
        const match = /^\+(\d+) -(\d+)$/.exec(value);
        if (match) {
          ahead = Number(match[1]);
          behind = Number(match[2]);
        }
      }
      continue;
    }

    if (token.startsWith('? ')) {
      push({ path: token.slice(2), kind: 'untracked', staged: false });
      continue;
    }
    if (token.startsWith('! ')) continue;

    if (token.startsWith('1 ')) {
      const parts = token.split(' ');
      const xy = parts[1] ?? '..';
      const path = parts.slice(8).join(' ');
      if (!path) continue;
      const stagedKind = kindOf(xy[0]);
      const worktreeKind = kindOf(xy[1]);
      if (stagedKind) push({ path, kind: stagedKind, staged: true });
      if (worktreeKind) push({ path, kind: worktreeKind, staged: false });
      continue;
    }

    if (token.startsWith('2 ')) {
      const parts = token.split(' ');
      const xy = parts[1] ?? '..';
      const path = parts.slice(9).join(' ');
      // -z 下重命名记录的原路径是紧随其后的独立 NUL 片段。
      const origPath = tokens[index + 1];
      if (origPath !== undefined) index += 1;
      if (!path) continue;
      const stagedKind = kindOf(xy[0]);
      const worktreeKind = kindOf(xy[1]);
      if (stagedKind) push({ path, origPath, kind: stagedKind, staged: true });
      if (worktreeKind) push({ path, origPath, kind: worktreeKind, staged: false });
      continue;
    }

    if (token.startsWith('u ')) {
      const parts = token.split(' ');
      const path = parts.slice(10).join(' ');
      if (path) push({ path, kind: 'conflicted', staged: false });
    }
  }

  return { branch, upstream, ahead, behind, changes, truncated };
}

function kindOf(letter: string | undefined): GitChangeKind | undefined {
  switch (letter) {
    case 'M':
    case 'T':
      return 'modified';
    case 'A':
      return 'added';
    case 'D':
      return 'deleted';
    case 'R':
    case 'C':
      return 'renamed';
    case 'U':
      return 'conflicted';
    default:
      return undefined;
  }
}

// git log --format=%H%x1f%h%x1f%an%x1f%at%x1f%s
export function parseLog(output: string): GitCommitSummary[] {
  const commits: GitCommitSummary[] = [];
  for (const line of output.split('\n')) {
    if (!line) continue;
    const [hash, shortHash, author, time, subject] = line.split('\x1f');
    if (!/^[0-9a-f]{7,40}$/.test(hash ?? '')) continue;
    commits.push({
      hash,
      shortHash: shortHash || hash.slice(0, 7),
      author: author ?? '',
      time: Number(time) || 0,
      subject: subject ?? ''
    });
  }
  return commits;
}

// git blame --porcelain -L n,n -- path
export interface ParsedBlame {
  hash: string;
  shortHash: string;
  author: string;
  time: number;
  summary: string;
}

export function parseBlame(output: string): ParsedBlame | undefined {
  const lines = output.split('\n');
  const header = /^([0-9a-f]{7,40}) \d+ \d+/.exec(lines[0] ?? '');
  if (!header) return undefined;

  let author = '';
  let time = 0;
  let summary = '';
  for (const line of lines.slice(1)) {
    if (line.startsWith('author ')) author = line.slice(7).trim();
    else if (line.startsWith('author-time ')) time = Number(line.slice(12).trim()) || 0;
    else if (line.startsWith('summary ')) summary = line.slice(8).trim();
    else if (line.startsWith('filename ')) break;
  }

  const hash = header[1];
  return { hash, shortHash: hash.slice(0, 7), author, time, summary };
}

// 仓库相对路径：拒绝绝对路径、..、反斜杠、以 - 开头（会被 git 当成选项）。
export function safeRepoPath(value: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.replace(/\\/g, '/');
  if (!normalized || normalized.length > 4096) return undefined;
  if (normalized.startsWith('/') || normalized.startsWith('-')) return undefined;
  if (normalized.includes('\0')) return undefined;
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) return undefined;
  return normalized;
}

export function safeRevision(value: string): string | undefined {
  return /^[0-9a-fA-F]{7,40}$/.test(value) ? value : undefined;
}

// git log --format=%H %h %an %at %s %P %D（以 \x1f 分隔）。
// parents 为空说明是根提交；%D 为空串表示没有分支/标签指向它。
export function parseGraph(output: string): GitGraphNode[] {
  const nodes: GitGraphNode[] = [];
  for (const line of output.split('\n')) {
    if (!line) continue;
    const [hash, shortHash, author, time, subject, parents, refs] = line.split('\x1f');
    if (!/^[0-9a-f]{7,40}$/.test(hash ?? '')) continue;
    nodes.push({
      hash,
      shortHash: shortHash || hash.slice(0, 7),
      author: author ?? '',
      time: Number(time) || 0,
      subject: subject ?? '',
      parents: (parents ?? '').split(' ').filter((value) => /^[0-9a-f]{7,40}$/.test(value)),
      refs: (refs ?? '').split(', ').map((value) => value.trim()).filter(Boolean)
    });
  }
  return nodes;
}

// git show --name-status --format= 的输出：`M\tpath`、`A\tpath`、`D\tpath`、`R100\told\tnew`。
export function parseCommitFiles(output: string): GitCommitFile[] {
  const files: GitCommitFile[] = [];
  for (const line of output.split('\n')) {
    if (!line) continue;
    const parts = line.split('\t');
    const kind = parts[0];
    if (!kind) continue;
    // 重命名/复制给出 old 与 new 两个路径，界面上只关心最终落在哪。
    const path = kind.startsWith('R') || kind.startsWith('C') ? parts[2] : parts[1];
    if (!path) continue;
    files.push({ path, kind: commitFileKind(kind) });
  }
  return files;
}

function commitFileKind(status: string): GitChangeKind {
  if (status.startsWith('A')) return 'added';
  if (status.startsWith('D')) return 'deleted';
  if (status.startsWith('R') || status.startsWith('C')) return 'renamed';
  return 'modified';
}

// git diff -U0 的 hunk 头：`@@ -旧起始,旧行数 +新起始,新行数 @@`，行数省略时是 1。
// 返回的区间是 1 基、end 不含，与 Monaco 的 Range 一致。
// 两侧成对保留：行数为 0 的那一侧要靠它知道「对侧在这里多/少了几行」，才好补斜线占位。
const DEFAULT_MAX_RANGES = 2000;

export function parseHunks(output: string, maxRanges = DEFAULT_MAX_RANGES): {
  hunks: GitDiffHunk[];
  originalRanges: GitLineRange[];
  modifiedRanges: GitLineRange[];
} {
  const hunks: GitDiffHunk[] = [];

  for (const line of output.split('\n')) {
    const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!match) continue;
    if (hunks.length >= maxRanges) break;

    const originalStart = Number(match[1]);
    const originalCount = match[2] === undefined ? 1 : Number(match[2]);
    const modifiedStart = Number(match[3]);
    const modifiedCount = match[4] === undefined ? 1 : Number(match[4]);

    hunks.push({
      original: { start: originalStart, end: originalStart + originalCount },
      modified: { start: modifiedStart, end: modifiedStart + modifiedCount }
    });
  }

  // 行数为 0 的那一侧没有内容可标色（纯新增 / 纯删除），标色只取有行的区间。
  return { hunks, ...rangesFromHunks(hunks) };
}

/** 从成对的 hunk 里取两侧的标色区间；两侧口径始终一致，不另算一遍。 */
export function rangesFromHunks(hunks: readonly GitDiffHunk[]): {
  originalRanges: GitLineRange[];
  modifiedRanges: GitLineRange[];
} {
  const withLines = (range: GitLineRange): boolean => range.end > range.start;
  return {
    originalRanges: hunks.map((hunk) => hunk.original).filter(withLines),
    modifiedRanges: hunks.map((hunk) => hunk.modified).filter(withLines)
  };
}
