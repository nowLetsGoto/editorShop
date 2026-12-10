import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// 组件链路上 ExtensionIcon 在模块顶层取 editorAPI；测试环境没有 window，用空实现替掉。
vi.mock('../preFix/api/editor-api', () => ({
  editorAPI: {
    readExtensionIcon: async () => ({ dataUrl: '' })
  }
}));

import type { DeclarativeBundle, ExtensionRuntimeState } from '../shared/protocol';
import type { ExtensionSummary } from '../preFix/extensions/market-catalog';
import { ExtensionDetails } from '../preFix/workbench/ExtensionDetails';

const extension: ExtensionSummary = {
  id: 'eamodio.gitlens',
  displayName: 'GitLens',
  publisher: 'GitKraken',
  version: '15.0.0',
  description: '代码作者、提交历史与 blame 辅助功能。',
  downloads: 18_000_000,
  rating: 4.8,
  iconTone: 'blue',
  capabilities: []
};

const bundle: DeclarativeBundle = {
  id: 'demo.demo',
  themes: [],
  snippets: [],
  languages: [],
  executable: true,
  mainEntry: 'dist/extension.js',
  activationEvents: ['onStartupFinished'],
  commands: [{ command: 'demo.hello', title: '打招呼' }],
  keybindings: [],
  menus: [],
  viewContainers: [],
  views: [],
  configuration: [],
  dependencies: [],
  extensionPack: []
};

const runtime: ExtensionRuntimeState = { id: 'demo.demo', status: 'active', commands: ['demo.hello'] };

const render = (overrides: {
  installed?: boolean;
  pending?: boolean;
  bundle?: DeclarativeBundle;
  runtime?: ExtensionRuntimeState;
} = {}): string => renderToStaticMarkup(
  <ExtensionDetails
    extension={extension}
    installed={overrides.installed ?? false}
    pending={overrides.pending ?? false}
    bundle={overrides.bundle}
    runtime={overrides.runtime}
    onInstall={() => undefined}
    onUninstall={() => undefined}
    onRunCommand={() => undefined}
  />
);

const countButtons = (html: string): number => (html.match(/<button/g) ?? []).length;

describe('ExtensionDetails 作为页签内容', () => {
  it('不再自带关闭入口（关闭只由页签的 × 提供）', () => {
    const html = render();

    expect(html).not.toContain('收起详情');
    expect(html).not.toContain('aria-label="收起详情"');
    expect(html).not.toContain('title="收起详情"');
  });

  it('主体结构完整：插件名、安装按钮、说明段标题', () => {
    const html = render();

    expect(html).toContain('aria-label="GitLens 详情"');
    expect(html).toContain('<h2');
    expect(html).toContain('GitLens');
    expect(html).toContain('>安装<');
    expect(html).toContain('>说明<');
    expect(html).toContain('功能与兼容性');
    expect(html).toContain('代码作者、提交历史与 blame 辅助功能。');
  });

  it('没有命令贡献时只有一个按钮（安装），不存在第二个关闭按钮', () => {
    expect(countButtons(render())).toBe(1);
  });

  it('已安装时主按钮变成「取消安装」', () => {
    const html = render({ installed: true });

    expect(html).toContain('>取消安装<');
    expect(html).not.toContain('>安装<');
  });

  it('传 bundle.commands 时渲染出「运行」按钮，且激活后可点', () => {
    const html = render({ bundle, runtime });

    expect(html).toContain('命令');
    expect(html).toContain('打招呼');
    expect(html).toContain('demo.hello');
    expect(html).toContain('>运行<');
    // 安装 + 运行两个按钮：去掉关闭按钮没有伤到命令区。
    expect(countButtons(html)).toBe(2);
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>运行</);
    expect(html).not.toContain('命令要等扩展激活后才能运行。');
  });

  it('扩展未激活时「运行」按钮禁用并给出提示', () => {
    const html = render({ bundle, runtime: { id: 'demo.demo', status: 'inactive', commands: [] } });

    expect(html).toMatch(/<button[^>]*disabled[^>]*>运行</);
    expect(html).toContain('命令要等扩展激活后才能运行。');
  });
});
