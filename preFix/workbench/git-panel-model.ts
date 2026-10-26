import type { GitChange, GitChangeKind, GitStatus } from '../../shared/protocol';

// 面板只做展示分组，不碰 git 语义；这些纯函数便于单测。
// 只有两组：已进入索引的「暂存的更改」与尚未进入索引的「更改」。
// 未跟踪文件归入后者——它们同样是「还没暂存」，单列第三组会把一个列表裂成三段，
// 与两栏模型冲突（VS Code 与 Trae 也是这么归并的）。
export function splitChanges(status: GitStatus): { staged: GitChange[]; unstaged: GitChange[] } {
  const staged: GitChange[] = [];
  const unstaged: GitChange[] = [];
  for (const change of status.changes) {
    if (change.staged) staged.push(change);
    else unstaged.push(change);
  }
  return { staged, unstaged };
}

// 徽标按「不同文件数」计，而不是记录条数：同一文件既暂存又有工作区改动只算 1。
export function changeCount(status: GitStatus | undefined): number {
  if (!status?.isRepo) return 0;
  return new Set(status.changes.map((change) => change.path)).size;
}

export function fileName(path: string): string {
  const index = path.lastIndexOf('/');
  return index === -1 ? path : path.slice(index + 1);
}

// 撤回要「回到上一次提交」，未跟踪 / 新加入索引的文件在 HEAD 里没有版本可回。
// 行级按钮与分组级「全部撤回」共用同一条判定，避免两边口径不一致。
export function canDiscardChange(change: GitChange): boolean {
  return change.kind === 'modified' || change.kind === 'deleted';
}

export function discardablePaths(changes: GitChange[]): string[] {
  return changes.filter(canDiscardChange).map((change) => change.path);
}

export function dirName(path: string): string {
  const index = path.lastIndexOf('/');
  return index <= 0 ? '' : path.slice(0, index);
}

// 仓库相对路径：rootUri 与文件 uri 都是绝对路径（本应用里 uri 就是平台路径）。
export function relativePath(rootUri: string, uri: string): string | undefined {
  const root = rootUri.replace(/\/+$/, '');
  if (uri === root) return undefined;
  if (!uri.startsWith(`${root}/`)) return undefined;
  return uri.slice(root.length + 1);
}

/** relativePath 的逆运算：把仓库相对路径还原成绝对路径（blame 需要绝对 fileUri）。 */
export function absolutePath(rootUri: string, path: string): string {
  return `${rootUri.replace(/[\\/]+$/, '')}/${path.replace(/^[\\/]+/, '')}`;
}

export function statusLabel(kind: GitChangeKind): string {
  switch (kind) {
    case 'modified': return '修改';
    case 'added': return '新增';
    case 'deleted': return '删除';
    case 'renamed': return '重命名';
    case 'untracked': return '未跟踪';
    case 'conflicted': return '冲突';
    default: return '变更';
  }
}

export function statusLetter(kind: GitChangeKind): string {
  switch (kind) {
    case 'modified': return 'M';
    case 'added': return 'A';
    case 'deleted': return 'D';
    case 'renamed': return 'R';
    case 'untracked': return 'U';
    case 'conflicted': return '!';
    default: return 'M';
  }
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatRelativeTime(time: number, now = Date.now()): string {
  if (!time) return '';
  const diff = Math.max(0, now - time * 1000);
  if (diff < MINUTE) return '刚刚';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} 分钟前`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} 小时前`;
  if (diff < 30 * DAY) return `${Math.floor(diff / DAY)} 天前`;
  const date = new Date(time * 1000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// 未配置身份时给用户可直接照抄的命令：在集成终端里执行即可写进全局 ~/.gitconfig。
export const GIT_IDENTITY_COMMANDS = [
  'git config --global user.name "你的名字"',
  'git config --global user.email "you@example.com"'
] as const;

// 面板顶部常驻显示的一行身份描述。
export function identityText(identity: { name?: string; email?: string }): string {
  if (identity.name && identity.email) return `${identity.name} <${identity.email}>`;
  return identity.name ?? identity.email ?? '未配置';
}
