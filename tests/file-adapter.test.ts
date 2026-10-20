import { mkdtemp, readFile, rm, writeFile, chmod, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fileAdapter, FileConflictError } from '../loadFix/platform/file';

let root: string | undefined;

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = undefined;
});

describe('atomic file adapter', () => {
  it('replaces a file only when the observed disk stamp still matches and preserves mode', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'editor-atomic-'));
    const target = path.join(root, 'file.txt');
    await writeFile(target, 'old');
    await chmod(target, 0o640);
    const expected = await fileAdapter.stat(target);

    const result = await fileAdapter.writeAtomic(target, Buffer.from('new'), expected);

    expect(await readFile(target, 'utf8')).toBe('new');
    expect(result.disk.digest).not.toBe(expected.digest);
    expect(result.disk.mode).toBe(expected.mode);
    expect((await stat(target)).mode & 0o777).toBe(0o640);
  });

  it('does not replace a target changed after its save baseline was captured', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'editor-conflict-'));
    const target = path.join(root, 'file.txt');
    await writeFile(target, 'first');
    const expected = await fileAdapter.stat(target);
    await writeFile(target, 'external');

    await expect(fileAdapter.writeAtomic(target, Buffer.from('local'), expected))
      .rejects.toBeInstanceOf(FileConflictError);
    expect(await readFile(target, 'utf8')).toBe('external');
  });
});
