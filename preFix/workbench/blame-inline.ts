import type { GitBlameLine } from '../../shared/protocol';
import { formatRelativeTime } from './git-panel-model';
import { zhT, type Translate } from '../i18n/translate';

/** 与正文之间留一个 em 空格，标注不会贴着代码。 */
const GAP = '\u2003';
/** 未提交的行的 blame 哈希是全 0：没有可回退的提交，不能把它当 id 展示。 */
const UNCOMMITTED_HASH = /^0+$/;

export function isUncommittedBlame(info: GitBlameLine): boolean {
  return UNCOMMITTED_HASH.test(info.hash);
}

/**
 * 注入锚点必须落在行尾（该行的最大列）。用列 1 会把整行正文挤到标注右边，
 * 看起来像「代码被 metadata 改写了」——这正是行内 blame 曾经的样子。
 */
export function inlineBlameAnchor(lineMaxColumn: number): number {
  return Math.max(1, lineMaxColumn);
}

/** 行尾摘要：作者 · 时间 · 短哈希。 */
// 编辑器适配层尚未透传 t，保留 zhT 默认以免线上调用崩溃；传 t 后即可跟随语言切换。
export function inlineBlameText(info: GitBlameLine, t: Translate = zhT, now = Date.now()): string {
  if (isUncommittedBlame(info)) return t('blame.uncommitted', { gap: GAP });
  const fields = [info.author, formatRelativeTime(t, info.time, now), info.shortHash].filter((field) => field.length > 0);
  return `${GAP}${fields.join(' · ')}`;
}

/**
 * 悬停详情：提交信息 + 作者/时间 + 完整提交 id。
 * id 用行内代码呈现，配合 sticky hover 可以选中复制，用于回退代码。
 */
// 与 inlineBlameText 同理：默认 zhT 只为兼容未改造的调用方，显式传 t 才是跟随语言。
export function inlineBlameHover(info: GitBlameLine, t: Translate = zhT, now = Date.now()): string {
  if (isUncommittedBlame(info)) return t('blame.uncommittedHover');
  const lines = [t('blame.hoverTitle', { summary: info.summary || t('git.noCommitMessage') })];
  const meta = [info.author, formatRelativeTime(t, info.time, now)].filter((field) => field.length > 0).join(' · ');
  if (meta) lines.push('', meta);
  lines.push('', `\`${info.hash}\``);
  return lines.join('\n');
}
