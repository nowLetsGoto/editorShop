import type { DirectoryEntry } from '../../shared/protocol';

export interface TreeRow {
  entry: DirectoryEntry;
  depth: number;
  expanded: boolean;
}

/** 行内新建输入框在可视行序列里的插入位置。 */
export interface DraftRowPlacement {
  /** 插在第 index 行之前；等于 rows.length 表示插在末尾。 */
  index: number;
  depth: number;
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

/**
 * 计算行内新建输入框该插在哪。
 * 对齐 VS Code 默认排序（目录优先 + 自然序）下空名占位项的落点：
 * - 新建文件夹（目录组、空名排最前）→ 该层第一行；
 * - 新建文件（文件组、空名排最前）→ 该层第一个已有文件之前；若该层只有目录（或为空）→ 目录组之后。
 * 目标目录不在可见行里（例如已被删除/折叠）时返回 undefined，调用方据此不渲染输入框。
 */
export function locateDraftRow(
  rows: readonly TreeRow[],
  rootUri: string,
  directoryUri: string,
  isDirectory: boolean
): DraftRowPlacement | undefined {
  if (directoryUri === rootUri) {
    const depth = 0;
    // 新建文件夹：目录组首位，即该层第一行。
    if (isDirectory) return { index: 0, depth };
    // 新建文件：跳过所有目录（含它们的展开子项），插到第一个文件行之前；没有文件则放到末尾。
    const firstFile = rows.findIndex((row) => row.depth === depth && row.entry.type !== 'directory');
    return { index: firstFile >= 0 ? firstFile : rows.length, depth };
  }

  const folderIndex = rows.findIndex((row) => row.entry.uri === directoryUri);
  if (folderIndex < 0) return undefined;
  const depth = rows[folderIndex].depth;
  const levelDepth = depth + 1;
  // 该目录的可见子树范围：[folderIndex + 1, subtreeEnd)。
  let subtreeEnd = folderIndex + 1;
  while (subtreeEnd < rows.length && rows[subtreeEnd].depth > depth) subtreeEnd += 1;

  if (isDirectory) return { index: folderIndex + 1, depth: levelDepth };
  // 新建文件：第一个同层文件之前；同级全是目录（或没有子项）时落在该层末尾。
  for (let index = folderIndex + 1; index < subtreeEnd; index += 1) {
    if (rows[index].depth === levelDepth && rows[index].entry.type !== 'directory') {
      return { index, depth: levelDepth };
    }
  }
  return { index: subtreeEnd, depth: levelDepth };
}
