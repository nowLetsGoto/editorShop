import { mkdir, mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EntryService } from '../loadFix/services/entry-service';

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeRoot(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'editor-entry-'));
  temporaryRoots.push(dir);
  return dir;
}

function createService(): {
  service: EntryService;
  revealed: string[];
  trashed: string[];
  written: string[];
} {
  const revealed: string[] = [];
  const trashed: string[] = [];
  const written: string[] = [];
  const service = new EntryService(
    {
      showItemInFolder: (uri) => { revealed.push(uri); },
      trashItem: async (uri) => { trashed.push(uri); }
    },
    // 条目操作只用到写入；readText 是剪贴板粘贴链路需要的，这里给个空实现即可。
    { writeText: (text) => { written.push(text); }, readText: () => '' }
  );
  return { service, revealed, trashed, written };
}

const exists = async (target: string): Promise<boolean> => {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
};

describe('EntryService.rename', () => {
  it('重命名文件并返回新 uri', async () => {
    const root = await makeRoot();
    const source = path.join(root, 'a.txt');
    await writeFile(source, 'x');
    const { service } = createService();

    const result = await service.rename(source, 'b.txt');

    expect(result.uri).toBe(path.join(root, 'b.txt'));
    expect(await exists(result.uri)).toBe(true);
    expect(await exists(source)).toBe(false);
  });

  it('重命名目录', async () => {
    const root = await makeRoot();
    const source = path.join(root, 'old-dir');
    await mkdir(source);
    await writeFile(path.join(source, 'inner.txt'), 'x');
    const { service } = createService();

    const result = await service.rename(source, 'new-dir');

    expect(await exists(path.join(root, 'new-dir', 'inner.txt'))).toBe(true);
    expect(await exists(source)).toBe(false);
  });

  it('改成同名是 no-op，不报错也不动文件', async () => {
    const root = await makeRoot();
    const source = path.join(root, 'a.txt');
    await writeFile(source, 'x');
    const { service } = createService();

    const result = await service.rename(source, 'a.txt');

    expect(result.uri).toBe(source);
    expect(await readFile(source, 'utf8')).toBe('x');
  });

  it('目标已存在时抛错，且原文件仍在', async () => {
    const root = await makeRoot();
    const source = path.join(root, 'a.txt');
    const target = path.join(root, 'b.txt');
    await writeFile(source, 'a');
    await writeFile(target, 'b');
    const { service } = createService();

    await expect(service.rename(source, 'b.txt')).rejects.toThrow('同名文件已存在');
    expect(await readFile(source, 'utf8')).toBe('a');
    expect(await readFile(target, 'utf8')).toBe('b');
  });

  it('目标已存在同名目录时同样拒绝（不覆盖目录）', async () => {
    const root = await makeRoot();
    const source = path.join(root, 'a.txt');
    await writeFile(source, 'a');
    await mkdir(path.join(root, 'b.txt'));
    const { service } = createService();

    await expect(service.rename(source, 'b.txt')).rejects.toThrow('同名文件已存在');
    expect(await exists(source)).toBe(true);
  });
});

describe('EntryService.transfer', () => {
  it('复制文件到目标目录', async () => {
    const root = await makeRoot();
    const targetDir = path.join(root, 'target');
    await mkdir(targetDir);
    const source = path.join(root, 'a.txt');
    await writeFile(source, 'content');
    const { service } = createService();

    const result = await service.transfer(source, targetDir, 'copy');

    expect(result.uri).toBe(path.join(targetDir, 'a.txt'));
    expect(await readFile(result.uri, 'utf8')).toBe('content');
    expect(await exists(source)).toBe(true);
  });

  it('递归复制目录（含子文件）', async () => {
    const root = await makeRoot();
    const targetDir = path.join(root, 'target');
    await mkdir(targetDir);
    const source = path.join(root, 'src');
    await mkdir(source);
    await writeFile(path.join(source, 'inner.txt'), 'inner');
    const { service } = createService();

    const result = await service.transfer(source, targetDir, 'copy');

    expect(await readFile(path.join(result.uri, 'inner.txt'), 'utf8')).toBe('inner');
    expect(await exists(source)).toBe(true);
  });

  it('目标已存在同名文件时抛错', async () => {
    const root = await makeRoot();
    const targetDir = path.join(root, 'target');
    await mkdir(targetDir);
    const source = path.join(root, 'a.txt');
    await writeFile(source, 'a');
    await writeFile(path.join(targetDir, 'a.txt'), 'existing');
    const { service } = createService();

    await expect(service.transfer(source, targetDir, 'copy')).rejects.toThrow('目标位置已存在同名文件');
    expect(await readFile(path.join(targetDir, 'a.txt'), 'utf8')).toBe('existing');
  });

  it('移动文件到目标目录', async () => {
    const root = await makeRoot();
    const targetDir = path.join(root, 'target');
    await mkdir(targetDir);
    const source = path.join(root, 'a.txt');
    await writeFile(source, 'content');
    const { service } = createService();

    const result = await service.transfer(source, targetDir, 'move');

    expect(await readFile(result.uri, 'utf8')).toBe('content');
    expect(await exists(source)).toBe(false);
  });

  it('源与目标相同时抛错', async () => {
    const root = await makeRoot();
    const source = path.join(root, 'a.txt');
    await writeFile(source, 'a');
    const { service } = createService();

    await expect(service.transfer(source, root, 'move')).rejects.toThrow('源与目标相同');
  });

  it('拒绝把目录放进它自己或它的子目录', async () => {
    const root = await makeRoot();
    const source = path.join(root, 'src');
    const child = path.join(source, 'nested');
    await mkdir(child, { recursive: true });
    const { service } = createService();

    await expect(service.transfer(source, child, 'copy')).rejects.toThrow('目标位置位于源文件夹内部');
    await expect(service.transfer(source, source, 'move')).rejects.toThrow('目标位置位于源文件夹内部');
  });
});

describe('EntryService.copyPath', () => {
  it('absolute 模式写入并返回完整路径', async () => {
    const root = await makeRoot();
    const uri = path.join(root, 'a.txt');
    const { service, written } = createService();

    await expect(service.copyPath(uri, root, 'absolute')).resolves.toBe(uri);
    expect(written).toEqual([uri]);
  });

  it('relative 模式返回相对路径（含中文与空格目录）', async () => {
    const root = await makeRoot();
    const nested = path.join(root, '验收 空格', '编辑器 测试');
    await mkdir(nested, { recursive: true });
    const uri = path.join(nested, 'a.txt');
    const { service, written } = createService();

    const text = await service.copyPath(uri, root, 'relative');

    expect(text).toBe(path.join('验收 空格', '编辑器 测试', 'a.txt'));
    expect(written).toEqual([text]);
  });

  it('relative 模式在越界时抛错且不写剪贴板', async () => {
    const root = await makeRoot();
    const outside = path.join(root, '..', 'outside.txt');
    const { service, written } = createService();

    await expect(service.copyPath(outside, root, 'relative')).rejects.toThrow('路径不在当前文件夹内');
    expect(written).toEqual([]);
  });
});

describe('EntryService.reveal / trash', () => {
  it('reveal 透传给 shell 适配器', () => {
    const { service, revealed } = createService();

    service.reveal('/tmp/x.txt');

    expect(revealed).toEqual(['/tmp/x.txt']);
  });

  it('trash 走系统回收站适配器', async () => {
    const { service, trashed } = createService();

    await service.trash('/tmp/x.txt');

    expect(trashed).toEqual(['/tmp/x.txt']);
  });
});

describe('EntryService.create', () => {
  it('新建空文件：返回 uri 且内容为空', async () => {
    const root = await makeRoot();
    const { service } = createService();

    const result = await service.create(root, 'new.txt', 'file');

    expect(result.uri).toBe(path.join(root, 'new.txt'));
    expect(await exists(result.uri)).toBe(true);
    expect(await readFile(result.uri, 'utf8')).toBe('');
  });

  it('新建目录', async () => {
    const root = await makeRoot();
    const { service } = createService();

    const result = await service.create(root, 'components', 'directory');

    expect((await stat(result.uri)).isDirectory()).toBe(true);
  });

  it('同名条目已存在时拒绝且不覆盖原内容', async () => {
    const root = await makeRoot();
    const target = path.join(root, 'a.txt');
    await writeFile(target, 'keep');
    const { service } = createService();

    await expect(service.create(root, 'a.txt', 'file')).rejects.toThrow('同名文件或文件夹已存在');
    await expect(service.create(root, 'a.txt', 'directory')).rejects.toThrow('同名文件或文件夹已存在');
    expect(await readFile(target, 'utf8')).toBe('keep');
  });

  it('路径中含非法段时直接抛错', async () => {
    const root = await makeRoot();
    const { service } = createService();

    await expect(service.create(root, 'nested/a:b.txt', 'file')).rejects.toThrow('路径中存在无效的文件夹或文件名');
  });
});

describe('EntryService.create 相对子路径', () => {
  it('新建多级目录下的文件：递归建父目录并写入末段', async () => {
    const root = await makeRoot();
    const { service } = createService();

    const result = await service.create(root, 'a/b/c.txt', 'file');

    expect(result.uri).toBe(path.join(root, 'a', 'b', 'c.txt'));
    expect(await readFile(result.uri, 'utf8')).toBe('');
    expect((await stat(path.join(root, 'a', 'b'))).isDirectory()).toBe(true);
  });

  it('新建多级目录', async () => {
    const root = await makeRoot();
    const { service } = createService();

    const result = await service.create(root, 'docs/deep/guide', 'directory');

    expect((await stat(result.uri)).isDirectory()).toBe(true);
    expect((await stat(path.join(root, 'docs', 'deep'))).isDirectory()).toBe(true);
  });

  it('拒绝 .. 越界，且不在根目录外创建任何东西', async () => {
    const root = await makeRoot();
    const { service } = createService();

    await expect(service.create(root, '../escape.txt', 'file')).rejects.toThrow('路径中存在无效的文件夹或文件名');
    expect(await exists(path.join(root, '..', 'escape.txt'))).toBe(false);
  });

  it('末段重名时拒绝，且不覆盖原内容', async () => {
    const root = await makeRoot();
    await mkdir(path.join(root, 'a'));
    await writeFile(path.join(root, 'a', 'b.txt'), 'keep');
    const { service } = createService();

    await expect(service.create(root, 'a/b.txt', 'file')).rejects.toThrow('同名文件或文件夹已存在');
    expect(await readFile(path.join(root, 'a', 'b.txt'), 'utf8')).toBe('keep');
  });
});
