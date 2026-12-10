import { describe, expect, it } from 'vitest';
import { TextEdit, WorkspaceEdit, normalizeEdits } from '../loadFix/extensions/workspace-edit';

const point = (line: number, character: number) => ({ line, character });
const range = (line: number, column: number, endLine: number, endColumn: number) => ({
  start: point(line, column),
  end: point(endLine, endColumn)
});
const uri = { scheme: 'file', fsPath: '/repo/a.ts', path: '/repo/a.ts', toString: () => 'file:///repo/a.ts' };

describe('WorkspaceEdit', () => {
  it('按文件收集编辑，replace/insert/delete 都落到同一份列表', () => {
    const edit = new WorkspaceEdit();
    edit.replace(uri, range(0, 0, 0, 3), 'let');
    edit.insert(uri, point(1, 0), 'const ');
    edit.delete(uri, range(2, 0, 2, 5));

    expect(edit.size).toBe(1);
    expect(edit.has(uri)).toBe(true);
    expect(edit.get(uri)).toHaveLength(3);
    expect(edit.entries()).toEqual([['file:///repo/a.ts', expect.any(Array)]]);
  });

  it('set 覆盖同一文件的编辑，非法 uri 直接忽略', () => {
    const edit = new WorkspaceEdit();
    edit.set(uri, [TextEdit.insert(point(0, 0), 'a')]);
    edit.set(uri, [TextEdit.insert(point(0, 0), 'b')]);

    expect(edit.get(uri)).toHaveLength(1);
    edit.replace(undefined, range(0, 0, 0, 0), 'x');
    expect(edit.size).toBe(1);
  });
});

describe('编辑归一化', () => {
  it('0 基行列转 1 基，并按位置排序', () => {
    const edits = normalizeEdits([
      TextEdit.replace(range(2, 1, 2, 4), 'b'),
      TextEdit.insert(point(0, 0), 'a')
    ]);

    expect(edits).toEqual([
      { line: 1, column: 1, endLine: 1, endColumn: 1, newText: 'a' },
      { line: 3, column: 2, endLine: 3, endColumn: 5, newText: 'b' }
    ]);
  });

  it('丢弃缺少 range / newText 或行列非法的编辑', () => {
    expect(normalizeEdits([{ range: range(0, 0, 0, 1) }])).toEqual([]);
    expect(normalizeEdits([{ newText: 'x' }])).toEqual([]);
    expect(normalizeEdits([TextEdit.replace({ start: point(-1, 0), end: point(0, 0) }, 'x')])).toEqual([]);
  });
});
