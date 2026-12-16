import { describe, expect, it } from 'vitest';
import { resolveIconUrl } from '../preFix/workbench/icon-resolver';
import type { IconTheme } from '../shared/icon-theme';

/** 最小可用主题：只声明解析真正会查的字段，避免测试被无关数据淹没。 */
const makeTheme = (overrides: Partial<IconTheme> = {}): IconTheme => ({
  id: 'test',
  name: '测试主题',
  source: 'builtin',
  definitions: {
    ts: { url: 'icon://asset/test/ts.svg' },
    json: { url: 'icon://asset/test/json.svg' },
    npm: { url: 'icon://asset/test/npm.svg' },
    git: { url: 'icon://asset/test/git.svg' },
    folder: { url: 'icon://asset/test/folder.svg' },
    folderOpen: { url: 'icon://asset/test/folder-open.svg' },
    src: { url: 'icon://asset/test/src.svg' },
    typescript: { url: 'icon://asset/test/typescript.svg' }
  },
  fileNames: { 'package.json': 'npm', '.gitignore': 'git' },
  fileExtensions: { ts: 'ts', json: 'json' },
  languageIds: { typescript: 'typescript' },
  folderNames: { src: 'src' },
  folderNamesExpanded: {},
  defaults: { file: 'json', folder: 'folder', folderExpanded: 'folderOpen' },
  ...overrides
});

describe('文件图标解析', () => {
  it('精确文件名压过扩展名', () => {
    // package.json 必须画成 npm 图标；否则项目根目录里最显眼的两个文件会被画成通用 JSON。
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: '/a/package.json', kind: 'file' }))
      .toBe('icon://asset/test/npm.svg');
  });

  it('扩展名其次', () => {
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: '/a/main.ts', kind: 'file' }))
      .toBe('icon://asset/test/ts.svg');
  });

  it('扩展名大小写不敏感，多段扩展名取最后一段', () => {
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: '/a/Main.TS', kind: 'file' })).toBe('icon://asset/test/ts.svg');
    expect(resolveIconUrl(theme, { path: '/a/x.spec.ts', kind: 'file' })).toBe('icon://asset/test/ts.svg');
  });

  it('扩展名未命中时用语言 id 兜底', () => {
    const theme = makeTheme();
    // .mts 不在扩展名表里，但语言识别为 typescript。
    expect(resolveIconUrl(theme, { path: '/a/x.mts', kind: 'file' }, 'typescript'))
      .toBe('icon://asset/test/typescript.svg');
  });

  it('三级都未命中时回落到默认文件图标', () => {
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: '/a/unknown.zzz', kind: 'file' }))
      .toBe('icon://asset/test/json.svg');
  });

  it('点文件走精确名而不是当作扩展名', () => {
    // .gitignore 的「扩展名」是 gitignore，但语义上是点文件，只能靠 fileNames 命中。
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: '/a/.gitignore', kind: 'file' }))
      .toBe('icon://asset/test/git.svg');
  });

  it('接受仓库相对路径与 Windows 分隔符', () => {
    // Git 面板给的是仓库相对路径，Path 可能来自不同来源。
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: 'src/main.ts', kind: 'file' })).toBe('icon://asset/test/ts.svg');
    expect(resolveIconUrl(theme, { path: 'src\\main.ts', kind: 'file' })).toBe('icon://asset/test/ts.svg');
  });
});

describe('目录图标解析', () => {
  it('收起态用 folderNames', () => {
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: '/a/src', kind: 'folder', expanded: false }))
      .toBe('icon://asset/test/src.svg');
  });

  it('展开态没有专属定义时回落收起态', () => {
    // folderNamesExpanded 为空，展开的 src 仍用同一张图——不能因为没定义就变空白。
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: '/a/src', kind: 'folder', expanded: true }))
      .toBe('icon://asset/test/src.svg');
  });

  it('展开态有专属定义时优先用它', () => {
    const theme = makeTheme({
      folderNames: { src: 'src' },
      folderNamesExpanded: { src: 'folderOpen' }
    });
    expect(resolveIconUrl(theme, { path: '/a/src', kind: 'folder', expanded: true }))
      .toBe('icon://asset/test/folder-open.svg');
  });

  it('未命名目录回落到默认目录图标，并区分展开态', () => {
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: '/a/whatever', kind: 'folder', expanded: false }))
      .toBe('icon://asset/test/folder.svg');
    expect(resolveIconUrl(theme, { path: '/a/whatever', kind: 'folder', expanded: true }))
      .toBe('icon://asset/test/folder-open.svg');
  });

  it('目录不走扩展名逻辑', () => {
    // 名字带点的目录（v1.2）不该被当成扩展名为 2 的文件。
    const theme = makeTheme();
    expect(resolveIconUrl(theme, { path: '/a/v1.2', kind: 'folder', expanded: false }))
      .toBe('icon://asset/test/folder.svg');
  });
});

describe('回退与缺数据', () => {
  it('没有主题时返回 undefined，由组件走内置矢量', () => {
    expect(resolveIconUrl(undefined, { path: '/a/x.ts', kind: 'file' })).toBeUndefined();
  });

  it('默认图标指向不存在的定义时返回 undefined', () => {
    // 归一器会剔除坏条目，但解析器不能假设它一定做到——这层再兜一次。
    const theme = makeTheme({ defaults: { file: 'missing' } });
    expect(resolveIconUrl(theme, { path: '/a/x.zzz', kind: 'file' })).toBeUndefined();
  });

  it('清单完全为空时不抛错', () => {
    const empty: IconTheme = {
      id: 'empty', name: '空', source: 'user',
      definitions: {}, fileNames: {}, fileExtensions: {}, languageIds: {},
      folderNames: {}, folderNamesExpanded: {}, defaults: {}
    };
    expect(resolveIconUrl(empty, { path: '/a/x.ts', kind: 'file' })).toBeUndefined();
    expect(resolveIconUrl(empty, { path: '/a/dir', kind: 'folder' })).toBeUndefined();
  });
});
