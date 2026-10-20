import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GrantRegistry } from '../loadFix/grants/grant-registry';

let temporaryRoot: string | undefined;

afterEach(async () => {
  if (temporaryRoot) await rm(temporaryRoot, { recursive: true, force: true });
  temporaryRoot = undefined;
});

describe('GrantRegistry', () => {
  it('allows operations within a selected directory', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'editor-grant-'));
    await writeFile(path.join(temporaryRoot, 'file.txt'), 'data');
    const registry = new GrantRegistry();
    const grant = registry.create(temporaryRoot, 'read');

    await expect(registry.assert(grant.id, path.join(temporaryRoot, 'file.txt'), 'read')).resolves.toEqual(grant);
  });

  it('rejects traversal and write attempts with a read-only grant', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'editor-grant-'));
    const outside = await mkdtemp(path.join(os.tmpdir(), 'editor-outside-'));
    try {
      const registry = new GrantRegistry();
      const grant = registry.create(temporaryRoot, 'read');

      await expect(registry.assert(grant.id, path.join(outside, 'outside.txt'), 'read')).rejects.toThrow('超出授权范围');
      await expect(registry.assert(grant.id, temporaryRoot, 'write')).rejects.toThrow('权限不足');
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it('allows saving a new file under an authorized directory', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'editor-grant-'));
    const nested = path.join(temporaryRoot, 'nested');
    await mkdir(nested);
    const registry = new GrantRegistry();
    const grant = registry.create(temporaryRoot, 'write');

    await expect(registry.assert(grant.id, path.join(nested, 'new.txt'), 'write')).resolves.toEqual(grant);
  });

  it('rejects revoked grants', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'editor-grant-'));
    const registry = new GrantRegistry();
    const grant = registry.create(temporaryRoot, 'read');
    registry.revoke(grant.id);

    await expect(registry.assert(grant.id, temporaryRoot, 'read')).rejects.toThrow('授权不存在');
  });
});
