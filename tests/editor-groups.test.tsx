import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EditorGroups } from '../preFix/workbench/EditorGroups';
import { resizePair } from '../preFix/workbench/ResizableSplit';
import { Tabs } from '../preFix/workbench/Tabs';
import { createInitialLayout, openUri, splitGroup } from '../preFix/workbench/editor-layout';

describe('EditorGroups 结构', () => {
  it('单组渲染一个 group，不渲染分隔条', () => {
    const layout = openUri(createInitialLayout(), '/a.ts');
    const html = renderToStaticMarkup(
      <EditorGroups layout={layout} renderGroup={(groupId) => <span>{groupId}</span>} />
    );
    expect(html.match(/role="group"/g)).toHaveLength(1);
    expect(html).toContain('data-active-group="true"');
    expect(html).not.toContain('role="separator"');
  });

  it('拆分后渲染两个编辑组与一个可访问的分隔条，只有活动组标记为 active', () => {
    let layout = openUri(createInitialLayout(), '/a.ts');
    layout = splitGroup(layout, 'group-1').layout;
    const html = renderToStaticMarkup(
      <EditorGroups layout={layout} renderGroup={(groupId) => <span>{groupId}</span>} />
    );
    expect(html.match(/role="group"/g)).toHaveLength(2);
    expect(html.match(/role="separator"/g)).toHaveLength(1);
    expect(html).toContain('aria-orientation="vertical"');
    expect(html.match(/data-active-group="true"/g)).toHaveLength(1);
    expect(html).toContain('group-2');
  });
});

describe('ResizableSplit 比例拖动', () => {
  it('拖动分隔条只改变相邻两栏且两者之和保持不变', () => {
    expect(resizePair([0.5, 0.5], 0, 0.1)).toEqual([0.6, 0.4]);
    expect(resizePair([0.5, 0.5], 0, 0.1).reduce((sum, ratio) => sum + ratio, 0)).toBe(1);
  });

  it('两侧都被限制在最小比例，不会产生 NaN 或越界比例', () => {
    expect(resizePair([0.5, 0.5], 0, 10)).toEqual([0.88, 0.12]);
    expect(resizePair([0.5, 0.5], 0, -10)).toEqual([0.12, 0.88]);
    expect(resizePair([0.5, 0.5, 0.5], 0, 0.1)).toEqual([0.6, 0.4, 0.5]);
  });
});

describe('Tabs 拆分入口', () => {
  it('传入 onSplit 时渲染拆分按钮且不嵌套在 tab 按钮中', () => {
    const html = renderToStaticMarkup(
      <Tabs
        items={[{ uri: '/a.ts', title: 'a.ts' }]}
        activeUri="/a.ts"
        onSelect={() => undefined}
        onClose={() => undefined}
        onSplit={() => undefined}
      />
    );
    expect(html).toContain('aria-label="在右侧拆分"');
    expect(html).not.toMatch(/<button[^>]*>(?:(?!<\/button>)[\s\S])*<button/);
  });
});
