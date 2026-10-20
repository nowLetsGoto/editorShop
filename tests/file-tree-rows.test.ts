import { describe, expect, it } from 'vitest';
import { buildTreeRows } from '../preFix/workbench/file-tree-rows';
import type { DirectoryEntry } from '../shared/protocol';

const directory = (name: string, uri = `/root/${name}`): DirectoryEntry => ({ name, uri, type: 'directory' });
const file = (name: string, uri = `/root/${name}`): DirectoryEntry => ({ name, uri, type: 'file' });

const shape = (rows: ReturnType<typeof buildTreeRows>): Array<[string, number, boolean]> =>
  rows.map((row) => [row.entry.name, row.depth, row.expanded]);

describe('buildTreeRows', () => {
  it('在全部收起时只产出根层条目', () => {
    const rows = buildTreeRows([directory('src'), file('README.md')], new Map());

    expect(shape(rows)).toEqual([
      ['src', 0, false],
      ['README.md', 0, false]
    ]);
  });

  it('展开一层时子项紧跟父项之后且深度为 1', () => {
    const src = directory('src');
    const expanded = new Map([[src.uri, [file('index.ts', '/root/src/index.ts')]]]);

    const rows = buildTreeRows([src, file('README.md')], expanded);

    expect(shape(rows)).toEqual([
      ['src', 0, true],
      ['index.ts', 1, false],
      ['README.md', 0, false]
    ]);
  });

  it('嵌套展开时按父→子→孙顺序产出深度 2 的孙项', () => {
    const src = directory('src');
    const components = directory('components', '/root/src/components');
    const expanded = new Map([
      [src.uri, [components]],
      [components.uri, [file('Button.tsx', '/root/src/components/Button.tsx')]]
    ]);

    const rows = buildTreeRows([src], expanded);

    expect(shape(rows)).toEqual([
      ['src', 0, true],
      ['components', 1, true],
      ['Button.tsx', 2, false]
    ]);
  });

  it('从 map 移除后子项不再出现（模拟收起）', () => {
    const src = directory('src');
    const expanded = new Map([[src.uri, [file('index.ts', '/root/src/index.ts')]]]);

    expect(buildTreeRows([src], expanded)).toHaveLength(2);
    expanded.delete(src.uri);
    expect(shape(buildTreeRows([src], expanded))).toEqual([['src', 0, false]]);
  });

  it('忽略 map 中不在可见树内的 uri', () => {
    const expanded = new Map([['/root/ghost', [file('x.ts', '/root/ghost/x.ts')]]]);

    expect(shape(buildTreeRows([file('README.md')], expanded))).toEqual([['README.md', 0, false]]);
  });

  it('不修改传入的 roots 与 expanded', () => {
    const src = directory('src');
    const children = Object.freeze([file('index.ts', '/root/src/index.ts')]);
    const roots = Object.freeze([src, file('README.md')]);
    const expanded = new Map([[src.uri, children]]);

    buildTreeRows(roots, expanded);

    expect(roots).toHaveLength(2);
    expect(expanded.size).toBe(1);
    expect(expanded.get(src.uri)).toBe(children);
  });
});
