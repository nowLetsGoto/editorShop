import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, DEFAULT_MODEL_ID, defaultPreferences } from '../shared/protocol';
import { PreferencesService } from '../loadFix/services/preferences-service';

let temporaryRoot: string | undefined;

afterEach(async () => {
  if (temporaryRoot) await rm(temporaryRoot, { recursive: true, force: true });
  temporaryRoot = undefined;
});

async function serviceAt(file: string): Promise<PreferencesService> {
  temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'editor-prefs-'));
  return new PreferencesService(path.join(temporaryRoot, file));
}

describe('PreferencesService', () => {
  it('writes and reads back through a path containing spaces and non-ASCII characters', async () => {
    const service = await serviceAt('验收 空格/编辑器 测试/preferences.json');
    const preferences = {
      ...defaultPreferences,
      fontSize: 16,
      wordWrap: true,
      lineNumbers: false,
      tabSize: 2 as const,
      theme: 'dark' as const,
      gitBlameInline: false
    };

    await service.write(preferences);

    const file = path.join(temporaryRoot!, '验收 空格', '编辑器 测试', 'preferences.json');
    await expect(readFile(file, 'utf8')).resolves.toContain('"fontSize":16');
    await expect(service.read()).resolves.toEqual(preferences);
  });

  it('returns safe defaults when the file does not exist', async () => {
    const service = await serviceAt('missing/preferences.json');

    await expect(service.read()).resolves.toEqual(defaultPreferences);
  });

  it('falls back to defaults when the file is not valid JSON', async () => {
    const service = await serviceAt('preferences.json');
    await writeFile(path.join(temporaryRoot!, 'preferences.json'), '{ 坏掉的 json', 'utf8');

    await expect(service.read()).resolves.toEqual(defaultPreferences);
  });

  it('fills missing keys from defaults instead of discarding the whole file', async () => {
    const service = await serviceAt('preferences.json');
    await writeFile(path.join(temporaryRoot!, 'preferences.json'), JSON.stringify({ fontSize: 18 }), 'utf8');

    await expect(service.read()).resolves.toEqual({ ...defaultPreferences, fontSize: 18 });
  });

  it('keeps a supported locale written by the renderer', async () => {
    const service = await serviceAt('preferences.json');
    await writeFile(
      path.join(temporaryRoot!, 'preferences.json'),
      JSON.stringify({ ...defaultPreferences, locale: 'en' }),
      'utf8'
    );

    await expect(service.read()).resolves.toEqual({ ...defaultPreferences, locale: 'en' });
  });

  it('falls back to the default locale when the file has no locale (old config)', async () => {
    const service = await serviceAt('preferences.json');
    await writeFile(path.join(temporaryRoot!, 'preferences.json'), JSON.stringify({ fontSize: 18 }), 'utf8');

    const read = await service.read();
    expect(read.locale).toBe(DEFAULT_LOCALE);
    expect(read.fontSize).toBe(18);
  });

  it('normalizes an unknown locale instead of leaking it into dictionary lookups', async () => {
    const service = await serviceAt('preferences.json');
    // 模拟未来新版写入了本版尚不支持的语言标识。
    await writeFile(
      path.join(temporaryRoot!, 'preferences.json'),
      JSON.stringify({ ...defaultPreferences, locale: 'ja' }),
      'utf8'
    );

    await expect(service.read()).resolves.toEqual({ ...defaultPreferences, locale: DEFAULT_LOCALE });
  });

  it('maps the legacy theme value to the default theme (old config)', async () => {
    const service = await serviceAt('preferences.json');
    // 旧版本只认识 'default'：升级后必须回落到 dark，而不是把非法值传给主题查找。
    await writeFile(
      path.join(temporaryRoot!, 'preferences.json'),
      JSON.stringify({ ...defaultPreferences, theme: 'default' }),
      'utf8'
    );

    await expect(service.read()).resolves.toEqual({ ...defaultPreferences, theme: 'dark' });
  });

  it('normalizes an unknown theme value to the default theme', async () => {
    const service = await serviceAt('preferences.json');
    await writeFile(
      path.join(temporaryRoot!, 'preferences.json'),
      JSON.stringify({ ...defaultPreferences, theme: 'solarized' }),
      'utf8'
    );

    await expect(service.read()).resolves.toEqual({ ...defaultPreferences, theme: 'dark' });
  });

  it('fills model fields from defaults when the old config has none', async () => {
    const service = await serviceAt('preferences.json');
    await writeFile(path.join(temporaryRoot!, 'preferences.json'), JSON.stringify({ fontSize: 18 }), 'utf8');

    const read = await service.read();
    expect(read.customModels).toEqual([]);
    expect(read.defaultModelId).toBe(DEFAULT_MODEL_ID);
  });

  it('keeps a default model that still exists among custom models', async () => {
    const service = await serviceAt('preferences.json');
    const customModel = {
      id: 'model-1',
      name: 'gpt-4o',
      provider: 'openai' as const,
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-1',
      capabilities: ['chat' as const]
    };
    await writeFile(
      path.join(temporaryRoot!, 'preferences.json'),
      JSON.stringify({ ...defaultPreferences, customModels: [customModel], defaultModelId: 'model-1' }),
      'utf8'
    );

    const read = await service.read();
    expect(read.defaultModelId).toBe('model-1');
    expect(read.customModels).toEqual([customModel]);
  });

  it('falls back to the default model when the stored one was deleted', async () => {
    const service = await serviceAt('preferences.json');
    // 模型已从列表里删掉，但 defaultModelId 仍指向它：不能把一个不存在的 id 交给界面。
    await handleWrite(service, { ...defaultPreferences, customModels: [], defaultModelId: 'model-gone' });

    const read = await service.read();
    expect(read.defaultModelId).toBe(DEFAULT_MODEL_ID);
  });

  it('accepts a built-in model id written by a newer version', async () => {
    const service = await serviceAt('preferences.json');
    await handleWrite(service, { ...defaultPreferences, defaultModelId: 'glm-5.4' });

    await expect(service.read()).resolves.toMatchObject({ defaultModelId: 'glm-5.4' });
  });

  it('drops malformed custom model entries instead of rendering blank rows', async () => {
    const service = await serviceAt('preferences.json');
    await writeFile(
      path.join(temporaryRoot!, 'preferences.json'),
      JSON.stringify({
        ...defaultPreferences,
        customModels: [
          { id: 'ok', name: 'gpt-4o', provider: 'openai', baseUrl: 'https://x/v1', apiKey: 'k', capabilities: ['chat'] },
          { name: 'missing-id' },
          { id: 'no-caps', name: 'x', provider: 'openai', baseUrl: 'https://x/v1', apiKey: 'k', capabilities: [] },
          null
        ]
      }),
      'utf8'
    );

    const read = await service.read();
    expect(read.customModels.map((model) => model.id)).toEqual(['ok']);
  });
});

/** 先写一份完整偏好再读回：write 会用 JSON.stringify，省掉手工拼 JSON 的转义错误。 */
async function handleWrite(service: PreferencesService, value: unknown): Promise<void> {
  await service.write(value as never);
}
