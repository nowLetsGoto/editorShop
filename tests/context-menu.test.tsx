import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ContextMenu } from '../preFix/workbench/ContextMenu';

// 工程无 jsdom：只验证结构与无障碍语义，位置钳制与键盘导航依赖真实布局，不做 DOM 测试。
const render = (): string => renderToStaticMarkup(
  <ContextMenu
    x={10}
    y={20}
    items={[
      { id: 'reveal', label: '在 Finder 中显示', onSelect: () => undefined },
      { id: 'paste', label: '粘贴', onSelect: () => undefined },
      { id: 'delete', label: '删除', onSelect: () => undefined, disabled: true }
    ]}
    onClose={() => undefined}
  />
);

describe('ContextMenu', () => {
  it('渲染为 menu 容器，每个条目一个 menuitem', () => {
    const html = render();

    expect(html).toContain('role="menu"');
    expect(html.match(/role="menuitem"/g)).toHaveLength(3);
    expect(html).toContain('在 Finder 中显示');
    expect(html).toContain('粘贴');
  });

  it('禁用项带 aria-disabled 且不可聚焦', () => {
    const html = render();

    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('tabindex="-1"');
    // 只应出现在禁用项上
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(1);
  });

  it('按点击位置渲染（未测量前先落在给定坐标）', () => {
    const html = render();

    expect(html).toContain('left:10px');
    expect(html).toContain('top:20px');
  });

  it('有子菜单的项标记 aria-haspopup 并带右向指示图标', () => {
    const html = renderToStaticMarkup(
      <ContextMenu
        x={0}
        y={0}
        items={[
          { id: 'settings', label: '设置', onSelect: () => undefined },
          {
            id: 'theme',
            label: '主题',
            submenu: [{ id: 'theme-default', label: '默认主题（当前）', onSelect: () => undefined }]
          }
        ]}
        onClose={() => undefined}
      />
    );

    expect(html).toContain('aria-haspopup="menu"');
    // 指示图标是 svg，父项有它、普通项没有。
    expect(html.match(/<svg/g)).toHaveLength(1);
    // 子菜单未展开时不应渲染其中的条目
    expect(html).not.toContain('默认主题（当前）');
  });
});
