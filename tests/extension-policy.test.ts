import { describe, expect, it } from 'vitest';
import { extensionContainers, extensionStatus, startupExtensions, wantsStartup } from '../preFix/extensions/extension-policy';
import type { DeclarativeBundle, ExtensionRuntimeState } from '../shared/protocol';

const bundle = (overrides: Partial<DeclarativeBundle> = {}): DeclarativeBundle => ({
  id: 'demo.ext',
  themes: [],
  snippets: [],
  languages: [],
  executable: false,
  activationEvents: [],
  commands: [],
  keybindings: [],
  menus: [],
  viewContainers: [],
  views: [],
  configuration: [],
  dependencies: [],
  extensionPack: [],
  ...overrides
});

const runtime = (status: ExtensionRuntimeState['status']): ExtensionRuntimeState => ({
  id: 'demo.ext',
  status,
  commands: status === 'active' ? ['demo.hello'] : []
});

describe('扩展状态', () => {
  it('宿主激活成功才算真正生效', () => {
    expect(extensionStatus(bundle({ executable: true }), runtime('active'))).toBe('active');
  });

  it('激活失败不能被伪装成已生效', () => {
    expect(extensionStatus(bundle({ executable: true }), runtime('failed'))).toBe('failed');
  });

  it('只有声明式资源时按已生效处理', () => {
    expect(extensionStatus(bundle({ languages: [{ id: 'demo', extensions: ['.demo'] }] }))).toBe('active');
  });

  it('可执行但还没激活的扩展标成需要宿主', () => {
    expect(extensionStatus(bundle({ executable: true }))).toBe('host-required');
  });

  it('既没有声明式资源也不能执行的扩展只是已安装', () => {
    expect(extensionStatus(bundle())).toBe('installed');
  });
});

describe('启动时激活策略', () => {
  it('未声明激活事件时按开机激活处理', () => {
    expect(wantsStartup([])).toBe(true);
  });

  it('只有明确声明开机激活的才自动跑', () => {
    expect(wantsStartup(['onStartupFinished'])).toBe(true);
    expect(wantsStartup(['*'])).toBe(true);
    expect(wantsStartup(['onCommand:demo.hello'])).toBe(false);
    expect(wantsStartup(['onLanguage:typescript'])).toBe(false);
  });

  it('没有 main 入口的扩展永远不会被激活', () => {
    const bundles = [
      bundle({ id: 'demo.theme', activationEvents: ['*'] }),
      bundle({ id: 'demo.code', mainEntry: 'dist/extension.js' })
    ];

    expect(startupExtensions(bundles).map((item) => item.id)).toEqual(['demo.code']);
  });
});

describe('活动栏容器', () => {
  it('按容器 id 合并多个扩展的视图', () => {
    const bundles = {
      'demo.one': bundle({
        id: 'demo.one',
        viewContainers: [{ id: 'demo.panel', title: 'Demo' }],
        views: [{ id: 'demo.one.tree', containerId: 'demo.panel', name: '仓库' }]
      }),
      'demo.two': bundle({
        id: 'demo.two',
        views: [{ id: 'demo.two.tree', containerId: 'demo.panel', name: '提交' }]
      })
    };

    const containers = extensionContainers(bundles);

    expect(containers).toHaveLength(1);
    expect(containers[0].container.title).toBe('Demo');
    expect(containers[0].views.map((view) => view.name)).toEqual(['仓库', '提交']);
  });

  it('没有声明容器的视图不会凭空出现', () => {
    const bundles = {
      'demo.one': bundle({
        views: [{ id: 'demo.orphan', containerId: 'demo.missing', name: '孤儿' }]
      })
    };

    expect(extensionContainers(bundles)).toEqual([]);
  });
});
