import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeclarativeBundle } from '../shared/protocol';

const state = vi.hoisted(() => ({ dir: '' }));

vi.mock('electron', () => ({ app: { getPath: () => state.dir } }));

const store = await import('../loadFix/extensions/extension-store');

const record = {
  id: 'vscode.git',
  displayName: 'Git',
  publisher: 'vscode',
  version: '1.95.3',
  description: 'Git 集成',
  installedAt: Date.now(),
  bytes: 5,
  sha256: 'abc'
};

const bundle: DeclarativeBundle = {
  id: 'vscode.git',
  themes: [],
  snippets: [],
  languages: [],
  executable: true,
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

beforeEach(async () => {
  state.dir = await mkdtemp(path.join(tmpdir(), 'agentatlas-ext-'));
});

afterEach(async () => {
  await rm(state.dir, { recursive: true, force: true });
});

describe('扩展仓库', () => {
  it('安装后索引与 bundle 都落盘，且按 id/version 隔离', async () => {
    await store.saveInstalled(record, bundle);

    expect(await store.listInstalled()).toEqual([record]);
    expect(await store.listBundles()).toEqual([bundle]);
    const file = path.join(state.dir, 'extensions', 'packages', 'vscode.git', '1.95.3', 'bundle.json');
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(bundle);
  });

  it('重复安装同一扩展只保留一条记录', async () => {
    await store.saveInstalled(record, bundle);
    await store.saveInstalled({ ...record, installedAt: Date.now() + 1 }, bundle);

    expect(await store.listInstalled()).toHaveLength(1);
  });

  it('取消安装同时删除记录与整个扩展目录', async () => {
    await store.saveInstalled(record, bundle);
    await store.removeInstalled('vscode.git');

    expect(await store.listInstalled()).toEqual([]);
    expect(await store.listBundles()).toEqual([]);
    await expect(stat(path.join(state.dir, 'extensions', 'packages', 'vscode.git'))).rejects.toThrow();
  });

  it('索引损坏时按空列表处理，不抛错', async () => {
    await store.saveInstalled(record, bundle);
    const index = path.join(state.dir, 'extensions', 'index.json');
    await (await import('node:fs/promises')).writeFile(index, '{not json', 'utf8');

    expect(await store.listInstalled()).toEqual([]);
  });

  it('readInstalledEntries 读回 extension/ 前缀的文件，updateBundle 覆盖 bundle', async () => {
    await store.saveInstalled(record, bundle);
    const themeFile = path.join(store.packageDir(record.id, record.version), 'extension', 'themes', 'dark.json');
    await mkdir(path.dirname(themeFile), { recursive: true });
    await writeFile(themeFile, '{"colors":{"editor.background":"#111111"}}', 'utf8');

    // 目录 → ZipEntry：路径带 extension/ 前缀，内容原样。
    expect(await store.readInstalledEntries(record)).toEqual([
      { name: 'extension/themes/dark.json', data: Buffer.from('{"colors":{"editor.background":"#111111"}}') }
    ]);

    // 运行时刷新后的 bundle 能写回并被 listBundles 读到（主题 id 按规则规范化）。
    const refreshed: DeclarativeBundle = {
      ...bundle,
      themes: [{ id: 'odb-theme-0', label: 'One Dark Pro', uiTheme: 'vs-dark', json: '{"colors":{}}' }]
    };
    await store.updateBundle(record, refreshed);
    expect((await store.listBundles())[0].themes).toEqual([
      { id: 'vscode-git-theme-0', label: 'One Dark Pro', uiTheme: 'vs-dark', json: '{"colors":{}}' }
    ]);
  });

  it('isLegacyInstall 只认旧格式：无 commands 字段的 bundle', async () => {
    await store.saveInstalled(record, bundle);
    expect(await store.isLegacyInstall(record)).toBe(false);

    const file = path.join(store.packageDir(record.id, record.version), 'bundle.json');
    // 旧版编辑器只存五件套，没有 commands/configuration/views 等字段。
    await writeFile(file, JSON.stringify({ id: record.id, themes: [], snippets: [], languages: [], executable: true }), 'utf8');
    expect(await store.isLegacyInstall(record)).toBe(true);

    // 损坏的 bundle 不判旧格式：listBundles 的容错逻辑会跳过它。
    await writeFile(file, '{broken', 'utf8');
    expect(await store.isLegacyInstall(record)).toBe(false);
  });

  it('removePackageVersion 只删指定版本目录，不动安装记录', async () => {
    await store.saveInstalled(record, bundle);
    await store.removePackageVersion(record.id, record.version);

    await expect(stat(store.packageDir(record.id, record.version))).rejects.toThrow();
    expect(await store.listInstalled()).toHaveLength(1);
  });
});
