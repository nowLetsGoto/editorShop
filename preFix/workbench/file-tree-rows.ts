import type { DirectoryEntry } from '../../shared/protocol';

export interface TreeRow {
  entry: DirectoryEntry;
  depth: number;
  expanded: boolean;
}

// 与 VS Code comparers.ts 同源的名称比较器：numeric 让 file2 排在 file10 前，
// sensitivity: 'base' 忽略大小写与重音差异，避免字母大小写打乱分组观感。
const NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * 目录条目排序比较，对齐 VS Code FileSorter 的默认档（sortOrder=default）：
 * 1) 文件夹永远排在文件前；
 * 2) 组内按自然序比较名称；
 * 3) numeric 会把 foo1 与 foo01 视作相等，此时按长度（短者在前）再按码点消歧，
 *    保证比较结果确定、与输入顺序无关。
 */
export function compareDirectoryEntries(left: DirectoryEntry, right: DirectoryEntry): number {
  const leftDir = left.type === 'directory';
  const rightDir = right.type === 'directory';
  if (leftDir !== rightDir) return leftDir ? -1 : 1;

  const byName = NAME_COLLATOR.compare(left.name, right.name);
  if (byName !== 0) return byName;
  if (left.name === right.name) return 0;
  if (left.name.length !== right.name.length) return left.name.length < right.name.length ? -1 : 1;
  return left.name < right.name ? -1 : 1;
}

// 把「根条目 + 已加载子项」折叠成可视行序列：深度优先，展开的目录在其后插入子项。
// 每一层都先排序（复制数组，不修改入参）；expanded 中不在可见树内的 uri 自然被忽略。
export function buildTreeRows(
  roots: readonly DirectoryEntry[],
  expanded: ReadonlyMap<string, readonly DirectoryEntry[]>
): TreeRow[] {
  const rows: TreeRow[] = [];

  const visit = (entries: readonly DirectoryEntry[], depth: number): void => {
    for (const entry of [...entries].sort(compareDirectoryEntries)) {
      const children = expanded.get(entry.uri);
      rows.push({ entry, depth, expanded: children !== undefined });
      if (children) visit(children, depth + 1);
    }
  };

  visit(roots, 0);
  return rows;
}
