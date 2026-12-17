import { beforeAll, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExplorerTitle, ExplorerViewsMenu, type ExplorerViewOption } from '../preFix/workbench/ExplorerTitle';
import type { ExplorerPane as ExplorerPaneComponent } from '../preFix/workbench/ExplorerPane';

// 工程无 jsdom：只验证静态结构与无障碍语义，点击开合依赖真实布局，不做 DOM 测试。
// ExplorerPane → editor-api 在模块顶层读 window.editorAPI，SSR 下必须先补空壳再动态导入。
let ExplorerPane!: typeof ExplorerPaneComponent;

beforeAll(async () => {
  (globalThis as { window?: unknown }).window = { editorAPI: {} };
  ({ ExplorerPane } = await import('../preFix/workbench/ExplorerPane'));
});

const noop = (): void => undefined;

const filesOption: ExplorerViewOption[] = [
  { id: 'files', label: '文件', visible: true, onToggle: noop }
];

describe('ExplorerTitle', () => {
  it('渲染资源管理器标题与右侧「…」按钮，菜单默认收起', () => {
    const html = renderToStaticMarkup(<ExplorerTitle options={filesOption} />);

    expect(html).toContain('资源管理器');
    expect(html).toContain('aria-label="管理视图"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="menu"');
  });
});

describe('ExplorerViewsMenu', () => {
  it('把分区开关渲染为可勾选菜单项并映射 aria-checked', () => {
    const html = renderToStaticMarkup(
      <ExplorerViewsMenu
        anchor={{ right: 252, bottom: 40 }}
        options={[
          { id: 'files', label: '文件', visible: true, onToggle: noop },
          { id: 'outline', label: '大纲', visible: false, onToggle: noop }
        ]}
        onClose={noop}
      />
    );

    expect(html).toContain('role="menu"');
    expect(html.match(/role="menuitemcheckbox"/g)).toHaveLength(2);
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
    // 勾选图标只出现在可见项上，未勾选项保留同宽占位列。
    expect(html.match(/<svg/g)).toHaveLength(1);
    expect(html).toContain('>文件<');
    expect(html).toContain('>大纲<');
  });

  it('初始位置贴着按钮右缘下方', () => {
    const html = renderToStaticMarkup(
      <ExplorerViewsMenu anchor={{ right: 220, bottom: 40 }} options={filesOption} onClose={noop} />
    );

    // left = 220 - 176（估算宽度）= 44；top = 40 + 4 = 44。
    expect(html).toContain('left:44px');
    expect(html).toContain('top:44px');
  });
});

describe('ExplorerPane', () => {
  it('资源管理器标题栏位于文件分区上方，且文件分区默认展示', () => {
    const html = renderToStaticMarkup(
      <ExplorerPane
        root={undefined}
        onOpenFile={noop}
        onOpenTerminal={noop}
        onEntryMoved={noop}
        onEntryRemoved={noop}
        canRemoveEntry={() => undefined}
        onSaveAs={noop}
        onNotice={noop}
      />
    );

    const titleAt = html.indexOf('资源管理器');
    const filesAt = html.indexOf('aria-expanded="true"');
    expect(titleAt).toBeGreaterThanOrEqual(0);
    expect(filesAt).toBeGreaterThan(titleAt);
    expect(html).toContain('aria-label="文件树"');
    // 没有打开文件夹时终端没有已授权的 cwd，不渲染底部入口。
    expect(html).not.toContain('>终端<');
  });

  it('打开文件夹后在侧栏底部渲染终端快捷入口', () => {
    const html = renderToStaticMarkup(
      <ExplorerPane
        root={{ uri: '/project', grantId: 'grant-1' }}
        onOpenFile={noop}
        onOpenTerminal={noop}
        onEntryMoved={noop}
        onEntryRemoved={noop}
        canRemoveEntry={() => undefined}
        onSaveAs={noop}
        onNotice={noop}
      />
    );

    expect(html).toContain('<footer');
    expect(html).toContain('>终端<');
  });
});
