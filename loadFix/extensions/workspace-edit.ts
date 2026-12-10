import type { ExtensionTextEdit } from '../../shared/protocol';
import { uriOf } from './language-results';

// WorkspaceEdit / TextEdit 是扩展会 `new` 的值对象。
// 这里只负责「收集编辑」与「归一化成可传输结构」，落到哪个缓冲区由宿主决定。

export interface EditPoint {
  line: number;
  character: number;
}

export interface EditRange {
  start: EditPoint;
  end: EditPoint;
}


export class TextEdit {
  constructor(readonly range: EditRange, readonly newText: string) {}

  static replace(range: EditRange, newText: string): TextEdit {
    return new TextEdit(range, newText);
  }

  static insert(position: EditPoint, newText: string): TextEdit {
    return new TextEdit({ start: position, end: position }, newText);
  }

  static delete(range: EditRange): TextEdit {
    return new TextEdit(range, '');
  }
}

export class WorkspaceEdit {
  private readonly byUri = new Map<string, unknown[]>();

  replace(uri: unknown, range: EditRange, newText: string): void {
    this.push(uri, TextEdit.replace(range, newText));
  }

  insert(uri: unknown, position: EditPoint, newText: string): void {
    this.push(uri, TextEdit.insert(position, newText));
  }

  delete(uri: unknown, range: EditRange): void {
    this.push(uri, TextEdit.delete(range));
  }

  set(uri: unknown, edits: unknown[]): void {
    const key = uriOf(uri);
    if (key && Array.isArray(edits)) this.byUri.set(key, edits.slice(0, 5000));
  }

  get(uri: unknown): unknown[] | undefined {
    const key = uriOf(uri);
    return key ? this.byUri.get(key) : undefined;
  }

  has(uri: unknown): boolean {
    const key = uriOf(uri);
    return key ? this.byUri.has(key) : false;
  }

  get size(): number {
    return this.byUri.size;
  }

  entries(): Array<[string, unknown[]]> {
    return [...this.byUri.entries()];
  }

  private push(uri: unknown, edit: unknown): void {
    const key = uriOf(uri);
    if (!key) return;
    const list = this.byUri.get(key) ?? [];
    list.push(edit);
    this.byUri.set(key, list);
  }
}

/** 过滤非法编辑并按位置排序；0 基行列转成 1 基，越界值直接丢弃。 */
export function normalizeEdits(edits: unknown[]): ExtensionTextEdit[] {
  const result: ExtensionTextEdit[] = [];
  for (const item of edits.slice(0, 5000)) {
    const edit = item as { range?: EditRange; newText?: unknown };
    const range = edit?.range;
    if (!range || typeof edit.newText !== 'string') continue;
    const start = range.start;
    const end = range.end;
    if (!validPoint(start) || !validPoint(end)) continue;
    result.push({
      line: start.line + 1,
      column: start.character + 1,
      endLine: end.line + 1,
      endColumn: end.character + 1,
      newText: edit.newText.slice(0, 2_000_000)
    });
  }
  // 从后往前应用时位置才稳定，但渲染层一次性提交，顺序不影响结果；这里按位置排好便于测试。
  return result.sort((a, b) => a.line - b.line || a.column - b.column);
}

function validPoint(point: EditPoint | undefined): point is EditPoint {
  return Boolean(
    point
    && Number.isInteger(point.line)
    && Number.isInteger(point.character)
    && point.line >= 0
    && point.character >= 0
    && point.line < 10_000_000
    && point.character < 10_000_000
  );
}
