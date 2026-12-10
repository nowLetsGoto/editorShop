import { describe, expect, it } from 'vitest';
import {
  commandEntries,
  commandForCombo,
  comboOf,
  filterCommands,
  formatKeybinding,
  menuActions,
  viewTitleActions,
  normalizeCombo
} from '../preFix/extensions/commands';
import type { DeclarativeBundle, ExtensionRuntimeState } from '../shared/protocol';

const bundle = (overrides: Partial<DeclarativeBundle> = {}): DeclarativeBundle => ({
  id: 'demo.ext',
  themes: [],
  snippets: [],
  languages: [],
  executable: true,
  mainEntry: 'dist/extension.js',
  activationEvents: ['onStartupFinished'],
  commands: [{ command: 'demo.hello', title: 'Say hello' }],
  keybindings: [{ command: 'demo.hello', key: 'ctrl+shift+h', mac: 'cmd+shift+h' }],
  menus: [],
  viewContainers: [],
  views: [],
  configuration: [],
  dependencies: [],
  extensionPack: [],
  ...overrides
});

const active: ExtensionRuntimeState = { id: 'demo.ext', status: 'active', commands: ['demo.hello'] };

describe('命令面板条目', () => {
  it('按标题排序，并带上平台对应的组合键', () => {
    const bundles = {
      'demo.ext': bundle({
        commands: [{ command: 'demo.b', title: 'B' }, { command: 'demo.a', title: 'A' }],
        keybindings: [{ command: 'demo.a', key: 'ctrl+shift+h', mac: 'cmd+shift+h' }]
      })
    };

    const entries = commandEntries(bundles, {}, 'mac');

    expect(entries.map((entry) => entry.title)).toEqual(['A', 'B']);
    expect(entries[0].keybinding).toBe('cmd+shift+h');
    expect(commandEntries(bundles, {}, 'other')[0].keybinding).toBe('ctrl+shift+h');
  });

  it('未激活的扩展仍列出来，但标记为不可直接执行', () => {
    const entries = commandEntries({ 'demo.ext': bundle() }, {}, 'mac');

    expect(entries[0].active).toBe(false);
    expect(commandEntries({ 'demo.ext': bundle() }, { 'demo.ext': active }, 'mac')[0].active).toBe(true);
  });

  it('commandPalette 的 when 决定命令是否出现在面板里', () => {
    const hidden = bundle({ menus: [{ menu: 'commandPalette', command: 'demo.hello', when: 'false' }] });
    expect(commandEntries({ 'demo.ext': hidden }, {}, 'mac')).toEqual([]);

    const conditional = bundle({
      menus: [{ menu: 'commandPalette', command: 'demo.hello', when: 'editorLangId == typescript' }]
    });
    expect(commandEntries({ 'demo.ext': conditional }, {}, 'mac', { editorLangId: 'typescript' })).toHaveLength(1);
    expect(commandEntries({ 'demo.ext': conditional }, {}, 'mac', { editorLangId: 'markdown' })).toHaveLength(0);
  });

  it('editor/context 按语言过滤', () => {
    const bundles = {
      'demo.ext': bundle({
        commands: [{ command: 'demo.blame', title: '查看 blame' }],
        menus: [{ menu: 'editor/context', command: 'demo.blame', when: 'editorLangId == typescript' }]
      })
    };

    expect(menuActions(bundles, 'editor/context', { editorLangId: 'typescript' }))
      .toEqual([{ command: 'demo.blame', title: '查看 blame' }]);
    expect(menuActions(bundles, 'editor/context', { editorLangId: 'markdown' })).toEqual([]);
  });

  it('explorer/context 可用文件夹与扩展名上下文', () => {
    const bundles = {
      'demo.ext': bundle({
        commands: [{ command: 'demo.newFile', title: '新建文件' }],
        menus: [{ menu: 'explorer/context', command: 'demo.newFile', when: 'explorerResourceIsFolder' }]
      })
    };

    expect(menuActions(bundles, 'explorer/context', { explorerResourceIsFolder: true })).toHaveLength(1);
    expect(menuActions(bundles, 'explorer/context', { explorerResourceIsFolder: false })).toEqual([]);
  });

  it('菜单求值自带平台上下文：isMac 能直接用在 when 里', () => {
    const bundles = {
      'demo.ext': bundle({
        commands: [{ command: 'demo.mac', title: '仅 macOS' }],
        menus: [{ menu: 'commandPalette', command: 'demo.mac', when: 'isMac' }]
      })
    };

    // 测试环境没有 navigator，默认不是 macOS
    expect(commandEntries(bundles, {}, 'other')).toEqual([]);

    const original = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      configurable: true
    });
    try {
      expect(commandEntries(bundles, {}, 'mac')).toHaveLength(1);
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: original, configurable: true });
    }
  });

  it('view/title 的 when 用视图 id 求值', () => {
    const bundles = {
      'demo.ext': bundle({
        commands: [{ command: 'demo.refresh', title: '刷新' }],
        menus: [{ menu: 'view/title', command: 'demo.refresh', when: 'view == demo.panel.tree' }]
      })
    };

    expect(viewTitleActions(bundles, 'demo.panel.tree')).toEqual([{ command: 'demo.refresh', title: '刷新' }]);
    expect(viewTitleActions(bundles, 'other.view')).toEqual([]);
  });

  it('按标题或命令 id 过滤', () => {
    const entries = commandEntries({ 'demo.ext': bundle() }, {}, 'mac');

    expect(filterCommands(entries, 'hello')).toHaveLength(1);
    expect(filterCommands(entries, 'demo.')).toHaveLength(1);
    expect(filterCommands(entries, 'nope')).toHaveLength(0);
  });
});

describe('快捷键匹配', () => {
  it('把事件归一化成组合键字符串', () => {
    expect(comboOf({ key: 'P', metaKey: true, ctrlKey: false, altKey: false, shiftKey: true })).toBe('meta+shift+p');
    expect(comboOf({ key: 'k', metaKey: false, ctrlKey: true, altKey: true, shiftKey: false })).toBe('ctrl+alt+k');
  });

  it('cmd / command 与 meta 等价', () => {
    expect(normalizeCombo('Cmd+Shift+P')).toBe('meta+shift+p');
    expect(normalizeCombo('command+p')).toBe('meta+p');
  });

  it('按平台选对组合键对应的命令', () => {
    const bundles = { 'demo.ext': bundle() };

    expect(commandForCombo(bundles, 'meta+shift+h', 'mac')).toBe('demo.hello');
    expect(commandForCombo(bundles, 'ctrl+shift+h', 'other')).toBe('demo.hello');
    // macOS 上没有配置 mac 键时才回退到 key；这里配了，所以 ctrl 不该命中。
    expect(commandForCombo(bundles, 'ctrl+shift+h', 'mac')).toBeUndefined();
  });

  it('组合键提示按 macOS 习惯排序，cmd 与 meta 等价', () => {
    expect(formatKeybinding('cmd+shift+h')).toBe('⇧⌘H');
    expect(formatKeybinding('meta+shift+p')).toBe('⇧⌘P');
    expect(formatKeybinding('ctrl+alt+k')).toBe('⌃⌥K');
  });
});
