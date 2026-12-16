import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryService } from '../loadFix/services/directory-service';

let root: string | undefined;

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = undefined;
});

describe('DirectoryService.page 默认过滤', () => {
  it('隐藏 .git / .DS_Store / Thumbs.db 等 VS Code files.exclude 出厂默认项', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'editor-dir-'));
    await mkdir(path.join(root, '.git'));
    await mkdir(path.join(root, 'src'));
    await writeFile(path.join(root, '.DS_Store'), '');
    await writeFile(path.join(root, 'Thumbs.db'), '');
    await writeFile(path.join(root, 'README.md'), '');

    const page = await new DirectoryService().page(root);
    const names = page.entries.map((entry) => entry.name).sort();

    expect(names).toEqual(['README.md', 'src']);
  });

  it('分页游标按过滤后的可见条目计数，被隐藏项不占 offset', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'editor-dir-'));
    await writeFile(path.join(root, '.DS_Store'), '');
    await writeFile(path.join(root, 'a.txt'), '');
    await writeFile(path.join(root, 'b.txt'), '');
    await writeFile(path.join(root, 'c.txt'), '');

    const service = new DirectoryService();
    const first = await service.page(root);
    const expected = first.entries.map((entry) => entry.name);
    expect(expected).not.toContain('.DS_Store');
    expect(expected).toHaveLength(3);
    expect(first.nextCursor).toBeUndefined();

    const second = await service.page(root, '1');
    expect(second.entries.map((entry) => entry.name)).toEqual(expected.slice(1));
  });
});
