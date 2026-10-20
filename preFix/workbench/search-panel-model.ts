import type { SearchMatch, SearchOutcome } from '../../shared/protocol';

export function describeOutcome(outcome: SearchOutcome): string {
  const matchCount = outcome.files.reduce((sum, file) => sum + file.matches.length, 0);
  let text = `${outcome.files.length} 个文件中有 ${matchCount} 个结果`;

  if (outcome.truncated) text += '；结果已截断（已达上限）';
  if (outcome.cancelled) text += '；已取消';

  const { binary, tooLarge, unreadable } = outcome.skipped;
  const skipped = binary + tooLarge + unreadable;
  if (skipped > 0) {
    text += `；已跳过 ${skipped} 个文件（二进制 ${binary} / 超限 ${tooLarge} / 不可读 ${unreadable}）`;
  }

  return text;
}

// preview 可能被截断，命中区间超出可见文本时不能套 <mark>，否则高亮会错位。
// 截断时末尾的省略号不是真实字符，可见长度必须减 1，否则会把 … 一起高亮。
export function canHighlight(match: SearchMatch, previewLength: number): boolean {
  const visibleLength = match.previewTruncated ? previewLength - 1 : previewLength;
  return match.column + match.length <= visibleLength;
}
