import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DiffOverviewRuler, type OverviewJump } from '../preFix/workbench/DiffOverviewRuler';
import type { GitDiffHunk } from '../shared/protocol';

const hunk = (original: readonly [number, number], modified: readonly [number, number]): GitDiffHunk => ({
  original: { start: original[0], end: original[1] },
  modified: { start: modified[0], end: modified[1] }
});

const renderRuler = (
  hunks: readonly GitDiffHunk[],
  originalLines: number,
  modifiedLines: number
): string => renderToStaticMarkup(
  <DiffOverviewRuler
    hunks={hunks}
    originalLines={originalLines}
    modifiedLines={modifiedLines}
    onJump={() => undefined}
  />
);

const countButtons = (html: string): number => (html.match(/<button/g) ?? []).length;

/** 从 `calc(49.5% - 8px)` / `3.1%` 这类值里取出百分比数字。 */
const percentOf = (value: string | undefined): number => {
  const match = /(-?\d+(?:\.\d+)?)%/.exec(value ?? '');
  return match ? Number.parseFloat(match[1]) : Number.NaN;
};

/**
 * 车道 div 里只有 button（没有嵌套 div），所以「不含子 div 的 div」正好是两条车道，
 * 顺序与组件里的 LANES 一致：左红（删除）在前、右绿（新增）在后。
 */
const laneContents = (html: string): string[] => [
  ...html.matchAll(/<div[^>]*>((?:(?!<div)[\s\S])*?)<\/div>/g)
].map((match) => match[1]);

interface ButtonProps {
  'aria-label'?: string;
  onClick?: () => void;
  style?: { top?: string; height?: string };
}
type ButtonElement = React.ReactElement<ButtonProps>;

/** 不走 DOM 直接遍历组件返回的元素树，用来真正触发 onClick（测试环境没有 jsdom）。 */
const collectButtons = (node: React.ReactNode, found: ButtonElement[] = []): ButtonElement[] => {
  if (Array.isArray(node)) {
    for (const child of node) collectButtons(child, found);
    return found;
  }
  if (!React.isValidElement(node)) return found;
  const element = node as ButtonElement;
  if (element.type === 'button') found.push(element);
  collectButtons((element.props as { children?: React.ReactNode }).children, found);
  return found;
};

/**
 * 组件内部用 useT()，必须在 React dispatcher 存在时调用。
 * 在真实 SSR 渲染中取回元素树，再用 collectButtons 检查 button/onClick（不依赖 jsdom）。
 */
const renderRulerTree = (props: React.ComponentProps<typeof DiffOverviewRuler>): React.ReactNode => {
  let tree: React.ReactNode = null;
  const Capture = (): null => {
    tree = DiffOverviewRuler(props);
    return null;
  };
  renderToStaticMarkup(<Capture />);
  return tree;
};

describe('DiffOverviewRuler', () => {
  const twoHunks = [hunk([3, 6], [3, 6]), hunk([8, 9], [10, 12])];

  it('渲染 group 容器，按钮总数等于红块数加绿块数', () => {
    const html = renderRuler(twoHunks, 10, 12);
    const lanes = laneContents(html);

    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="改动概览"');
    expect(lanes).toHaveLength(2);
    expect(countButtons(lanes[0])).toBe(2);
    expect(countButtons(lanes[1])).toBe(2);
    expect(countButtons(html)).toBe(4);
  });

  it('纯新增只在绿车道出块，红车道为空', () => {
    const html = renderRuler([hunk([0, 0], [1, 4])], 0, 4);
    const lanes = laneContents(html);

    expect(lanes[0]).not.toContain('<button');
    expect(countButtons(lanes[1])).toBe(1);
    expect(html).not.toContain('删除');
    expect(html).toContain('aria-label="跳转到第 1 行的新增改动"');
  });

  it('纯删除只在红车道出块，绿车道为空', () => {
    const html = renderRuler([hunk([1, 4], [0, 0])], 4, 0);
    const lanes = laneContents(html);

    expect(countButtons(lanes[0])).toBe(1);
    expect(lanes[1]).not.toContain('<button');
    expect(html).not.toContain('新增');
  });

  it('没有块时返回 null（渲染结果为空字符串），不留空壳挡住编辑器右缘', () => {
    expect(renderRuler([], 10, 10)).toBe('');
    expect(renderRuler([hunk([0, 0], [1, 4])], 0, 0)).toBe('');
  });

  it('title 与 aria-label 用本侧行号，格式符合约定', () => {
    const html = renderRuler([hunk([68, 71], [68, 71])], 200, 200);

    expect(html).toContain('title="删除 3 行 · 第 68 行"');
    expect(html).toContain('aria-label="跳转到第 68 行的删除改动"');
    expect(html).toContain('title="新增 3 行 · 第 68 行"');
    expect(html).toContain('aria-label="跳转到第 68 行的新增改动"');
  });

  it('两条车道各用本侧行号，不串行', () => {
    const html = renderRuler([hunk([68, 71], [70, 73])], 200, 200);

    expect(html).toContain('aria-label="跳转到第 68 行的删除改动"');
    expect(html).toContain('aria-label="跳转到第 70 行的新增改动"');
    expect(html).not.toContain('aria-label="跳转到第 70 行的删除改动"');
  });

  it('块的位置与高度落在轨道内，且高度为正', () => {
    const tree = renderRulerTree({
      hunks: twoHunks,
      originalLines: 10,
      modifiedLines: 12,
      onJump: () => undefined
    });
    const buttons = collectButtons(tree);

    expect(buttons).toHaveLength(4);
    for (const button of buttons) {
      const style = button.props.style ?? {};
      // top 现在是 calc(N% - 8px)：8px 是上下透明边框撑出来的点击热区，
      // 视觉色块仍然落在 N% 上，所以断言要取其中的百分比。
      expect(style.top).toMatch(/^calc\(.+% - 8px\)$/);
      const top = percentOf(style.top);
      const height = percentOf(style.height);
      expect(Number.isFinite(top)).toBe(true);
      expect(Number.isFinite(height)).toBe(true);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(height).toBeGreaterThan(0);
      expect(top + height).toBeLessThanOrEqual(100 + 1e-9);
    }
  });

  it('红绿两条车道点同一处改动，给出的跳转目标完全一致', () => {
    const jumps: OverviewJump[] = [];
    const tree = renderRulerTree({
      hunks: twoHunks,
      originalLines: 10,
      modifiedLines: 12,
      onJump: (jump) => jumps.push(jump)
    });
    const buttons = collectButtons(tree);

    expect(buttons).toHaveLength(4);
    buttons.forEach((button) => button.props.onClick?.());

    // 采集顺序：红车道两个 hunk，再绿车道两个 hunk。
    expect(jumps).toEqual([
      { original: 3, modified: 3 },
      { original: 8, modified: 10 },
      { original: 3, modified: 3 },
      { original: 8, modified: 10 }
    ]);
    expect(jumps[0]).toEqual(jumps[2]);
    expect(jumps[1]).toEqual(jumps[3]);
  });

  it('对侧 start 为 0 时跳转目标钳到第 1 行', () => {
    const jumps: OverviewJump[] = [];
    const tree = renderRulerTree({
      hunks: [hunk([1, 4], [0, 0])],
      originalLines: 10,
      modifiedLines: 0,
      onJump: (jump) => jumps.push(jump)
    });

    collectButtons(tree).forEach((button) => button.props.onClick?.());

    expect(jumps).toEqual([{ original: 1, modified: 1 }]);
  });
});
