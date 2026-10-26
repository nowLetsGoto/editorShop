import { describe, expect, it } from 'vitest';
import { diffGaps } from '../preFix/workbench/diff-gap';
import type { GitDiffHunk } from '../shared/protocol';

// 区间语义与 git 一致：1 基、end 不含；start === end 表示这一侧没有行。
const hunk = (original: [number, number], modified: [number, number]): GitDiffHunk => ({
  original: { start: original[0], end: original[1] },
  modified: { start: modified[0], end: modified[1] }
});

describe('diffGaps', () => {
  it('纯新增：改动前在插入点之后留占位', () => {
    // @@ -10,0 +11,3 @@：改动后多出 3 行，改动前第 10 行之后是空白。
    const hunks = [hunk([10, 10], [11, 14])];

    expect(diffGaps(hunks, 'original')).toEqual([{ afterLine: 10, lines: 3 }]);
    expect(diffGaps(hunks, 'modified')).toEqual([]);
  });

  it('纯删除：改动后在删除点之后留占位', () => {
    const hunks = [hunk([10, 13], [9, 9])];

    expect(diffGaps(hunks, 'modified')).toEqual([{ afterLine: 9, lines: 3 }]);
    expect(diffGaps(hunks, 'original')).toEqual([]);
  });

  it('两侧行数相同（改写）不留占位，靠红绿底色表达', () => {
    const hunks = [hunk([10, 12], [10, 12])];

    expect(diffGaps(hunks, 'original')).toEqual([]);
    expect(diffGaps(hunks, 'modified')).toEqual([]);
  });

  it('改写的同时多出几行：占位补在改动块末尾，只补差额', () => {
    // 改动前 1 行 → 改动后 3 行：另外 2 行在改动前没有对应内容。
    const hunks = [hunk([2, 3], [2, 5])];

    expect(diffGaps(hunks, 'original')).toEqual([{ afterLine: 2, lines: 2 }]);
    expect(diffGaps(hunks, 'modified')).toEqual([]);
  });

  it('新增文件从第 0 行之后开始：占位补在文件最前面', () => {
    const hunks = [hunk([0, 0], [1, 4])];

    expect(diffGaps(hunks, 'original')).toEqual([{ afterLine: 0, lines: 3 }]);
  });

  it('多个 hunk 各算各的，互不影响', () => {
    const hunks = [hunk([2, 2], [3, 5]), hunk([8, 9], [9, 9]), hunk([12, 13], [12, 14])];

    // 第 1 个纯新增 2 行；第 2 个纯删除 1 行；第 3 个改写后多 1 行。
    expect(diffGaps(hunks, 'original')).toEqual([{ afterLine: 2, lines: 2 }, { afterLine: 12, lines: 1 }]);
    expect(diffGaps(hunks, 'modified')).toEqual([{ afterLine: 9, lines: 1 }]);
  });

  it('没有 hunk 时两侧都没有占位', () => {
    expect(diffGaps([], 'original')).toEqual([]);
    expect(diffGaps([], 'modified')).toEqual([]);
  });
});
