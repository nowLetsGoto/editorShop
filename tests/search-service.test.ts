import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DirectoryService } from '../loadFix/services/directory-service';
import { SearchService } from '../loadFix/services/search-service';
import type { SearchOptions } from '../shared/protocol';

// search-service 经 platform/path 间接依赖 electron，测试环境需替身。
vi.mock('electron', () => ({ app: { isPackaged: true } }));

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeRoot(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'editor-search-'));
  temporaryRoots.push(dir);
  return dir;
}

const options = (overrides: Partial<SearchOptions> = {}): SearchOptions => ({
  query: 'needle',
  matchCase: false,
  matchWholeWord: false,
  useRegex: false,
  ...overrides
});

const service = (): SearchService => new SearchService(new DirectoryService());

const matchingLines = (count: number): string =>
  Array.from({ length: count }, (_, index) => `needle ${index}`).join('\n');

const denseFile = (): string => matchingLines(60);

describe('SearchService', () => {
  it('跨文件递归命中并按文件分组', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'a.txt'), 'needle one\nnothing\nneedle two\n');
    await writeFile(path.join(root, 'b.txt'), 'no match here\n');
    await mkdir(path.join(root, 'nested'));
    await writeFile(path.join(root, 'nested', 'c.txt'), 'needle three\n');

    const outcome = await service().search({ searchId: 's1', rootUri: root, options: options() });
    const byName = new Map(outcome.files.map((file) => [path.basename(file.uri), file.matches]));

    expect(outcome.cancelled).toBe(false);
    expect(outcome.truncated).toBe(false);
    expect(outcome.scannedFiles).toBe(3);
    expect([...byName.keys()].sort()).toEqual(['a.txt', 'c.txt']);
    expect(byName.get('a.txt')).toHaveLength(2);
    expect(byName.get('a.txt')?.[0].line).toBe(1);
    expect(byName.get('a.txt')?.[1].line).toBe(3);
  });

  it('单文件命中数被上限截断并置 truncated', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'dense.txt'), denseFile());

    const outcome = await service().search({ searchId: 's2', rootUri: root, options: options() });

    expect(outcome.files).toHaveLength(1);
    expect(outcome.files[0].matches).toHaveLength(50);
    expect(outcome.truncated).toBe(true);
  });

  it('总命中数达到上限后停止继续扫', async () => {
    const root = await makeRoot();
    for (let index = 0; index < 6; index += 1) {
      await writeFile(path.join(root, `f${index}.txt`), denseFile());
    }

    const outcome = await service().search({ searchId: 's3', rootUri: root, options: options() });
    const total = outcome.files.reduce((sum, file) => sum + file.matches.length, 0);

    expect(total).toBe(200);
    expect(outcome.files).toHaveLength(4);
    expect(outcome.truncated).toBe(true);
  });

  it('最后一个文件按剩余额度截断，总命中不会突破上限', async () => {
    const root = await makeRoot();
    for (let index = 0; index < 6; index += 1) {
      await writeFile(path.join(root, `f${index}.txt`), matchingLines(49));
    }

    const outcome = await service().search({ searchId: 's3b', rootUri: root, options: options() });
    const total = outcome.files.reduce((sum, file) => sum + file.matches.length, 0);

    // 4×49 = 196，第 5 个文件只能再取 4 条，第 6 个文件不再扫描。
    expect(total).toBe(200);
    expect(outcome.files).toHaveLength(5);
    expect(outcome.files[4].matches).toHaveLength(4);
    expect(outcome.truncated).toBe(true);
  });

  it('额度边界非整数时同样精确截断', async () => {
    const root = await makeRoot();
    for (let index = 0; index < 5; index += 1) {
      await writeFile(path.join(root, `g${index}.txt`), matchingLines(45));
    }

    const outcome = await service().search({ searchId: 's3c', rootUri: root, options: options() });
    const total = outcome.files.reduce((sum, file) => sum + file.matches.length, 0);

    // 4×45 = 180，第 5 个文件只能再取 20 条。
    expect(total).toBe(200);
    expect(outcome.files).toHaveLength(5);
    expect(outcome.files[4].matches).toHaveLength(20);
    expect(outcome.truncated).toBe(true);
  });

  it('二进制文件计入 skipped.binary 且不影响其余文件', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'ok.txt'), 'needle\n');
    await writeFile(path.join(root, 'blob.bin'), Buffer.from([0x80, 0x81, 0x82]));
    await writeFile(path.join(root, 'ok2.txt'), 'needle\n');

    const outcome = await service().search({ searchId: 's4', rootUri: root, options: options() });

    expect(outcome.skipped.binary).toBe(1);
    expect(outcome.files).toHaveLength(2);
    expect(outcome.scannedFiles).toBe(3);
  });

  it('取消后提前返回并标记 cancelled', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'a.txt'), 'needle\n');

    const search = service();
    const pending = search.search({ searchId: 'cancel-me', rootUri: root, options: options() });
    search.cancel('cancel-me');
    const outcome = await pending;

    expect(outcome.cancelled).toBe(true);
    expect(outcome.files).toEqual([]);
  });

  it('含中文与空格的目录路径可正常搜索', async () => {
    const root = await makeRoot();
    const nested = path.join(root, '验收 空格', '编辑器 测试');
    await mkdir(nested, { recursive: true });
    await writeFile(path.join(nested, 'note.txt'), 'needle 中文\n');

    const outcome = await service().search({ searchId: 's5', rootUri: root, options: options() });

    expect(outcome.files).toHaveLength(1);
    expect(outcome.files[0].uri).toBe(path.join(nested, 'note.txt'));
    expect(outcome.files[0].matches[0].preview).toBe('needle 中文');
  });

  it('非法正则在开始遍历前就抛错', async () => {
    const root = await makeRoot();

    await expect(
      service().search({ searchId: 's6', rootUri: root, options: options({ query: '(', useRegex: true }) })
    ).rejects.toThrow(/正则表达式无效/);
  });
});
