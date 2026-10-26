import { describe, expect, it } from 'vitest';
import {
  countLines,
  overviewLaneMarks,
  overviewMarks,
  type OverviewMark
} from '../preFix/workbench/diff-overview-model';
import type { GitDiffHunk } from '../shared/protocol';

/** 用「行区间」快速构造 hunk，避免每个用例都写一遍 start/end。 */
const hunk = (original: readonly [number, number], modified: readonly [number, number]): GitDiffHunk => ({
  original: { start: original[0], end: original[1] },
  modified: { start: modified[0], end: modified[1] }
});

/**
 * 标尺的核心不变量：块必须落在轨道内、且高度为正，否则会出现「块压在滚动条上」
 * 或「画了个看不见的块」两类线上事故。
 *
 * top + height 用容差比较：top 与 height 都是浮点除法，7/10 + 3/10 未必精确等于 1；
 * 上界本身由整数关系 end <= totalLines + 1 严格保证，这里两者都断言。
 */
const expectInvariants = (marks: readonly OverviewMark[], totalLines: number): void => {
  for (const mark of marks) {
    expect(mark.height).toBeGreaterThan(0);
    expect(mark.top).toBeGreaterThanOrEqual(0);
    expect(mark.top + mark.height).toBeLessThanOrEqual(1 + 1e-12);
    expect(mark.end).toBeLessThanOrEqual(totalLines + 1);
    expect(mark.start).toBeGreaterThanOrEqual(1);
    // 冗余但重要的自洽性：line/lines 必须能从 start/end 推出来，否则 title 文案会和块对不上。
    expect(mark.line).toBe(mark.start);
    expect(mark.lines).toBe(mark.end - mark.start);
    expect(Number.isFinite(mark.top)).toBe(true);
    expect(Number.isFinite(mark.height)).toBe(true);
  }
};

describe('countLines', () => {
  // 必须与 Monaco model.getLineCount() 一致：空串 0 行，末尾换行多出一行。
  const cases: ReadonlyArray<readonly [label: string, text: string, expected: number]> = [
    ['空串算 0 行', '', 0],
    ['单行无换行', 'a', 1],
    ['末尾 LF 多一行', 'a\n', 2],
    ['中间 LF', 'a\nb', 2],
    ['CRLF 只算一次', 'a\r\nb', 2],
    ['孤立 CR 也算换行', 'a\rb', 2]
  ];

  it.each(cases)('%s', (_label, text, expected) => {
    expect(countLines(text)).toBe(expected);
  });

  it('连续换行与纯换行文本', () => {
    expect(countLines('\n')).toBe(2);
    expect(countLines('a\n\nb')).toBe(3);
    expect(countLines('a\r\rb')).toBe(3);
    expect(countLines('a\r\n')).toBe(2);
    expect(countLines('a\r\nb\r\nc')).toBe(3);
  });

  it('与按 /\\r\\n|\\r|\\n/ 切行的结果一致', () => {
    const samples = ['', 'a', 'a\n', 'a\nb', 'a\r\nb', 'a\rb', 'a\r\n\r\nb', '\r\n', '中文\n行\n'];
    for (const sample of samples) {
      const expected = sample.length === 0 ? 0 : sample.split(/\r\n|\r|\n/).length;
      expect(countLines(sample), sample).toBe(expected);
    }
  });
});

describe('overviewLaneMarks — 空输入与空文件', () => {
  it('totalLines 为 0 时两侧都没有块', () => {
    const hunks = [hunk([0, 0], [1, 4])];

    expect(overviewLaneMarks(hunks, 'original', 0)).toEqual([]);
    expect(overviewLaneMarks(hunks, 'modified', 0)).toEqual([]);
    expect(overviewMarks(hunks, 'modified', 0)).toEqual([]);
  });

  it('totalLines 为负数时返回空数组', () => {
    expect(overviewLaneMarks([hunk([1, 3], [1, 3])], 'original', -5)).toEqual([]);
  });

  it('没有 hunk 时返回空数组', () => {
    expect(overviewLaneMarks([], 'original', 10)).toEqual([]);
    expect(overviewLaneMarks([], 'modified', 10)).toEqual([]);
  });

  it('单行文件：整行改动占满轨道', () => {
    const [mark] = overviewMarks([hunk([1, 2], [1, 2])], 'modified', 1);

    expect(mark).toEqual({ start: 1, end: 2, top: 0, height: 1, line: 1, otherLine: 1, lines: 1 });
    expectInvariants([mark], 1);
  });
});

describe('overviewLaneMarks — 新增 / 删除 / 修改', () => {
  const added = hunk([0, 0], [1, 4]);

  it('纯新增只在「改动后」出块，「改动前」的 0 行区间被跳过', () => {
    expect(overviewLaneMarks([added], 'original', 4)).toEqual([]);
    expect(overviewMarks([added], 'modified', 4)).toEqual([
      { start: 1, end: 4, top: 0, height: 0.75, line: 1, otherLine: 1, lines: 3 }
    ]);
  });

  it('即使「改动前」文件非空，0 行区间也不会出块', () => {
    expect(overviewLaneMarks([added], 'original', 12)).toEqual([]);
  });

  const deleted = hunk([1, 4], [0, 0]);

  it('纯删除只在「改动前」出块；「改动后」整文件为空时没有车道', () => {
    expect(overviewMarks([deleted], 'modified', 0)).toEqual([]);
    expect(overviewMarks([deleted], 'original', 4)).toEqual([
      { start: 1, end: 4, top: 0, height: 0.75, line: 1, otherLine: 1, lines: 3 }
    ]);
  });

  it('纯删除时「改动后」的 0 行区间被跳过（对侧仍有其它行）', () => {
    expect(overviewLaneMarks([deleted], 'modified', 6)).toEqual([]);
  });

  it('修改块：两侧各按本侧行区间定位', () => {
    const changed = hunk([3, 5], [3, 6]);

    const [original] = overviewMarks([changed], 'original', 10);
    const [modified] = overviewMarks([changed], 'modified', 10);

    expect(original).toEqual({ start: 3, end: 5, top: 0.2, height: 0.2, line: 3, otherLine: 3, lines: 2 });
    expect(modified).toEqual({ start: 3, end: 6, top: 0.2, height: 0.3, line: 3, otherLine: 3, lines: 3 });
    expectInvariants([original, modified], 10);
  });

  it('otherLine 取对侧 start，对侧没有行时钳到 1', () => {
    const [original] = overviewMarks([deleted], 'original', 10);
    expect(original.otherLine).toBe(1);

    const changed = hunk([5, 7], [6, 9]);
    expect(overviewMarks([changed], 'original', 10)[0].otherLine).toBe(6);
    expect(overviewMarks([changed], 'modified', 10)[0].otherLine).toBe(5);
  });

  it('行号小于 1 时被钳进合法范围', () => {
    // 起点为 0 但终点 > 1：钳完是 1..3，长度按钳后的值算。
    const [mark] = overviewMarks([hunk([0, 3], [1, 4])], 'original', 10);

    expect(mark.start).toBe(1);
    expect(mark.end).toBe(3);
    expect(mark.lines).toBe(2);
    expect(mark.top).toBe(0);
    expectInvariants([mark], 10);

    // 整段都在 0 之前：钳完长度为 0，整块跳过。
    expect(overviewMarks([hunk([-5, -2], [1, 2])], 'original', 10)).toEqual([]);
  });
});

describe('overviewLaneMarks — 截断的 diff', () => {
  it('hunk 行号远超总行数时被钳住，块不溢出轨道', () => {
    const [mark] = overviewMarks([hunk([1, 50], [1, 50])], 'modified', 10);

    expect(mark).toEqual({ start: 1, end: 11, top: 0, height: 1, line: 1, otherLine: 1, lines: 10 });
    expectInvariants([mark], 10);
  });

  it('部分越过截断点的 hunk 只保留可见部分', () => {
    const [mark] = overviewMarks([hunk([8, 20], [8, 20])], 'original', 10);

    expect(mark.start).toBe(8);
    expect(mark.end).toBe(11);
    expect(mark.lines).toBe(3);
    expect(mark.top).toBeCloseTo(0.7, 10);
    expect(mark.height).toBeCloseTo(0.3, 10);
    expect(mark.top + mark.height).toBeLessThanOrEqual(1 + 1e-12);
    expectInvariants([mark], 10);
  });

  it('完全落在截断点之后的 hunk 被跳过', () => {
    expect(overviewMarks([hunk([20, 30], [20, 30])], 'modified', 10)).toEqual([]);
    expect(overviewMarks([hunk([11, 40], [11, 40])], 'original', 10)).toEqual([]);
  });

  it('截断后仍有可显示块的 hunk 与越界 hunk 混在一起时只保留前者', () => {
    const hunks = [hunk([2, 4], [2, 4]), hunk([40, 60], [40, 60])];
    const marks = overviewMarks(hunks, 'modified', 10);

    expect(marks).toHaveLength(1);
    expect(marks[0].start).toBe(2);
    expectInvariants(marks, 10);
  });
});

describe('overviewLaneMarks — 多个 hunk', () => {
  const many = [hunk([1, 2], [1, 3]), hunk([5, 7], [6, 8]), hunk([9, 10], [10, 11])];

  it('按输入顺序输出，数量与 hunk 一致', () => {
    const lane = overviewLaneMarks(many, 'modified', 12);

    expect(lane).toHaveLength(3);
    expect(lane.map((entry) => entry.mark.start)).toEqual([1, 6, 10]);
    expect(lane.map((entry) => entry.mark.lines)).toEqual([2, 2, 1]);
    expectInvariants(lane.map((entry) => entry.mark), 12);
  });

  it('原样带出 hunk 引用，点击时才能直接取两侧 start', () => {
    const lane = overviewLaneMarks(many, 'original', 12);

    lane.forEach((entry, index) => expect(entry.hunk).toBe(many[index]));
  });

  it('overviewMarks 与 overviewLaneMarks().map(mark) 结果一致', () => {
    for (const side of ['original', 'modified'] as const) {
      expect(overviewMarks(many, side, 12)).toEqual(
        overviewLaneMarks(many, side, 12).map((entry) => entry.mark)
      );
    }
  });

  it('不修改传入的 hunks', () => {
    const snapshot = JSON.parse(JSON.stringify(many)) as GitDiffHunk[];

    overviewLaneMarks(many, 'original', 12);
    overviewLaneMarks(many, 'modified', 12);

    expect(many).toEqual(snapshot);
  });
});

describe('overviewLaneMarks — 不变量', () => {
  it('所有场景的块都满足 0 <= top、top + height <= 1、height > 0', () => {
    const scenarios: ReadonlyArray<{ hunks: GitDiffHunk[]; totalLines: number }> = [
      { hunks: [hunk([1, 2], [1, 3])], totalLines: 5 },
      { hunks: [hunk([1, 50], [1, 50])], totalLines: 7 },
      { hunks: [hunk([0, 0], [1, 4])], totalLines: 4 },
      { hunks: [hunk([1, 4], [0, 0])], totalLines: 4 },
      { hunks: [hunk([8, 20], [8, 20])], totalLines: 10 },
      { hunks: [hunk([1, 2], [1, 2])], totalLines: 1 },
      { hunks: [hunk([1, 2], [1, 3]), hunk([5, 7], [6, 8]), hunk([9, 10], [10, 11])], totalLines: 12 }
    ];

    for (const scenario of scenarios) {
      for (const side of ['original', 'modified'] as const) {
        const marks = overviewMarks(scenario.hunks, side, scenario.totalLines);
        expect(marks.length).toBeLessThanOrEqual(scenario.hunks.length);
        expectInvariants(marks, scenario.totalLines);
      }
    }
  });

  it('用 countLines 的行数换算时，末尾追加的块贴住轨道底部', () => {
    const text = 'a\nb\nc\n';
    const totalLines = countLines(text);

    const [mark] = overviewMarks([hunk([0, 0], [4, 5])], 'modified', totalLines);

    expect(totalLines).toBe(4);
    expect(mark.start).toBe(4);
    expect(mark.end).toBe(5);
    expect(mark.top).toBeCloseTo(0.75, 10);
    expect(mark.height).toBeCloseTo(0.25, 10);
    expectInvariants([mark], totalLines);
  });
});

/**
 * 按约定独立重写一遍（不看实现），再和实现对拍：
 * 这是唯一能在「不改源码」的前提下证明测试真的会抓到偏差的办法。
 */
const referenceLaneMarks = (
  hunks: readonly GitDiffHunk[],
  side: 'original' | 'modified',
  totalLines: number
): OverviewMark[] => {
  if (totalLines <= 0) return [];
  const clamp = (value: number): number => Math.min(Math.max(value, 1), totalLines + 1);
  const marks: OverviewMark[] = [];
  for (const item of hunks) {
    const here = side === 'original' ? item.original : item.modified;
    const there = side === 'original' ? item.modified : item.original;
    const start = clamp(here.start);
    const end = clamp(here.end);
    if (end - start <= 0) continue;
    marks.push({
      start,
      end,
      top: (start - 1) / totalLines,
      height: (end - start) / totalLines,
      line: start,
      otherLine: Math.max(there.start, 1),
      lines: end - start
    });
  }
  return marks;
};

describe('overviewLaneMarks — 与独立实现交叉验证', () => {
  // 固定种子的线性同余发生器：覆盖负数、0、越界行号，同时保证结果可复现。
  const seeded = (seed: number): (() => number) => {
    let state = seed;
    return () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state / 2147483648;
    };
  };

  it('随机 hunk 矩阵下与独立实现逐字段一致', () => {
    const random = seeded(20240607);
    const between = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1));

    for (let round = 0; round < 200; round += 1) {
      const totalLines = between(1, 40);
      const hunks: GitDiffHunk[] = Array.from({ length: between(0, 4) }, () => {
        const originalStart = between(-3, 50);
        const modifiedStart = between(-3, 50);
        return {
          original: { start: originalStart, end: originalStart + between(-2, 20) },
          modified: { start: modifiedStart, end: modifiedStart + between(-2, 20) }
        };
      });

      for (const side of ['original', 'modified'] as const) {
        expect(overviewMarks(hunks, side, totalLines)).toEqual(referenceLaneMarks(hunks, side, totalLines));
      }
    }
  });
});
