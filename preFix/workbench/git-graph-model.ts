import type { GitGraphNode } from '../../shared/protocol';
import { formatRelativeTime } from './git-panel-model';

/** 悬停详情的结构化内容：组件只负责排版，字段含义在这里定义清楚。 */
export interface CommitTooltip {
  /** 合并提交的「从哪来、到哪去」，解析不出就省略。 */
  merge?: { from: string; to?: string };
  message: string;
  author: string;
  /** 绝对时间，形如 2026-10-21 14:32。 */
  date: string;
  /** 相对时间，形如 2 天前。 */
  relative: string;
  hash: string;
  refs: string[];
  /** 父提交短哈希：合并提交有两个，根提交为空。 */
  parents: string[];
}

/**
 * git 的默认合并信息已经把「哪个分支合到哪个分支」写在标题里，
 * 与其再去查 refs，不如把它解析出来——数据现成、也不会因为分支被删而失真。
 * 支持 `Merge branch 'x' into 'y'`、`Merge remote-tracking branch 'x' into 'y'`、
 * `Merge pull request #12 from owner/branch into main`。
 */
export function parseMergeSubject(subject: string): { from: string; to?: string } | undefined {
  const pull = /^Merge pull request #\d+ from \S+?\/(\S+) into (\S+)/.exec(subject);
  if (pull) return { from: pull[1], to: pull[2] };

  const branch = /^Merge (?:remote-tracking )?branch '([^']+)'(?: into '([^']+)')?/.exec(subject);
  if (branch) return { from: branch[1], to: branch[2] };
  return undefined;
}

/** 两位补零的本地时间：详情里给人看的，不用 UTC。 */
function formatDateTime(time: number): string {
  const date = new Date(time * 1000);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function commitTooltip(node: GitGraphNode, now = Date.now()): CommitTooltip {
  return {
    merge: node.parents.length > 1 ? parseMergeSubject(node.subject) : undefined,
    message: node.subject || '(无提交信息)',
    author: node.author || '未知作者',
    date: node.time > 0 ? formatDateTime(node.time) : '未知时间',
    relative: node.time > 0 ? formatRelativeTime(node.time, now) : '',
    hash: node.hash,
    refs: node.refs,
    parents: node.parents.map((parent) => parent.slice(0, 7))
  };
}

/** 复制按钮的反馈文案：明确告诉用户复制到剪贴板的是完整 id。 */
export function copyFeedback(node: GitGraphNode): string {
  return `已复制完整提交 id ${node.hash}`;
}
