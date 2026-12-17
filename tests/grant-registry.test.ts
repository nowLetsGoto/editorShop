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

  // 窗口销毁后必须回收它名下签发的所有授权，否则授权表会随多窗口会话持续增长。
  it('revokeByOwner 只回收指定窗口名下的授权', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'editor-grant-'));
    const firstFile = path.join(temporaryRoot, 'first.txt');
    const secondFile = path.join(temporaryRoot, 'second.txt');
    await writeFile(firstFile, 'first');
    await writeFile(secondFile, 'second');
    const registry = new GrantRegistry();

    const first = registry.grantForPath(firstFile, 'file', 1);
    const second = registry.grantForPath(secondFile, 'file', 2);
    registry.revokeByOwner(1);

    await expect(registry.assert(first.grantId, first.uri, 'read')).rejects.toThrow('授权不存在');
    await expect(registry.assert(second.grantId, second.uri, 'read')).resolves.toBeTruthy();
  });

  // 为什么测这个：Dock 拖放与对话框选择共用 grantForPath，签发的 write grant 必须既能写也能读，
  // 否则渲染层拿到拖放 grant 后的只读操作会被 assert 拒绝。
  it('grantForPath 为文件签发可写可读授权', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'editor-grant-'));
    const filePath = path.join(temporaryRoot, 'file.txt');
    await writeFile(filePath, 'data');
    const registry = new GrantRegistry();

    const { uri, grantId } = registry.grantForPath(filePath, 'file');
    expect(uri).toBe(filePath);
    expect(grantId).toEqual(expect.any(String));
    await expect(registry.assert(grantId, uri, 'write')).resolves.toMatchObject({ mode: 'write', kind: 'file' });
    await expect(registry.assert(grantId, uri, 'read')).resolves.toMatchObject({ mode: 'write', kind: 'file' });
  });

  // 为什么测这个：目录拖放走同一入口，assert 的越界校验以目录为根，读/写都要放行。
  it('grantForPath 为目录签发可写可读授权', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'editor-grant-'));
    await mkdir(path.join(temporaryRoot, 'nested'));
    const registry = new GrantRegistry();

    const { uri, grantId } = registry.grantForPath(temporaryRoot, 'directory');
    expect(uri).toBe(temporaryRoot);
    expect(grantId).toEqual(expect.any(String));
    await expect(registry.assert(grantId, uri, 'write')).resolves.toMatchObject({ mode: 'write', kind: 'directory' });
    await expect(registry.assert(grantId, uri, 'read')).resolves.toMatchObject({ mode: 'write', kind: 'directory' });
  });

  /**
   * 为什么测这个：Git 暂存/提交直接用「打开文件夹」时拿到的 grantId 校验 write，
   * 曾经多一层「向用户二次申请写入权限」的 IPC，而它签发的授权与打开时那张完全等价（同 root、同 mode）。
   * 这条用例固定住「一张打开时的授权就足够覆盖仓库根下的写操作与 .git」，
   * 防止有人再为写操作叠加一次无意义的授权申请。
   */
  it('打开文件夹签发的授权已覆盖仓库内的写操作与 .git 目录', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'editor-grant-'));
    await mkdir(path.join(temporaryRoot, '.git'));
    // assert 会用 realpath 解析父目录，因此暂存/提交的目标必须已存在于磁盘上——这正是真实场景。
    await mkdir(path.join(temporaryRoot, 'src'));
    const registry = new GrantRegistry();
    const { grantId } = registry.grantForPath(temporaryRoot, 'directory');

    // 暂存写索引、提交写 .git、撤回覆盖工作区文件——三种落点都由同一张授权放行。
    await expect(registry.assert(grantId, path.join(temporaryRoot, '.git', 'index'), 'write')).resolves.toBeTruthy();
    await expect(registry.assert(grantId, path.join(temporaryRoot, 'src', 'main.ts'), 'write')).resolves.toBeTruthy();
  });
});
