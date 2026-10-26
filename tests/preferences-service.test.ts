import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultPreferences } from '../shared/protocol';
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
      fontSize: 16,
      wordWrap: true,
      lineNumbers: false,
      tabSize: 2 as const,
      theme: 'default' as const,
      gitBlameInline: false,
      autoSave: 'onBlur' as const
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
});
