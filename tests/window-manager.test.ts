import { describe, expect, it, vi } from 'vitest';
import type { BrowserWindow, WebContents } from 'electron';
import type { OpenDroppedPayload } from '../shared/protocol';

vi.mock('electron', () => ({ app: { show: vi.fn(), focus: vi.fn() } }));

import { WindowManager } from '../loadFix/open/window-manager';

function makeFakeWindow(id: number, bounds = { x: 100, y: 100, width: 900, height: 600 }): {
  window: BrowserWindow;
  webContents: WebContents;
  send: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
} {
  const send = vi.fn();
  const webContents = { id, send, isDestroyed: () => false } as unknown as WebContents;
  const on = vi.fn();
  const window = {
    webContents,
    on,
    getBounds: () => bounds
  } as unknown as BrowserWindow;
  return { window, webContents, send, on };
}

const payloadFor = (uri: string, kind: 'file' | 'directory'): OpenDroppedPayload => ({
  entries: [{ uri, grantId: `grant-${uri}`, kind }],
  ignoredCount: 0
});

describe('WindowManager 窗口生命周期', () => {
  it('握手前载荷排队、握手后只发给对应窗口并置前', () => {
    const created: ReturnType<typeof makeFakeWindow>[] = [];
    let nextId = 1;
    const present = vi.fn();
    const manager = new WindowManager(() => {
      const fake = makeFakeWindow(nextId);
      nextId += 1;
      created.push(fake);
      return fake.window;
    }, present);

    const windowId = manager.createWindowWith(payloadFor('/proj', 'directory'));
    expect(created).toHaveLength(1);
    expect(created[0].send).not.toHaveBeenCalled();
    expect(present).not.toHaveBeenCalled();

    manager.markRendererReady(created[0].webContents);
    expect(created[0].send).toHaveBeenCalledWith('editor.openDropped', payloadFor('/proj', 'directory'));
    expect(present).toHaveBeenCalledWith(created[0].window);
    expect(windowId).toBe(1);
  });

  it('向已握手窗口投递会立即发送并置前，窗口不存在时返回 false', () => {
    const fake = makeFakeWindow(1);
    const present = vi.fn();
    const manager = new WindowManager(() => fake.window, present);
    manager.ensureWindow();
    manager.markRendererReady(fake.webContents);
    present.mockClear();

    expect(manager.deliver(1, payloadFor('/a.ts', 'file'))).toBe(true);
    expect(fake.send).toHaveBeenCalledWith('editor.openDropped', payloadFor('/a.ts', 'file'));
    expect(present).toHaveBeenCalledWith(fake.window);
    expect(manager.deliver(99, payloadFor('/b.ts', 'file'))).toBe(false);
  });

  it('新窗口相对锚点窗口级联偏移 24px', () => {
    const positions: Array<{ x: number; y: number } | undefined> = [];
    const created: ReturnType<typeof makeFakeWindow>[] = [];
    let nextId = 1;
    const manager = new WindowManager((position) => {
      positions.push(position);
      const fake = makeFakeWindow(nextId, { x: position?.x ?? 100, y: position?.y ?? 100, width: 900, height: 600 });
      nextId += 1;
      created.push(fake);
      return fake.window;
    }, vi.fn());

    manager.ensureWindow();
    manager.createWindowWith();
    expect(positions[0]).toBeUndefined();
    expect(positions[1]).toEqual({ x: 124, y: 124 });
  });

  it('窗口关闭后从快照移除，聚焦窗口切到剩余最后一个', () => {
    const created: ReturnType<typeof makeFakeWindow>[] = [];
    let nextId = 1;
    const manager = new WindowManager(() => {
      const fake = makeFakeWindow(nextId);
      nextId += 1;
      created.push(fake);
      return fake.window;
    }, vi.fn());

    manager.ensureWindow();
    manager.createWindowWith();
    const closedHandler = created[1].on.mock.calls.find(([event]) => event === 'closed')?.[1] as () => void;
    closedHandler?.();

    expect(manager.snapshot().map((window) => window.id)).toEqual([1]);
    expect(manager.focusedId).toBe(1);
  });

  it('窗口关闭回调带上被关闭窗口的 id，供上层回收该窗口签发的授权', () => {
    const created: ReturnType<typeof makeFakeWindow>[] = [];
    const onClosed = vi.fn();
    let nextId = 1;
    const manager = new WindowManager(() => {
      const fake = makeFakeWindow(nextId);
      nextId += 1;
      created.push(fake);
      return fake.window;
    }, vi.fn(), onClosed);
    manager.ensureWindow();
    const closedHandler = created[0].on.mock.calls.find(([event]) => event === 'closed')?.[1] as () => void;
    closedHandler?.();

    expect(onClosed).toHaveBeenCalledWith(1);
  });

  it('resolveWindow 复用存活窗口，窗口不存在时新建空窗口', () => {
    const created: ReturnType<typeof makeFakeWindow>[] = [];
    let nextId = 1;
    const manager = new WindowManager(() => {
      const fake = makeFakeWindow(nextId);
      nextId += 1;
      created.push(fake);
      return fake.window;
    }, vi.fn());

    const first = manager.resolveWindow();
    const second = manager.resolveWindow(first);
    const third = manager.resolveWindow(99);

    expect(created).toHaveLength(2);
    expect(second).toBe(first);
    expect(third).toBe(2);
  });

  it('目录载荷会让窗口立刻不再是空窗口；工作区上报更新快照', () => {
    const first = makeFakeWindow(1);
    const second = makeFakeWindow(2);
    let createdCount = 0;
    const manager = new WindowManager(() => {
      createdCount += 1;
      return createdCount === 1 ? first.window : second.window;
    }, vi.fn());
    manager.ensureWindow();
    expect(manager.snapshot()[0]).toMatchObject({ id: 1, isEmpty: true });

    manager.createWindowWith(payloadFor('/proj', 'directory'));
    expect(manager.snapshot().find((window) => window.id === 2)).toMatchObject({
      id: 2,
      isEmpty: false,
      workspaceUri: '/proj'
    });

    manager.setWorkspace(first.webContents, '/folder');
    expect(manager.recordForSender(first.webContents)?.workspaceUri).toBe('/folder');
  });
});
