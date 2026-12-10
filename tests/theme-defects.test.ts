import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeclarativeBundle, DeclarativeTheme } from '../shared/protocol';

const state = vi.hoisted(() => ({ dir: '' }));
const monacoMock = vi.hoisted(() => ({
  editor: { defineTheme: vi.fn(), setTheme: vi.fn() },
  languages: {
    register: vi.fn(),
    setLanguageConfiguration: vi.fn(),
    registerCompletionItemProvider: vi.fn(),
    CompletionItemKind: { Snippet: 1 },
    CompletionItemInsertTextRule: { InsertAsSnippet: 1 }
  },
  Range: class {}
}));

vi.mock('electron', () => ({ app: { getPath: () => state.dir } }));
vi.mock('monaco-editor/esm/vs/editor/editor.api.js', () => monacoMock);
vi.mock('monaco-editor/esm/vs/editor/contrib/suggest/browser/suggestController.js', () => ({}));

const { themeId } = await import('../loadFix/extensions/manifest');
const store = await import('../loadFix/extensions/extension-store');
const { applyBundles, pickPrimaryTheme, refreshThemes, toRules } = await import('../preFix/extensions/declarative-host');
const { diffEditorOptions, mountDiffEditor } = await import('../preFix/workbench/DiffPane');

// 与 monaco-editor 的 standaloneThemeService 一致的校验：/^[a-z0-9\-]+$/i。
const MONACO_THEME_NAME = /^[a-z0-9-]+$/i;

const emptyBundle: DeclarativeBundle = {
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
  extensionPack: []
};

const theme = (id: string, label: string): DeclarativeTheme => ({
  id,
  label,
  uiTheme: 'vs-dark',
  json: '{}'
});

const oneDarkProLabels = [
  'One Dark Pro',
  'One Dark Pro Flat',
  'One Dark Pro Darker',
  'One Dark Pro Mix',
  'One Dark Pro Night Flat'
];

describe('D1 主题 id 合法化', () => {
  it('含点号等非法字符的扩展 id 也能生成 defineTheme 接受的名字', () => {
    for (const id of ['zhuangtongfa.material-theme', 'acme.my_theme', 'A.B C', '...', '']) {
      for (const index of [0, 1, 4]) expect(themeId(id, index)).toMatch(MONACO_THEME_NAME);
    }
  });

  it('同一扩展多个主题保持唯一，已合法 id 重算结果不变', () => {
    const ids = oneDarkProLabels.map((_, index) => themeId('zhuangtongfa.material-theme', index));
    expect(ids).toEqual([
      'zhuangtongfa-material-theme-theme-0',
      'zhuangtongfa-material-theme-theme-1',
      'zhuangtongfa-material-theme-theme-2',
      'zhuangtongfa-material-theme-theme-3',
      'zhuangtongfa-material-theme-theme-4'
    ]);
    expect(new Set(ids).size).toBe(5);
    expect(themeId('simple-theme', 2)).toBe('simple-theme-theme-2');
  });
});

describe('D3 逗号 scope 拆分', () => {
  it('逗号分隔字符串与数组 scope 都展开成多条 rule，fontStyle 原样透传', () => {
    const rules = toRules([
      { scope: 'comment, punctuation.definition.comment', settings: { foreground: '#7f848e', fontStyle: 'italic' } },
      { scope: ['keyword', 'storage.type'], settings: { foreground: '#c678dd' } },
      { scope: '  ,  string , ', settings: { foreground: '#98c379' } }
    ]);

    expect(rules).toEqual([
      { token: 'comment', foreground: '7f848e', fontStyle: 'italic' },
      { token: 'punctuation.definition.comment', foreground: '7f848e', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c678dd', fontStyle: undefined },
      { token: 'storage.type', foreground: 'c678dd', fontStyle: undefined },
      { token: 'string', foreground: '98c379', fontStyle: undefined }
    ]);
  });

  it('无 scope 仍生成一条空 token 的兜底 rule，非法颜色整条跳过', () => {
    expect(toRules([{ settings: { foreground: '#abb2bf' } }])).toEqual([
      { token: '', foreground: 'abb2bf', fontStyle: undefined }
    ]);
    expect(toRules([{ scope: 'comment', settings: { foreground: 'not-a-color' } }])).toEqual([]);
    expect(toRules(undefined)).toEqual([]);
  });
});

describe('D2 不再写死主题', () => {
  // Monaco 主题是全局的：任何 create({ theme: 'vs-dark' }) 都会调用全局 setTheme，
  // 把扩展主题覆盖掉。这里守住「创建编辑器时不传 theme」这条约定，防止回归。
  it('主编辑器与差异侧栏的 create 选项都不含写死的 vs-dark', async () => {
    for (const file of ['preFix/editor/monaco-adapter.ts', 'preFix/workbench/DiffSidePane.tsx']) {
      const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
      expect(source, file).not.toMatch(/theme:\s*'vs-dark'/);
      expect(source, file).toMatch(/monaco\.editor\.create\(/);
    }
  });
});

describe('DiffPane 不切全局主题', () => {
  it('打开/关闭 diff 编辑器前后全局主题不变，+/- 行仍有整行标色', () => {
    // 复刻 Monaco standaloneCodeEditor 的语义：只有 create 显式传 theme 字符串才切全局主题。
    let currentTheme = 'zhuangtongfa-material-theme-theme-0';
    const setTheme = vi.fn((name: string) => { currentTheme = name; });
    const diffLines = [
      'diff --git a/x.ts b/x.ts',
      '--- a/x.ts',
      '+++ b/x.ts',
      '@@ -1,2 +1,2 @@',
      '-const old = 1;',
      '+const next = 2;',
      ' const same = 3;'
    ];
    const decorations: Array<{ options: { className?: string; isWholeLine?: boolean } }> = [];
    const model = { getLinesContent: () => diffLines, dispose: vi.fn() };
    const editor = {
      createDecorationsCollection: vi.fn((items: typeof decorations) => {
        decorations.push(...items);
        return { clear() {}, set() {} };
      }),
      revealLineInCenter: vi.fn(),
      dispose: vi.fn()
    };
    const create = vi.fn((_host: unknown, options: { theme?: string }) => {
      if (typeof options.theme === 'string') setTheme(options.theme);
      return editor;
    });
    const fakeMonaco = {
      editor: { defineTheme: vi.fn(), setTheme, createModel: vi.fn(() => model), create },
      languages: { register: vi.fn(), setMonarchTokensProvider: vi.fn() },
      Range: class {
        constructor(
          public startLineNumber: number,
          public startColumn: number,
          public endLineNumber: number,
          public endColumn: number
        ) {}
      }
    };
    type MonacoApi = Parameters<typeof mountDiffEditor>[0];

    expect(diffEditorOptions(13)).not.toHaveProperty('theme');
    const mounted = mountDiffEditor(
      fakeMonaco as unknown as MonacoApi,
      {} as HTMLElement,
      diffLines.join('\n'),
      13,
      true
    );

    // 打开 diff：create 不带 theme、语言注册不再 defineTheme、全局主题没有被切走。
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][1]).not.toHaveProperty('theme');
    expect(fakeMonaco.editor.defineTheme).not.toHaveBeenCalled();
    expect(fakeMonaco.languages.register).toHaveBeenCalledWith({ id: 'diff' });
    expect(setTheme).not.toHaveBeenCalled();
    expect(currentTheme).toBe('zhuangtongfa-material-theme-theme-0');
    // 差异标色改由整行底色承担：只染真正的 +/- 行，跳过 ---/+++ 文件头。
    expect(decorations.map((item) => item.options.className)).toEqual([
      'diff-line-removed',
      'diff-line-added'
    ]);
    expect(decorations.every((item) => item.options.isWholeLine)).toBe(true);
    expect(editor.revealLineInCenter).toHaveBeenCalledWith(4);

    // 关闭 diff（dispose）后全局主题仍然不变。
    mounted.editor.dispose();
    mounted.model.dispose();
    expect(currentTheme).toBe('zhuangtongfa-material-theme-theme-0');

    // 反证：旧的 create({ theme: 'diff-dark' }) 写法确实会把全局主题切走。
    create({}, { theme: 'diff-dark' });
    expect(currentTheme).toBe('diff-dark');
  });
});

describe('D5 主主题选择', () => {
  beforeEach(() => {
    monacoMock.editor.defineTheme.mockReset();
    monacoMock.editor.setTheme.mockReset();
  });

  it('五个变体中选主 One Dark Pro，而不是最后一个 Night Flat', () => {
    const themes = oneDarkProLabels.map((label, index) => theme(`odp-theme-${index}`, label));
    expect(pickPrimaryTheme(themes)?.label).toBe('One Dark Pro');
  });

  it('没有主主题时退回第一个，空列表不报错', () => {
    expect(pickPrimaryTheme([theme('a', 'Monokai'), theme('b', 'Solarized')])?.label).toBe('Monokai');
    expect(pickPrimaryTheme([])).toBeUndefined();
  });

  it('applyBundles 注册全部主题，但只 setTheme 一次（主主题）', () => {
    const themes = oneDarkProLabels.map((label, index) => theme(`apply-theme-${index}`, label));
    applyBundles([{ ...emptyBundle, id: 'zhuangtongfa.material-theme', themes }]);

    expect(monacoMock.editor.defineTheme).toHaveBeenCalledTimes(5);
    expect(monacoMock.editor.setTheme).toHaveBeenCalledTimes(1);
    expect(monacoMock.editor.setTheme).toHaveBeenCalledWith('apply-theme-0');
  });

  it('defineTheme 失败写 console.error，其余主题照常注册并被选中', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    monacoMock.editor.defineTheme.mockImplementation((id: string) => {
      if (id === 'broken-theme-0') throw new Error('Illegal theme name!');
    });
    applyBundles([{
      ...emptyBundle,
      id: 'broken.ext',
      themes: [theme('broken-theme-0', 'Broken'), theme('broken-theme-1', 'Good')]
    }]);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(monacoMock.editor.defineTheme).toHaveBeenCalledTimes(2);
    expect(monacoMock.editor.setTheme).toHaveBeenCalledWith('broken-theme-1');
    spy.mockRestore();
  });
});

describe('D6 动态主题刷新', () => {
  beforeEach(() => {
    monacoMock.editor.defineTheme.mockReset();
    monacoMock.editor.setTheme.mockReset();
  });

  it('扩展改写主题文件后重新 defineTheme 并立即应用主主题', () => {
    const themes = oneDarkProLabels.map((label, index) => theme(`refresh-theme-${index}`, label));
    applyBundles([{ ...emptyBundle, id: 'zhuangtongfa.material-theme', themes }]);
    expect(monacoMock.editor.defineTheme).toHaveBeenCalledTimes(5);

    // 模拟 vivid 开关把首个主题的 JSON 改写后重新推来。
    const updated = themes.map((item, index) => (
      index === 0 ? { ...item, json: '{"colors":{"editor.background":"#282c34"}}' } : item
    ));
    refreshThemes(updated);

    // 五个主题全部重新注册（同名覆盖），并重新应用主主题。
    expect(monacoMock.editor.defineTheme).toHaveBeenCalledTimes(10);
    expect(monacoMock.editor.setTheme).toHaveBeenLastCalledWith('refresh-theme-0');
    expect(monacoMock.editor.defineTheme).toHaveBeenCalledWith(
      'refresh-theme-0',
      expect.objectContaining({ colors: { 'editor.background': '#282c34' } })
    );
  });
});

describe('D1b 旧 bundle 的主题 id 规范化', () => {
  const record = {
    id: 'zhuangtongfa.material-theme',
    displayName: 'One Dark Pro',
    publisher: 'zhuangtongfa',
    version: '3.20.6',
    description: 'One Dark Pro',
    installedAt: 1,
    bytes: 1,
    sha256: 'x'
  };

  beforeEach(async () => {
    state.dir = await mkdtemp(path.join(tmpdir(), 'theme-defects-'));
  });

  afterEach(async () => {
    await rm(state.dir, { recursive: true, force: true });
  });

  it('旧的点号 id 在 listBundles 时被重算，且多次读取一致（appliedThemes 去重不变）', async () => {
    const oldBundle: DeclarativeBundle = {
      ...emptyBundle,
      id: record.id,
      themes: oneDarkProLabels.map((label, index) => ({
        id: `${record.id}.theme.${index}`,
        label,
        uiTheme: 'vs-dark' as const,
        json: '{}'
      }))
    };
    await store.saveInstalled(record, oldBundle);

    const first = await store.listBundles();
    const ids = first[0].themes.map((item) => item.id);
    expect(ids).toEqual(oneDarkProLabels.map((_, index) => themeId(record.id, index)));
    expect(ids.every((id) => MONACO_THEME_NAME.test(id))).toBe(true);
    expect(first[0].themes.map((item) => item.label)).toEqual(oneDarkProLabels);

    const second = await store.listBundles();
    expect(second[0].themes.map((item) => item.id)).toEqual(ids);
  });
});
