import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IconThemeLoader, normalizeManifest } from '../loadFix/icons/theme-loader';

const location = { id: 'builtin', directory: '/themes/builtin' };

describe('normalizeManifest', () => {
  it('把 iconPath 改写成 icon:// URL', () => {
    const theme = normalizeManifest({
      name: '内置',
      iconDefinitions: { ts: { iconPath: './icons/ts.svg' } },
      fileExtensions: { ts: 'ts' }
    }, location);

    expect(theme?.name).toBe('内置');
    expect(theme?.definitions.ts.url).toBe('icon://asset/builtin/icons/ts.svg');
    expect(theme?.fileExtensions.ts).toBe('ts');
  });

  it('缺字段时补成空对象，下游不必判空', () => {
    const theme = normalizeManifest({}, location);

    expect(theme).not.toBeNull();
    expect(theme?.fileNames).toEqual({});
    expect(theme?.folderNames).toEqual({});
    expect(theme?.definitions).toEqual({});
    // 名称缺失时用目录 id 兜底，保证设置页不会出现空白项。
    expect(theme?.name).toBe('builtin');
  });

  it('丢弃指向不存在定义的映射条目', () => {
    const theme = normalizeManifest({
      iconDefinitions: { ts: { iconPath: 'ts.svg' } },
      // npm 没有对应定义，属脏数据。
      fileNames: { 'package.json': 'npm', 'a.ts': 'ts' }
    }, location);

    expect(theme?.fileNames).toEqual({ 'a.ts': 'ts' });
  });

  it('丢弃路径不安全的图标定义', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const theme = normalizeManifest({
      iconDefinitions: {
        ok: { iconPath: 'ok.svg' },
        escape: { iconPath: '../../../etc/passwd.svg' }
      }
    }, location);

    expect(Object.keys(theme?.definitions ?? {})).toEqual(['ok']);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('扩展名键统一去掉前导点并转小写', () => {
    const theme = normalizeManifest({
      iconDefinitions: { ts: { iconPath: 'ts.svg' } },
      fileExtensions: { '.TS': 'ts' }
    }, location);

    expect(theme?.fileExtensions).toEqual({ ts: 'ts' });
  });

  it('默认图标键必须指向存在的定义', () => {
    const theme = normalizeManifest({
      iconDefinitions: { file: { iconPath: 'file.svg' } },
      file: 'file',
      folder: 'missing'
    }, location);

    expect(theme?.defaults.file).toBe('file');
    expect(theme?.defaults.folder).toBeUndefined();
  });

  it('非对象输入返回 null', () => {
    expect(normalizeManifest(null, location)).toBeNull();
    expect(normalizeManifest([], location)).toBeNull();
    expect(normalizeManifest('x', location)).toBeNull();
  });
});

describe('IconThemeLoader', () => {
  let userRoot: string;
  let builtinRoot: string;
  let loader: IconThemeLoader;

  const writeTheme = async (root: string, id: string, manifest: unknown): Promise<void> => {
    const directory = path.join(root, id);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'icon-theme.json'), JSON.stringify(manifest), 'utf8');
  };

  beforeEach(async () => {
    const base = await mkdtemp(path.join(os.tmpdir(), 'icon-theme-'));
    userRoot = path.join(base, 'user');
    builtinRoot = path.join(base, 'builtin');
    await mkdir(userRoot, { recursive: true });
    await mkdir(builtinRoot, { recursive: true });
    loader = new IconThemeLoader({ user: userRoot, builtin: builtinRoot });
  });

  afterEach(async () => {
    await rm(path.dirname(userRoot), { recursive: true, force: true });
  });

  it('列出两个 root 下的主题并标注来源', async () => {
    await writeTheme(builtinRoot, 'builtin', { name: '内置' });
    await writeTheme(userRoot, 'mine', { name: '我的主题' });

    const themes = await loader.list();
    const byId = Object.fromEntries(themes.map((theme) => [theme.id, theme]));

    expect(byId.builtin).toMatchObject({ name: '内置', source: 'builtin' });
    expect(byId.mine).toMatchObject({ name: '我的主题', source: 'user' });
  });

  it('同名主题用户目录胜出', async () => {
    // 这是「可插拔」的关键语义：用户能靠同名目录覆盖内置主题，不需要改代码。
    await writeTheme(builtinRoot, 'builtin', { name: '内置原版' });
    await writeTheme(userRoot, 'builtin', { name: '我的覆盖版' });

    const theme = await loader.load('builtin');
    expect(theme?.name).toBe('我的覆盖版');
    expect(theme?.source).toBe('user');
  });

  it('坏 JSON 只跳过自己，不影响其他主题', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await writeTheme(builtinRoot, 'good', { name: '好的' });
    const brokenDirectory = path.join(builtinRoot, 'broken');
    await mkdir(brokenDirectory, { recursive: true });
    await writeFile(path.join(brokenDirectory, 'icon-theme.json'), '{ 坏掉的', 'utf8');

    const themes = await loader.list();

    expect(themes.map((theme) => theme.id)).toEqual(['good']);
    errorSpy.mockRestore();
  });

  it('忽略不含清单的目录与点目录', async () => {
    await mkdir(path.join(builtinRoot, 'not-a-theme'), { recursive: true });
    await mkdir(path.join(builtinRoot, '.git'), { recursive: true });
    await writeTheme(builtinRoot, 'real', { name: '真主题' });

    const themes = await loader.list();

    expect(themes.map((theme) => theme.id)).toEqual(['real']);
  });

  it('root 不存在时返回空列表而不是抛错', async () => {
    const missing = new IconThemeLoader({ user: '/nope/a', builtin: '/nope/b' });
    await expect(missing.list()).resolves.toEqual([]);
  });

  it('load 未知主题返回 null', async () => {
    await expect(loader.load('不存在')).resolves.toBeNull();
  });

  it('rootOf 给出主题目录，供协议解析使用', async () => {
    await writeTheme(builtinRoot, 'builtin', { name: '内置' });
    await expect(loader.rootOf('builtin')).resolves.toBe(path.join(builtinRoot, 'builtin'));
  });
});
