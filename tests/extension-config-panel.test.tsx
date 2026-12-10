import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DeclarativeBundle, ExtensionSettingsSection, InstalledExtensionDto } from '../shared/protocol';
import { ExtensionConfigPanel } from '../preFix/workbench/ExtensionConfigPanel';
import { monogramTone } from '../preFix/workbench/ExtensionMonogram';

const extension: InstalledExtensionDto = {
  id: 'zhuangtongfa.material-theme',
  displayName: 'One Dark Pro',
  publisher: 'zhuangtongfa',
  version: '3.20.7',
  description: 'Atom one dark theme',
  installedAt: 1,
  bytes: 1,
  sha256: 'x'
};

const section: ExtensionSettingsSection = {
  id: extension.id,
  displayName: extension.displayName,
  properties: [
    { key: 'oneDarkPro.vivid', type: 'boolean', default: false, description: '使用鲜艳的语法颜色' },
    { key: 'oneDarkPro.editorTheme', type: 'string', default: 'One Dark Pro', enum: ['One Dark Pro', 'One Dark Pro Mix'] }
  ],
  values: {}
};

const executableBundle: DeclarativeBundle = {
  id: extension.id,
  themes: [],
  snippets: [],
  languages: [],
  executable: true,
  activationEvents: ['onStartupFinished'],
  commands: [],
  keybindings: [],
  menus: [],
  viewContainers: [],
  views: [],
  configuration: [],
  dependencies: [],
  extensionPack: []
};

const render = (props: Partial<Parameters<typeof ExtensionConfigPanel>[0]> = {}): string => renderToStaticMarkup(
  <ExtensionConfigPanel
    extension={extension}
    section={section}
    loading={false}
    onUpdate={() => undefined}
    {...props}
  />
);

describe('插件配置抽屉', () => {
  it('展示插件名与元信息，并按声明渲染配置控件', () => {
    const html = render();

    expect(html).toContain('One Dark Pro');
    expect(html).toContain('zhuangtongfa · v3.20.7');
    expect(html).toContain('type="checkbox"'); // vivid 布尔项
    expect(html).toContain('<select'); // editorTheme 枚举项
  });

  it('没有声明配置项时给出空态，不渲染表单控件', () => {
    const html = render({ section: undefined });

    expect(html).toContain('没有声明可配置项');
    expect(html).not.toContain('<input');
    expect(html).not.toContain('<select');
  });

  it('扩展已卸载时给出明确提示', () => {
    expect(render({ extension: undefined })).toContain('已卸载');
  });

  it('可执行扩展未激活时给激活入口，失败原因直接可见', () => {
    const html = render({
      bundle: executableBundle,
      runtime: { id: extension.id, status: 'failed', commands: [], error: '扩展宿主已退出' },
      onActivate: () => undefined
    });

    expect(html).toContain('激活插件');
    expect(html).toContain('激活失败：扩展宿主已退出');
  });

  it('已激活时展示命令数量且不再出现激活入口', () => {
    const html = render({
      bundle: executableBundle,
      runtime: { id: extension.id, status: 'active', commands: ['a', 'b'] },
      onActivate: () => undefined
    });

    expect(html).not.toContain('激活插件');
    expect(html).toContain('注册了 2 个命令');
  });
});

describe('活动栏首字母块配色', () => {
  it('同一 id 颜色稳定，且只在三档内取值', () => {
    expect(monogramTone('zhuangtongfa.material-theme')).toBe(monogramTone('zhuangtongfa.material-theme'));
    for (const id of ['a.b', 'x.y', 'ms-python.python', '']) {
      expect([0, 1, 2]).toContain(monogramTone(id));
    }
  });
});
