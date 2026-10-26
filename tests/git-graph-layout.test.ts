import { describe, expect, it } from 'vitest';
import type { GitGraphNode } from '../shared/protocol';
import { graphColumnX, graphLinePath, layoutGraph } from '../preFix/workbench/git-graph-layout';

const node = (hash: string, parents: string[] = []): GitGraphNode => ({
  hash,
  shortHash: hash.slice(0, 7),
  author: '测试用户',
  time: 1,
  subject: hash,
  parents,
  refs: []
});

// 连线断言只看「从哪列到哪列」，贯穿/半行由单独用例覆盖。
const shape = (lines: { from: number; to: number }[]): string[] =>
  lines.map((line) => `${line.from}->${line.to}`);

describe('layoutGraph', () => {
  it('线性历史全部落在同一列', () => {
    // git log 是新→旧，所以 ccc 在最前面。
    const layout = layoutGraph([node('ccc', ['bbb']), node('bbb', ['aaa']), node('aaa')]);

    expect(layout.rows.map((row) => row.column)).toEqual([0, 0, 0]);
    expect(layout.columns).toBe(1);
    // 首个提交的连线从节点出发（不在画布上缘留一截），后续行由上一行贯穿下来。
    expect(layout.rows[0].lines).toEqual([{ from: 0, to: 0 }]);
    expect(layout.rows[1].lines).toEqual([{ from: 0, to: 0, fromTop: true }]);
    expect(layout.rows[2].lines).toEqual([]);
  });

  it('分叉后新开一列，合并时用弧线回到主线', () => {
    const layout = layoutGraph([node('ccc', ['bbb', 'ddd']), node('bbb', ['aaa']), node('ddd'), node('aaa')]);

    expect(layout.rows[0].column).toBe(0);
    // 合并提交同时连向第一父提交所在列与第二父提交新开的列。
    expect(shape(layout.rows[0].lines)).toEqual(expect.arrayContaining(['0->0', '0->1']));
    expect(layout.columns).toBe(2);
    expect(layout.rows[1].column).toBe(0);
    // 分支在 ddd 那一行合回主线，根提交因此回到第 0 列。
    expect(layout.rows[3].column).toBe(0);
  });

  it('根提交不留空列，列数不随历史长度增长', () => {
    const layout = layoutGraph([node('ccc', ['bbb']), node('bbb', ['aaa']), node('aaa')]);

    expect(layout.columns).toBe(1);
    expect(layout.rows[2].lines).toEqual([]);
  });

  it('窗口外的父提交不占列', () => {
    // outside 不在窗口里：这一列到头，不该为它新开一列。
    const layout = layoutGraph([node('bbb', ['aaa', 'outside']), node('aaa')]);

    expect(layout.columns).toBe(1);
    expect(shape(layout.rows[0].lines)).toEqual(['0->0']);
  });

  it('两条分支合回同一父提交后，不会留下悬空的车道', () => {
    const layout = layoutGraph([
      node('ccc', ['bbb', 'ddd']),
      node('bbb', ['aaa']),
      node('ddd', ['aaa']),
      node('aaa')
    ]);

    // ddd 那一行把第 1 列合回第 0 列：一条弧线，加主线的贯穿竖线。
    expect(shape(layout.rows[2].lines).sort()).toEqual(['0->0', '1->0']);
    expect(layout.rows[2].lines.find((line) => line.from === 0)?.fromTop).toBe(true);
    // 根提交没有父提交，就不该再画出任何连线（曾经会多出一条悬空竖线）。
    expect(layout.rows[3].lines).toEqual([]);
  });
});

describe('graphLinePath', () => {
  it('贯穿整行的车道从画布上缘画到底', () => {
    expect(graphLinePath({ from: 1, to: 1, fromTop: true }, 22)).toBe('M 18 0 L 18 22');
  });

  it('本行自己的连线从节点（行中线）往下画', () => {
    // 第 1 列中心 = 1 * 12 + 6 = 18。
    expect(graphLinePath({ from: 1, to: 1 }, 22)).toBe('M 18 11 L 18 22');
  });

  it('跨列画贝塞尔弧线，控制点取两端中点', () => {
    const path = graphLinePath({ from: 0, to: 1 }, 22);

    expect(path.startsWith('M 6 11 C')).toBe(true);
    expect(path.endsWith('18 22')).toBe(true);
    expect(path).toContain('6 16.5');
    expect(path).toContain('18 16.5');
  });

  it('圆点与连线共用同一份列坐标，不会错开', () => {
    const path = graphLinePath({ from: 2, to: 2, fromTop: true }, 22);

    expect(path.startsWith(`M ${graphColumnX(2)} 0`)).toBe(true);
  });
});
