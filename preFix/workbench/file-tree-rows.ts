import type { DirectoryEntry } from '../../shared/protocol';

export interface TreeRow {
  entry: DirectoryEntry;
  depth: number;
  expanded: boolean;
}

// 把「根条目 + 已加载子项」折叠成可视行序列：深度优先，展开的目录在其后插入子项。
// 纯函数，不修改入参；expanded 中不在可见树内的 uri 自然被忽略。
export function buildTreeRows(
  roots: readonly DirectoryEntry[],
  expanded: ReadonlyMap<string, readonly DirectoryEntry[]>
): TreeRow[] {
  const rows: TreeRow[] = [];

  const visit = (entries: readonly DirectoryEntry[], depth: number): void => {
    for (const entry of entries) {
      const children = expanded.get(entry.uri);
      rows.push({ entry, depth, expanded: children !== undefined });
      if (children) visit(children, depth + 1);
    }
  };

  visit(roots, 0);
  return rows;
}
