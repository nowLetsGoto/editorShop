import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SplitPane, calculateDraggedWidth, isCollapsedWidth } from '../preFix/workbench/SplitPane';

const render = (collapsed: boolean): string => renderToStaticMarkup(
  <SplitPane
    collapsed={collapsed}
    left={<aside id="sidebar">面板内容</aside>}
    right={<main id="editor">编辑器</main>}
  />
);

const firstChildTag = (html: string): string => /^<div[^>]*>(<div[^>]*>)/.exec(html)?.[1] ?? '';

describe('SplitPane 收起/展开结构', () => {
  it('收起时左列为 0，但分隔条仍渲染且可抓取', () => {
    const html = render(true);

    expect(html).toContain('<aside id="sidebar">面板内容</aside>');
    expect(html).toContain('<main id="editor">');
    expect(html).toContain('grid-template-columns:0px 6px minmax(0, 1fr)');
    expect(html).toContain('role="separator"');
    expect(html).toContain('aria-valuenow="0"');
  });

  it('展开时列宽、分隔条和两侧内容都存在', () => {
    const html = render(false);

    expect(html).toContain('grid-template-columns:260px 6px minmax(0, 1fr)');
    expect(html).toContain('role="separator"');
    expect(html).toContain('<aside id="sidebar">面板内容</aside>');
    expect(html).toContain('<main id="editor">');
  });

  it('左侧内容始终在容器第一个子位置，包裹层随收起态切换但子树不卸载', () => {
    const collapsedHtml = render(true);
    const expandedHtml = render(false);

    // 两种状态都是「容器 → 包裹 div → aside」：位置/类型/key 一致，React 复用同一 fiber。
    expect(collapsedHtml).toMatch(/^<div[^>]*><div[^>]*><aside id="sidebar">/);
    expect(expandedHtml).toMatch(/^<div[^>]*><div[^>]*><aside id="sidebar">/);

    expect(firstChildTag(collapsedHtml)).toMatch(/^<div/);
    // 包裹层 class 不同，证明 display 状态确实随 collapsed 切换。
    expect(firstChildTag(collapsedHtml)).not.toBe(firstChildTag(expandedHtml));
  });
});

describe('分隔条绝对拖拽宽度', () => {
  it('从收起态的 0 宽开始向右拖，宽度按 pointerdown 起点平滑增长', () => {
    expect(calculateDraggedWidth(0, 100, 101)).toBe(1);
    expect(calculateDraggedWidth(0, 100, 180)).toBe(80);
  });

  it('向左越过起点时钳制为 0', () => {
    expect(calculateDraggedWidth(0, 100, 99)).toBe(0);
    expect(calculateDraggedWidth(20, 100, 50)).toBe(0);
  });

  it('宽度上限钳制为 560', () => {
    expect(calculateDraggedWidth(500, 100, 200)).toBe(560);
  });

  it('松手时宽度为 0 才判定收起，宽度大于 0 判定展开', () => {
    expect(isCollapsedWidth(0)).toBe(true);
    expect(isCollapsedWidth(1)).toBe(false);
  });
});
