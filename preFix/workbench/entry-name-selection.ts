/** 名称输入框里可循环选购的三段：主文件名 / 全名 / 扩展名。 */
export type NameSelectionSegment = 'prefix' | 'all' | 'suffix';

export interface NameSelectionRange {
  start: number;
  end: number;
}

/**
 * 计算选区，对齐 VS Code 的命名输入体验：
 * - 目录（或无扩展名、点文件）始终全选；
 * - 文件默认只选主文件名（最后一个点之前），不选后缀；
 * - 无扩展名时 后缀 段退化为全选。
 */
export function nameSelectionRange(
  value: string,
  segment: NameSelectionSegment,
  isDirectory: boolean
): NameSelectionRange {
  const dotIndex = value.lastIndexOf('.');
  if (isDirectory || dotIndex <= 0 || segment === 'all') {
    return { start: 0, end: value.length };
  }
  if (segment === 'suffix') return { start: dotIndex + 1, end: value.length };
  return { start: 0, end: dotIndex };
}

/** F2 的循环顺序：前缀 → 全名 → 后缀 → 前缀（VS Code 同款）。 */
export function nextNameSelectionSegment(segment: NameSelectionSegment): NameSelectionSegment {
  if (segment === 'prefix') return 'all';
  if (segment === 'all') return 'suffix';
  return 'prefix';
}
