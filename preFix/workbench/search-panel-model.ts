import type { ReplaceOutcome, SearchMatch, SearchOutcome } from '../../shared/protocol';
import type { Translate } from '../i18n/translate';

/** 汇总搜索结果文案；t 由面板传入，保证结果摘要跟随当前语言。 */
export function describeOutcome(outcome: SearchOutcome, t: Translate): string {
  const matchCount = outcome.files.reduce((sum, file) => sum + file.matches.length, 0);
  let text = t('search.summary', { files: outcome.files.length, matches: matchCount });

  if (outcome.truncated) text += t('search.summaryTruncated');
  if (outcome.cancelled) text += t('search.summaryCancelled');

  const { binary, tooLarge, unreadable } = outcome.skipped;
  const skipped = binary + tooLarge + unreadable;
  if (skipped > 0) {
    text += t('search.summarySkipped', { skipped, binary, tooLarge, unreadable });
  }

  return text;
}

// preview 可能被截断，命中区间超出可见文本时不能套 <mark>，否则高亮会错位。
// 截断时末尾的省略号不是真实字符，可见长度必须减 1，否则会把 … 一起高亮。
export function canHighlight(match: SearchMatch, previewLength: number): boolean {
  const visibleLength = match.previewTruncated ? previewLength - 1 : previewLength;
  return match.column + match.length <= visibleLength;
}

/**
 * 替换结果的汇总文案。必须把「有意跳过的未保存文档」和「失败项」分别说清楚：
 * 前者是保护性跳过，后者是真的没改成，混为一谈会让用户误以为全都替换成功了。
 */
export function describeReplaceOutcome(outcome: ReplaceOutcome, t: Translate): string {
  let text = t('search.replaceSummary', {
    files: outcome.files.length,
    matches: outcome.totalReplacements
  });

  if (outcome.skippedDirty > 0) text += t('search.replaceSummaryDirty', { count: outcome.skippedDirty });
  if (outcome.failures.length > 0) text += t('search.replaceSummaryFailed', { count: outcome.failures.length });
  if (outcome.truncated) text += t('search.replaceSummaryTruncated');

  const { binary, tooLarge, unreadable } = outcome.skipped;
  const skipped = binary + tooLarge + unreadable;
  if (skipped > 0) {
    text += t('search.summarySkipped', { skipped, binary, tooLarge, unreadable });
  }

  return text;
}
