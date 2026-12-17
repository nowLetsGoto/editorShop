import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow, WebContents } from 'electron';

vi.mock('electron', () => ({ app: { show: vi.fn(), focus: vi.fn() } }));

import { GrantRegistry } from '../loadFix/grants/grant-registry';
import { OpenRouter } from '../loadFix/open/open-router';
import { WindowManager } from '../loadFix/open/window-manager';
import type { OpenDroppedPayload } from '../shared/protocol';

function makeFakeWindow(id: number): {
  window: BrowserWindow;
  webContents: WebContents;
  send: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
} {
  const send = vi.fn();
  const on = vi.fn();
  const webContents = { id, send, isDestroyed: () => false } as unknown as WebContents;
  const window = {
    webContents,
    on,
    getBounds: () => ({ x: 80, y: 80, width: 900, height: 600 })
  } as unknown as BrowserWindow;
  return { window, webContents, send, on };
}

let temporaryRoot: string | undefined;

afterEach(async () => {
  if (temporaryRoot) {
    await rm(temporaryRoot, { recursive: true, force: true });
    temporaryRoot = undefined;
  }
});

describe('OpenRouter 多窗口路由集成链路', () => {
  it('一次传入两个文件夹：创建两个窗口，各自握手后收到自己的目录载荷与授权', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'multi-folder-'));
    const firstDir = path.join(temporaryRoot, 'project-a');
    const secondDir = path.join(temporaryRoot, 'project-b');
    await mkdir(firstDir);
    await mkdir(secondDir);

    const created: ReturnType<typeof makeFakeWindow>[] = [];
    let nextId = 1;
    const manager = new WindowManager(() => {
      const fake = makeFakeWindow(nextId);
      nextId += 1;
      created.push(fake);
      return fake.window;
    }, vi.fn());
    const grants = new GrantRegistry();
    const router = new OpenRouter({ grants, windows: manager });

    await router.handlePaths([firstDir, secondDir]);

    expect(created).toHaveLength(2);
    expect(created[0].send).not.toHaveBeenCalled();
    expect(created[1].send).not.toHaveBeenCalled();

    manager.markRendererReady(created[0].webContents);
    manager.markRendererReady(created[1].webContents);

    const payloads = created.map((fake) => fake.send.mock.calls[0][1] as OpenDroppedPayload);
    expect(payloads.map((payload) => payload.entries[0].uri)).toEqual([firstDir, secondDir]);
    expect(payloads.every((payload) => payload.entries[0].kind === 'directory')).toBe(true);
    for (const payload of payloads) {
      const entry = payload.entries[0];
      await expect(grants.assert(entry.grantId, entry.uri, 'write')).resolves.toMatchObject({ kind: 'directory' });
    }
    expect(manager.snapshot().map((window) => window.workspaceUri)).toEqual([firstDir, secondDir]);
  });

  it('已有空窗口时第一个文件夹复用空窗口、第二个新建窗口', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'multi-folder-'));
    const firstDir = path.join(temporaryRoot, 'project-a');
    const secondDir = path.join(temporaryRoot, 'project-b');
    await mkdir(firstDir);
    await mkdir(secondDir);

    const created: ReturnType<typeof makeFakeWindow>[] = [];
    let nextId = 1;
    const manager = new WindowManager(() => {
      const fake = makeFakeWindow(nextId);
      nextId += 1;
      created.push(fake);
      return fake.window;
    }, vi.fn());
    manager.ensureWindow();
    manager.markRendererReady(created[0].webContents);

    const router = new OpenRouter({ grants: new GrantRegistry(), windows: manager });
    await router.handlePaths([firstDir, secondDir]);

    expect(created).toHaveLength(2);
    expect(created[0].send).toHaveBeenCalledTimes(1);
    expect((created[0].send.mock.calls[0][1] as OpenDroppedPayload).entries[0].uri).toBe(firstDir);
    expect(created[1].send).not.toHaveBeenCalled();

    manager.markRendererReady(created[1].webContents);
    expect((created[1].send.mock.calls[0][1] as OpenDroppedPayload).entries[0].uri).toBe(secondDir);
  });

  it('已有工作区的窗口再打开新文件夹：新建窗口而不是替换原窗口', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'multi-folder-'));
    const firstDir = path.join(temporaryRoot, 'project-a');
    const secondDir = path.join(temporaryRoot, 'project-b');
    await mkdir(firstDir);
    await mkdir(secondDir);

    const created: ReturnType<typeof makeFakeWindow>[] = [];
    let nextId = 1;
    const manager = new WindowManager(() => {
      const fake = makeFakeWindow(nextId);
      nextId += 1;
      created.push(fake);
      return fake.window;
    }, vi.fn());
    const router = new OpenRouter({ grants: new GrantRegistry(), windows: manager });

    await router.handlePaths([firstDir]);
    expect(created).toHaveLength(1);
    manager.markRendererReady(created[0].webContents);

    await router.handlePaths([secondDir], 1);
    expect(created).toHaveLength(2);
    expect(created[0].send).toHaveBeenCalledTimes(1);
    expect(manager.snapshot().map((window) => window.workspaceUri)).toEqual([firstDir, secondDir]);
  });

  it('一次拖入多个文件：全部合并进同一载荷并逐个签发授权', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'multi-file-'));
    const files = ['a.ts', 'b.ts', 'c.ts'];
    for (const name of files) await writeFile(path.join(temporaryRoot, name), name);

    const fake = makeFakeWindow(1);
    const manager = new WindowManager(() => fake.window, vi.fn());
    manager.ensureWindow();
    manager.markRendererReady(fake.webContents);
    const grants = new GrantRegistry();
    const router = new OpenRouter({ grants, windows: manager });

    const paths = files.map((name) => path.join(temporaryRoot!, name));
    await router.handlePaths(paths);

    expect(fake.send).toHaveBeenCalledTimes(1);
    const payload = fake.send.mock.calls[0][1] as OpenDroppedPayload;
    expect(payload.entries.map((entry) => entry.uri)).toEqual(paths);
    expect(payload.ignoredCount).toBe(0);
    for (const entry of payload.entries) {
      await expect(grants.assert(entry.grantId, entry.uri, 'write')).resolves.toMatchObject({ kind: 'file' });
    }
  });

  it('路由签发的授权绑定目标窗口：窗口关闭后授权被回收', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'grant-owner-'));
    const filePath = path.join(temporaryRoot, 'a.ts');
    await writeFile(filePath, 'export {}');

    const fake = makeFakeWindow(1);
    const grants = new GrantRegistry();
    const manager = new WindowManager(() => fake.window, vi.fn(), (windowId) => grants.revokeByOwner(windowId));
    manager.ensureWindow();
    manager.markRendererReady(fake.webContents);
    const router = new OpenRouter({ grants, windows: manager });

    await router.handlePaths([filePath]);
    const entry = (fake.send.mock.calls[0][1] as OpenDroppedPayload).entries[0];
    await expect(grants.assert(entry.grantId, entry.uri, 'read')).resolves.toBeTruthy();

    const closedHandler = fake.on.mock.calls.find(([event]) => event === 'closed')?.[1] as () => void;
    closedHandler();
    await expect(grants.assert(entry.grantId, entry.uri, 'read')).rejects.toThrow('授权不存在');
  });

  it('重复路径去重、无效条目计入 ignoredCount 且只报给首批', async () => {
    temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'dedupe-'));
    const dirA = path.join(temporaryRoot, 'a');
    const dirB = path.join(temporaryRoot, 'b');
    await mkdir(dirA);
    await mkdir(dirB);
    const missing = path.join(temporaryRoot, 'gone');

    const created: ReturnType<typeof makeFakeWindow>[] = [];
    let nextId = 1;
    const manager = new WindowManager(() => {
      const fake = makeFakeWindow(nextId);
      nextId += 1;
      created.push(fake);
      return fake.window;
    }, vi.fn());
    const router = new OpenRouter({ grants: new GrantRegistry(), windows: manager });

    await router.handlePaths([dirA, dirA, missing, dirB]);
    expect(created).toHaveLength(2);
    manager.markRendererReady(created[0].webContents);
    manager.markRendererReady(created[1].webContents);

    const payloads = created.map((fake) => fake.send.mock.calls[0][1] as OpenDroppedPayload);
    expect(payloads.map((payload) => payload.entries[0].uri)).toEqual([dirA, dirB]);
    expect(payloads.map((payload) => payload.ignoredCount)).toEqual([1, 0]);
  });
});
