import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DirectoryService } from '../loadFix/services/directory-service';
import { ReplaceService } from '../loadFix/services/replace-service';
import type { ReplaceOptions } from '../shared/protocol';

// replace-service 经 platform/path 间接依赖 electron，测试环境需替身。
vi.mock('electron', () => ({ app: { isPackaged: true } }));

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeRoot(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'editor-replace-'));
  temporaryRoots.push(dir);
  return dir;
}

const options = (overrides: Partial<ReplaceOptions> = {}): ReplaceOptions => ({
  query: 'needle',
  replacement: 'pin',
  matchCase: false,
  matchWholeWord: false,
  useRegex: false,
  ...overrides
});

const service = (): ReplaceService => new ReplaceService(new DirectoryService());

describe('ReplaceService', () => {
  it('跨文件替换并写入磁盘，逐文件汇报替换次数', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'a.txt'), 'needle one\nnothing\nneedle two\n');
    await mkdir(path.join(root, 'nested'));
    await writeFile(path.join(root, 'nested', 'c.txt'), 'needle three\n');

    const outcome = await service().replace({ replaceId: 'r1', rootUri: root, options: options() });

    expect(outcome.totalReplacements).toBe(3);
    expect(outcome.failures).toEqual([]);
    expect(outcome.files.map((file) => path.basename(file.uri)).sort()).toEqual(['a.txt', 'c.txt']);
    expect(await readFile(path.join(root, 'a.txt'), 'utf8')).toBe('pin one\nnothing\npin two\n');
    expect(await readFile(path.join(root, 'nested', 'c.txt'), 'utf8')).toBe('pin three\n');
  });

  it('只替换指定文件，其他文件保持原样', async () => {
    const root = await makeRoot();
    const target = path.join(root, 'a.txt');
    await writeFile(target, 'needle\n');
    await writeFile(path.join(root, 'b.txt'), 'needle\n');

    const outcome = await service().replace({
      replaceId: 'r2',
      rootUri: root,
      options: options(),
      fileUris: [target]
    });

    expect(outcome.totalReplacements).toBe(1);
    expect(await readFile(target, 'utf8')).toBe('pin\n');
    expect(await readFile(path.join(root, 'b.txt'), 'utf8')).toBe('needle\n');
  });

  it('rootUri 之外的文件被忽略，不会越界写入', async () => {
    const root = await makeRoot();
    const outside = await makeRoot();
    const escapeTarget = path.join(outside, 'evil.txt');
    await writeFile(escapeTarget, 'needle\n');

    const outcome = await service().replace({
      replaceId: 'r3',
      rootUri: root,
      options: options(),
      fileUris: [escapeTarget]
    });

    expect(outcome.totalReplacements).toBe(0);
    expect(await readFile(escapeTarget, 'utf8')).toBe('needle\n');
  });

  it('有未保存修改的文档被排除并计数，磁盘内容不变', async () => {
    const root = await makeRoot();
    const dirty = path.join(root, 'dirty.txt');
    await writeFile(dirty, 'needle\n');
    await writeFile(path.join(root, 'clean.txt'), 'needle\n');

    const outcome = await service().replace({
      replaceId: 'r4',
      rootUri: root,
      options: options(),
      excludeUris: [dirty]
    });

    expect(outcome.skippedDirty).toBe(1);
    expect(outcome.totalReplacements).toBe(1);
    expect(await readFile(dirty, 'utf8')).toBe('needle\n');
    expect(await readFile(path.join(root, 'clean.txt'), 'utf8')).toBe('pin\n');
  });

  it('字面量模式下 replacement 里的 $1 原样写入', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'a.txt'), 'needle\n');

    await service().replace({ replaceId: 'r5', rootUri: root, options: options({ replacement: '$1x' }) });

    expect(await readFile(path.join(root, 'a.txt'), 'utf8')).toBe('$1x\n');
  });

  it('正则模式支持捕获组反向引用', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'a.txt'), 'name: alice\n');

    await service().replace({
      replaceId: 'r6',
      rootUri: root,
      options: options({ query: 'name: (\\w+)', replacement: 'user=$1', useRegex: true })
    });

    expect(await readFile(path.join(root, 'a.txt'), 'utf8')).toBe('user=alice\n');
  });

  it('替换为空串等于删除命中内容', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'a.txt'), 'aneedleb\n');

    const outcome = await service().replace({
      replaceId: 'r7',
      rootUri: root,
      options: options({ replacement: '' })
    });

    expect(outcome.totalReplacements).toBe(1);
    expect(await readFile(path.join(root, 'a.txt'), 'utf8')).toBe('ab\n');
  });

  it('零宽匹配不插入空串，也不计入替换次数', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'a.txt'), 'abc\n');

    const outcome = await service().replace({
      replaceId: 'r8',
      rootUri: root,
      options: options({ query: 'x*', replacement: '-', useRegex: true })
    });

    expect(outcome.totalReplacements).toBe(0);
    expect(await readFile(path.join(root, 'a.txt'), 'utf8')).toBe('abc\n');
  });

  it('保留 CRLF 换行与原有编码', async () => {
    const root = await makeRoot();
    const file = path.join(root, 'crlf.txt');
    await writeFile(file, 'needle one\r\nneedle two\r\n');

    await service().replace({ replaceId: 'r9', rootUri: root, options: options() });

    // 换行必须原样保留：写成 LF 会让整个文件在 git 里显示为全文件改动。
    expect(await readFile(file, 'utf8')).toBe('pin one\r\npin two\r\n');
  });

  it('无命中的文件不写盘，避免只改 mtime', async () => {
    const root = await makeRoot();
    const file = path.join(root, 'none.txt');
    await writeFile(file, 'nothing here\n');
    const before = await readFile(file, 'utf8');

    const outcome = await service().replace({ replaceId: 'r10', rootUri: root, options: options() });

    expect(outcome.files).toEqual([]);
    expect(outcome.totalReplacements).toBe(0);
    expect(await readFile(file, 'utf8')).toBe(before);
  });

  it('二进制文件计入 skipped.binary 且不影响其余文件', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'ok.txt'), 'needle\n');
    await writeFile(path.join(root, 'blob.bin'), Buffer.from([0x80, 0x81, 0x82]));

    const outcome = await service().replace({ replaceId: 'r11', rootUri: root, options: options() });

    expect(outcome.skipped.binary).toBe(1);
    expect(outcome.totalReplacements).toBe(1);
    expect(await readFile(path.join(root, 'ok.txt'), 'utf8')).toBe('pin\n');
  });

  it('非法正则在任何文件被触碰前就抛错', async () => {
    const root = await makeRoot();
    await writeFile(path.join(root, 'a.txt'), 'needle\n');

    await expect(
      service().replace({ replaceId: 'r12', rootUri: root, options: options({ query: '(', useRegex: true }) })
    ).rejects.toThrow(/正则表达式无效/);
    expect(await readFile(path.join(root, 'a.txt'), 'utf8')).toBe('needle\n');
  });
});
