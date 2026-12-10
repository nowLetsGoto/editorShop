import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeclarativeBundle, ExtensionConfigurationProperty } from '../shared/protocol';
import { validateExtensionSettingUpdate } from '../loadFix/ipc/validators';

// 扩展仓库靠 app.getPath('userData') 定位目录：测试里换成临时目录，绝不碰真实用户数据。
const state = vi.hoisted(() => ({ dir: '' }));

vi.mock('electron', () => ({ app: { getPath: () => state.dir } }));
// 宿主通知走子进程，单测里换成可断言的桩：只验证「值有没有推出去」，不拉进程。
vi.mock('../loadFix/extensions/runtime', () => ({
  configurationChanged: vi.fn(async () => ({ ok: true }))
}));

const store = await import('../loadFix/extensions/extension-store');
const settings = await import('../loadFix/extensions/extension-settings');
const runtime = await import('../loadFix/extensions/runtime');

const record = {
  id: 'demo.ext',
  displayName: 'Demo 扩展',
  publisher: 'demo',
  version: '1.0.0',
  description: '演示',
  installedAt: Date.now(),
  bytes: 10,
  sha256: 'abc'
};

// 并发用例要写多个不同的键，所以这里预留 num0..num7。
const NUMBER_KEYS = Array.from({ length: 8 }, (_, index) => `demo.num${index}`);

const bundle: DeclarativeBundle = {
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
  configuration: [
    { key: 'demo.enabled', type: 'boolean', default: true },
    { key: 'demo.maxItems', type: 'number', default: 10 },
    { key: 'demo.level', type: 'string', default: 'info', enum: ['info', 'warn', 'error'] },
    { key: 'demo.label', type: 'string', default: '' },
    { key: 'demo.rules', type: 'array', default: [] },
    ...NUMBER_KEYS.map((key): ExtensionConfigurationProperty => ({ key, type: 'number', default: 0 }))
  ],
  dependencies: [],
  extensionPack: []
};

// 没有声明配置项的扩展：不该出现在设置界面里。
const plainBundle: DeclarativeBundle = { ...bundle, id: 'plain.ext', configuration: [] };
const plainRecord = { ...record, id: 'plain.ext', displayName: 'Plain 扩展' };

const properties: ExtensionConfigurationProperty[] = bundle.configuration;

const packageDirectory = (): string => path.join(state.dir, 'extensions', 'packages', 'demo.ext', '1.0.0');

/** 校验通过就返回 true，方便在表格里断言。 */
function accepts(id: string, key: string, value: unknown): boolean {
  try {
    validateExtensionSettingUpdate({ id, key, value }, properties);
    return true;
  } catch {
    return false;
  }
}

describe('扩展配置校验', () => {
  it('类型匹配时放行', () => {
    expect(accepts('demo.ext', 'demo.enabled', false)).toBe(true);
    expect(accepts('demo.ext', 'demo.maxItems', 42)).toBe(true);
    expect(accepts('demo.ext', 'demo.level', 'warn')).toBe(true);
    expect(accepts('demo.ext', 'demo.label', '任意文本')).toBe(true);
  });

  it('布尔项只收布尔值', () => {
    expect(accepts('demo.ext', 'demo.enabled', 'true')).toBe(false);
    expect(accepts('demo.ext', 'demo.enabled', 1)).toBe(false);
  });

  it('数字项只收有限且不丢精度的数字', () => {
    expect(accepts('demo.ext', 'demo.maxItems', '42')).toBe(false);
    // NaN / Infinity 写进 JSON 会变成 null，读回来类型就错了。
    expect(accepts('demo.ext', 'demo.maxItems', Number.NaN)).toBe(false);
    expect(accepts('demo.ext', 'demo.maxItems', Number.POSITIVE_INFINITY)).toBe(false);
    // 超过安全整数范围的值转 JSON 时已经丢精度，存下去等于静默改用户的数据。
    expect(accepts('demo.ext', 'demo.maxItems', 1e308)).toBe(false);
    expect(accepts('demo.ext', 'demo.maxItems', 2 ** 53)).toBe(false);
    // 小数必须允许：安全整数范围是上界，不是整数限定。
    expect(accepts('demo.ext', 'demo.maxItems', 0.5)).toBe(true);
    expect(accepts('demo.ext', 'demo.maxItems', Number.MAX_SAFE_INTEGER)).toBe(true);
  });

  it('字符串项拒绝超长内容', () => {
    expect(accepts('demo.ext', 'demo.label', 'x'.repeat(2000))).toBe(true);
    expect(accepts('demo.ext', 'demo.label', 'x'.repeat(2001))).toBe(false);
  });

  it('有 enum 时必须在枚举内', () => {
    expect(accepts('demo.ext', 'demo.level', 'debug')).toBe(false);
  });

  it('未知的键被拒绝', () => {
    expect(() => validateExtensionSettingUpdate({ id: 'demo.ext', key: 'demo.unknown', value: 1 }, properties))
      .toThrow('未知的配置项');
  });

  it('数组与对象类型的配置项本轮不支持修改', () => {
    expect(() => validateExtensionSettingUpdate({ id: 'demo.ext', key: 'demo.rules', value: [] }, properties))
      .toThrow('该配置项类型暂不支持在界面修改');
  });

  it('扩展标识与键名先按白名单收窄', () => {
    expect(accepts('bad id', 'demo.enabled', true)).toBe(false);
    expect(accepts('demo.ext', 'bad key', true)).toBe(false);
  });
});

describe('扩展配置文件', () => {
  beforeEach(async () => {
    state.dir = await mkdtemp(path.join(tmpdir(), 'agentatlas-settings-'));
    await store.saveInstalled(record, bundle);
  });

  afterEach(async () => {
    await rm(state.dir, { recursive: true, force: true });
  });

  it('没有写过的配置读成空对象', async () => {
    expect(await store.readExtensionConfig('demo.ext')).toEqual({});
  });

  it('写入后能原样读回，并落在包目录的 config.json', async () => {
    await store.writeExtensionConfig('demo.ext', { 'demo.enabled': false, 'demo.level': 'warn' });

    expect(await store.readExtensionConfig('demo.ext')).toEqual({ 'demo.enabled': false, 'demo.level': 'warn' });
    expect(store.extensionConfigPath('demo.ext', '1.0.0'))
      .toBe(path.join(state.dir, 'extensions', 'packages', 'demo.ext', '1.0.0', 'config.json'));
  });

  it('文件损坏时按空配置处理，不抛错', async () => {
    await writeFile(store.extensionConfigPath('demo.ext', '1.0.0'), '{not json', 'utf8');

    expect(await store.readExtensionConfig('demo.ext')).toEqual({});
  });

  it('未安装的扩展既不读也不写', async () => {
    expect(await store.readExtensionConfig('other.ext')).toEqual({});
    await expect(store.writeExtensionConfig('other.ext', { 'x.y': 1 })).rejects.toThrow('扩展未安装');
  });

  it('并发写同一个文件不会互相截断，也不留临时文件', async () => {
    // 临时文件名若不唯一，两个 writer 会写同一个 tmp，先完成者 rename 之后后者 ENOENT。
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, (_, index) => store.writeExtensionConfig('demo.ext', { [`demo.k${index}`]: index }))
    );

    expect(results.every((item) => item.status === 'fulfilled')).toBe(true);
    // 每次写的是「整份值」，后写覆盖先写属于预期；关键是每次都成功、文件始终是合法 JSON。
    const raw = await readFile(store.extensionConfigPath('demo.ext', '1.0.0'), 'utf8');
    expect(Object.keys(JSON.parse(raw) as Record<string, unknown>)).toHaveLength(1);
    const leftovers = (await readdir(packageDirectory())).filter((name) => name.endsWith('.tmp'));
    expect(leftovers).toEqual([]);
  });
});

describe('扩展设置聚合', () => {
  beforeEach(async () => {
    state.dir = await mkdtemp(path.join(tmpdir(), 'agentatlas-settings-'));
    await store.saveInstalled(record, bundle);
    await store.saveInstalled(plainRecord, plainBundle);
  });

  afterEach(async () => {
    await rm(state.dir, { recursive: true, force: true });
  });

  it('只列出声明了配置项的已安装扩展，并合并用户写过的值', async () => {
    await settings.updateExtensionSetting('demo.ext', 'demo.level', 'warn');

    const sections = await settings.listExtensionSettings();
    expect(sections).toHaveLength(1);
    expect(sections[0].id).toBe('demo.ext');
    expect(sections[0].displayName).toBe('Demo 扩展');
    // 只有用户写过的键才回填，其余留给界面用 default 兜底。
    expect(sections[0].values).toEqual({ 'demo.level': 'warn' });
  });

  it('configurationProperties 未安装时抛错', async () => {
    await expect(settings.configurationProperties('missing.ext')).rejects.toThrow('扩展未安装');
    expect(await settings.configurationProperties('demo.ext')).toHaveLength(bundle.configuration.length);
  });

  it('updateExtensionSetting 拒绝未知键与未安装扩展', async () => {
    await expect(settings.updateExtensionSetting('demo.ext', 'demo.unknown', 1)).rejects.toThrow('未知的配置项');
    await expect(settings.updateExtensionSetting('missing.ext', 'demo.enabled', true)).rejects.toThrow('扩展未安装');
    // 校验发生在落盘之前：磁盘上不该留下任何东西。
    expect(await store.readExtensionConfig('demo.ext')).toEqual({});
  });

  it('正常写入后能读回，并把合并后的全量值推给宿主', async () => {
    vi.mocked(runtime.configurationChanged).mockClear();

    const first = await settings.updateExtensionSetting('demo.ext', 'demo.level', 'warn');
    const second = await settings.updateExtensionSetting('demo.ext', 'demo.enabled', false);

    expect(first.values).toEqual({ 'demo.level': 'warn' });
    expect(second.values).toEqual({ 'demo.level': 'warn', 'demo.enabled': false });
    expect(await store.readExtensionConfig('demo.ext')).toEqual({ 'demo.level': 'warn', 'demo.enabled': false });
    expect(vi.mocked(runtime.configurationChanged)).toHaveBeenLastCalledWith(
      'demo.ext',
      { 'demo.level': 'warn', 'demo.enabled': false }
    );
  });

  it('并发更新不同键不会丢写，磁盘 JSON 始终合法', async () => {
    // 曾经的缺陷：两次并发各自基于同一份旧值合并，后写的把先写的键整份覆盖，还会拼出非法 JSON。
    const results = await Promise.all([
      settings.updateExtensionSetting('demo.ext', 'demo.level', 'warn'),
      settings.updateExtensionSetting('demo.ext', 'demo.enabled', false)
    ]);

    expect(results).toHaveLength(2);
    const raw = await readFile(store.extensionConfigPath('demo.ext', '1.0.0'), 'utf8');
    expect(JSON.parse(raw)).toEqual({ 'demo.level': 'warn', 'demo.enabled': false });
  });

  it('并发 8 次不同键全部保留', async () => {
    await Promise.all(
      NUMBER_KEYS.map((key, index) => settings.updateExtensionSetting('demo.ext', key, index))
    );

    const values = await store.readExtensionConfig('demo.ext');
    expect(Object.keys(values).sort()).toEqual([...NUMBER_KEYS].sort());
    const leftovers = (await readdir(packageDirectory())).filter((name) => name.endsWith('.tmp'));
    expect(leftovers).toEqual([]);
  });

  it('一次写入失败不会让该扩展的后续写入卡死', async () => {
    const results = await Promise.allSettled([
      settings.updateExtensionSetting('demo.ext', 'demo.unknown', 1),
      settings.updateExtensionSetting('demo.ext', 'demo.level', 'error')
    ]);

    expect(results[0].status).toBe('rejected');
    expect(results[1].status).toBe('fulfilled');
    expect(await store.readExtensionConfig('demo.ext')).toEqual({ 'demo.level': 'error' });
  });
});
