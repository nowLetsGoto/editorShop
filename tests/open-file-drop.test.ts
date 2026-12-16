import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BrowserWindow, WebContents } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenDroppedPayload } from '../shared/protocol';

/**
 * 用可变状态桥接 vi.mock('electron') 与每个用例：
 * - openFileHandler 捕获 registerEarly() 传入 app.on('open-file', handler) 的 handler，
 *   测试直接调用它来模拟 macOS 系统投递（不启动真实 app）。
 * - windows 控制 BrowserWindow.getAllWindows() 的返回值，用来模拟「窗口全关但应用驻留」。
 * - window 是伪窗口，只记录「置前」动作（show / focus / restore），用来验证投递前一定把界面抬起来。
 */
const electronState = vi.hoisted(() => {
  const window = {
    isMinimized: vi.fn(() => false),
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn()
  };
  return {
    openFileHandler: undefined as ((event: { preventDefault: () => void }, filePath: string) => void) | undefined,
    windows: [] as unknown[],
    window,
    fromWebContents: vi.fn(() => window as unknown),
    appShow: vi.fn(),
    appFocus: vi.fn()
  };
});

/** presentWindow 会调 app.show / app.focus；单独取别名，让断言读起来更直接。 */
const appMock = { show: electronState.appShow, focus: electronState.appFocus };

vi.mock('electron', () => ({
  app: {
    on: vi.fn((channel: string, handler: (event: { preventDefault: () => void }, filePath: string) => void) => {
      if (channel === 'open-file') electronState.openFileHandler = handler;
    }),
    show: electronState.appShow,
    focus: electronState.appFocus
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => electronState.windows),
    fromWebContents: electronState.fromWebContents
  }
}));

// 只 import 类本身，绝不 import main.ts（那会触发真实 app.whenReady 与整套 IPC 注册）。
import { DropOpenCoordinator } from '../loadFix/drop-open';
import { GrantRegistry } from '../loadFix/grants/grant-registry';

/** 模拟渲染层 WebContents；isDestroyed 可随用例演进而翻转，用来探测「发送前二次检查」。 */
function makeSender(isDestroyed = false): { send: ReturnType<typeof vi.fn>; isDestroyed: () => boolean } {
  return { send: vi.fn(), isDestroyed: () => isDestroyed };
}

/** 直接调用被捕获的 open-file handler，模拟系统投递一个条目。 */
function deliverFile(filePath: string): { preventDefault: ReturnType<typeof vi.fn> } {
  const preventDefault = vi.fn();
  const handler = electronState.openFileHandler;
  if (!handler) throw new Error('open-file handler 未注册');
  handler({ preventDefault }, filePath);
  return { preventDefault };
}

/** 等待 scheduleFlush 的 setTimeout(0) 与 flush 内 await fs.stat 的真实 I/O 都跑完。 */
async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 50));
}

/** 正向用例轮询等待 send 次数达标，避免 fs.stat 快慢造成偶发误判。 */
async function waitForCalls(send: { mock: { calls: unknown[][] } }, count: number): Promise<void> {
  const deadline = Date.now() + 2000;
  while (send.mock.calls.length < count && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
  }
}

let temporaryRoot: string;
let coordinator: DropOpenCoordinator;
let grants: GrantRegistry;
let ensureWindow: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'drop-open-'));
  electronState.openFileHandler = undefined;
  electronState.windows = [electronState.window]; // 默认有一个窗口，个别用例再改成 []
  vi.clearAllMocks();
  electronState.fromWebContents.mockReturnValue(electronState.window as unknown);
  coordinator = new DropOpenCoordinator();
  coordinator.registerEarly();
  grants = new GrantRegistry();
  // 模拟 main.ts 的 ensureWindow：补窗后 getAllWindows 应能看到新窗口，
  // 否则下一轮 flush 会重复补窗（真实实现也不会）。返回值是窗口本身，补窗后要能置前。
  ensureWindow = vi.fn(() => {
    electronState.windows = [electronState.window];
    return electronState.window as unknown as BrowserWindow;
  });
});

afterEach(async () => {
  await rm(temporaryRoot, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('冷启动时序', () => {
  it('事件早于握手时只入队不 send，markRendererReady 后恰好 send 一次且载荷齐全', async () => {
    // 为什么测这个：守护「open-file 早于 rendererReady 必须缓存」这条冷启动生命线。
    // 系统事件在 attach/握手之前到达时既不丢也不提前 send，握手后一次性投递。
    const filePath = path.join(temporaryRoot, 'cold.txt');
    await writeFile(filePath, 'cold');

    // 此时尚未 attach（grants 为空）→ flush 首行直接返回，路径留在队列。
    deliverFile(filePath);
    await settle();

    const sender = makeSender();
    expect(sender.send).not.toHaveBeenCalled();

    coordinator.attach(grants, ensureWindow);
    coordinator.markRendererReady(sender as unknown as WebContents);
    await waitForCalls(sender.send, 1);

    expect(sender.send).toHaveBeenCalledTimes(1);
    const [channel, payload] = sender.send.mock.calls[0] as [string, OpenDroppedPayload];
    expect(channel).toBe('editor.openDropped');
    expect(payload).toMatchObject({ uri: filePath, kind: 'file', ignoredCount: 0 });
    expect(payload.grantId).toEqual(expect.any(String));
    expect(payload.grantId.length).toBeGreaterThan(0);

    // 签发的是 write grant：assert(grantId, uri, 'write') 必须通过。
    await expect(grants.assert(payload.grantId, filePath, 'write')).resolves.toMatchObject({
      root: path.resolve(filePath),
      mode: 'write',
      kind: 'file'
    });
  });
});

describe('条目类型判定', () => {
  it('拖到目录 kind=directory，拖到普通文件 kind=file', async () => {
    // 为什么测这个：守护 fs.stat 的 isFile / isDirectory 分支——渲染层据此分流到目录树或文档打开。
    coordinator.attach(grants, ensureWindow);
    const sender = makeSender();
    coordinator.markRendererReady(sender as unknown as WebContents);

    const dirPath = path.join(temporaryRoot, 'folder');
    await mkdir(dirPath);
    deliverFile(dirPath);
    await waitForCalls(sender.send, 1);
    expect((sender.send.mock.calls[0] as [string, OpenDroppedPayload])[1].kind).toBe('directory');

    const filePath = path.join(temporaryRoot, 'note.txt');
    await writeFile(filePath, 'note');
    deliverFile(filePath);
    await waitForCalls(sender.send, 2);
    expect((sender.send.mock.calls[1] as [string, OpenDroppedPayload])[1].kind).toBe('file');
  });
});

describe('批量拖放（单根模型）', () => {
  it('一次拖 3 个有效文件只 send 1 条，ignoredCount=2，且只对第一个建授权', async () => {
    // 为什么测这个：守护「N 次 open-file 合并成 1 次投递、只给首个有效项建 grant」的设计决策；
    // 同轮多次投递必须被 scheduleFlush 的微批合成一次，后续条目计入 ignoredCount。
    coordinator.attach(grants, ensureWindow);
    const grantSpy = vi.spyOn(grants, 'grantForPath');
    const sender = makeSender();
    coordinator.markRendererReady(sender as unknown as WebContents);

    const paths: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const filePath = path.join(temporaryRoot, `multi-${i}.txt`);
      await writeFile(filePath, `data-${i}`);
      paths.push(filePath);
    }
    // 同一 run loop 内连续投递，模拟一次拖放触发的 N 次 open-file（不在中间 await 以免 timer 先跑）。
    for (const filePath of paths) deliverFile(filePath);
    await settle();

    expect(sender.send).toHaveBeenCalledTimes(1);
    const payload = (sender.send.mock.calls[0] as [string, OpenDroppedPayload])[1];
    expect(payload.uri).toBe(paths[0]);
    expect(payload.kind).toBe('file');
    expect(payload.ignoredCount).toBe(2);
    expect(grantSpy).toHaveBeenCalledTimes(1);
    expect(grantSpy).toHaveBeenCalledWith(paths[0], 'file');
  });
});

describe('系统事件默认行为', () => {
  it('handler 调用 event.preventDefault()，阻止 macOS 继续默认打开流程', async () => {
    // 为什么测这个：不 preventDefault 会让系统继续默认流程，可能重复派发甚至弹系统提示。
    coordinator.attach(grants, ensureWindow);
    coordinator.markRendererReady(makeSender() as unknown as WebContents);
    const filePath = path.join(temporaryRoot, 'prevent.txt');
    await writeFile(filePath, 'x');

    const { preventDefault } = deliverFile(filePath);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    await settle();
  });
});

describe('无效条目处理', () => {
  it('全部无效（不存在 + FIFO）时完全不 send、不建 grant、不抛错', async () => {
    // 为什么测这个：守护 stat 失败与「既非文件也非目录」两条忽略分支——
    // 单条异常只能被吞掉并计数，不能阻断整批更不能冒到系统事件回调顶层。
    coordinator.attach(grants, ensureWindow);
    const grantSpy = vi.spyOn(grants, 'grantForPath');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sender = makeSender();
    coordinator.markRendererReady(sender as unknown as WebContents);

    const missing = path.join(temporaryRoot, 'gone.txt');
    const fifo = path.join(temporaryRoot, 'pipe');
    execFileSync('mkfifo', [fifo]); // isFile()=false 且 isDirectory()=false → kind=null
    deliverFile(missing);
    deliverFile(fifo);
    await settle();

    expect(sender.send).not.toHaveBeenCalled();
    expect(grantSpy).not.toHaveBeenCalled();
    // stat 失败的条目会 console.error 记录，但没有任何异常抛出到测试。
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('混在有效条目中的无效路径计入 ignoredCount，但不建多余授权', async () => {
    // 为什么测这个：守护「单条 stat 失败只跳过这一条」——同批其他有效路径仍要照常投递。
    coordinator.attach(grants, ensureWindow);
    const grantSpy = vi.spyOn(grants, 'grantForPath');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const sender = makeSender();
    coordinator.markRendererReady(sender as unknown as WebContents);

    const valid = path.join(temporaryRoot, 'valid.txt');
    await writeFile(valid, 'ok');
    const missing = path.join(temporaryRoot, 'missing.txt');
    const fifo = path.join(temporaryRoot, 'pipe2');
    execFileSync('mkfifo', [fifo]);

    deliverFile(valid);
    deliverFile(missing);
    deliverFile(fifo);
    await settle();

    expect(sender.send).toHaveBeenCalledTimes(1);
    const payload = (sender.send.mock.calls[0] as [string, OpenDroppedPayload])[1];
    expect(payload.uri).toBe(valid);
    expect(payload.ignoredCount).toBe(2);
    expect(grantSpy).toHaveBeenCalledTimes(1);
    expect(grantSpy).toHaveBeenCalledWith(valid, 'file');
  });
});

describe('投递前置前窗口', () => {
  it('send 之前一定 show + focus，先 focus 窗口再激活应用', async () => {
    // 为什么测这个：拖放常发生在应用被 Cmd+H 隐藏、最小化或被别的窗口压住时。
    // 只把文件推给渲染层而不抬窗口，用户看到的就是「拖了没反应」，还得再点一次 Dock 图标。
    coordinator.attach(grants, ensureWindow);
    const sender = makeSender();
    coordinator.markRendererReady(sender as unknown as WebContents);
    // markRendererReady 会立刻 flush 一次（队列为空，啥也不做），这里只关心下面这次投递的先后。
    electronState.window.isMinimized.mockReturnValue(true);

    const filePath = path.join(temporaryRoot, 'present.txt');
    await writeFile(filePath, 'x');
    deliverFile(filePath);
    await waitForCalls(sender.send, 1);

    // 每个动作都必须真的执行过：隐藏的应用要 app.show，最小化的窗口要 restore。
    expect(appMock.show).toHaveBeenCalled();
    expect(electronState.window.restore).toHaveBeenCalledTimes(1);
    expect(electronState.window.show).toHaveBeenCalled();
    expect(electronState.window.focus).toHaveBeenCalled();
    expect(appMock.focus).toHaveBeenCalledWith({ steal: true });

    // 顺序是语义的一部分：python 式地按调用序号校验，保证「先抬窗口、后推数据」。
    const windowOrder = electronState.window.show.mock.invocationCallOrder[0];
    expect(windowOrder).toBeLessThan(sender.send.mock.invocationCallOrder[0]);
  });

  it('应用未被隐藏/最小化时也照常置前（多调一次 show 是无害空操作）', async () => {
    // 为什么测这个：presentWindow 故意不判断 isVisible，避免「状态判断漏了一种」导致窗口不上前。
    coordinator.attach(grants, ensureWindow);
    const sender = makeSender();
    coordinator.markRendererReady(sender as unknown as WebContents);

    const filePath = path.join(temporaryRoot, 'plain.txt');
    await writeFile(filePath, 'x');
    deliverFile(filePath);
    await waitForCalls(sender.send, 1);

    expect(electronState.window.isMinimized).toHaveBeenCalled();
    expect(electronState.window.restore).not.toHaveBeenCalled();
    expect(electronState.window.focus).toHaveBeenCalled();
  });
});

describe('窗口全关补窗', () => {
  it('无窗口时先 ensureWindow 再检查 sender；本轮不 send 且队列保留，新握手后投递一次', async () => {
    // 为什么测这个：守护「补窗口必须在 sender 检查之前」的时序决策。
    // 窗口全关时旧 sender 已销毁，必须先补窗让渲染层重新握手；队列不能丢，也不能重复建 grant。
    electronState.windows = [];
    const grantSpy = vi.spyOn(grants, 'grantForPath');
    coordinator.attach(grants, ensureWindow);

    const filePath = path.join(temporaryRoot, 'closed.txt');
    await writeFile(filePath, 'x');
    deliverFile(filePath);

    // 旧窗口的 sender 已销毁：flush 先补窗，随后在 sender 检查处返回，路径留在队列。
    const oldSender = makeSender(true);
    coordinator.markRendererReady(oldSender as unknown as WebContents);
    await settle();

    expect(ensureWindow).toHaveBeenCalledTimes(1);
    expect(oldSender.send).not.toHaveBeenCalled();
    expect(grantSpy).not.toHaveBeenCalled();

    // 新窗口加载完成，渲染层重新握手。
    const newSender = makeSender();
    coordinator.markRendererReady(newSender as unknown as WebContents);
    await waitForCalls(newSender.send, 1);

    const payload = (newSender.send.mock.calls[0] as [string, OpenDroppedPayload])[1];
    expect(payload.uri).toBe(filePath);
    expect(grantSpy).toHaveBeenCalledTimes(1); // 不重复建 grant
    expect(ensureWindow).toHaveBeenCalledTimes(1); // 第二轮窗口已存在，不再补窗
  });
});

describe('批次边界', () => {
  it('flush 期间新到的事件进入新队列，不被上一批吞掉', async () => {
    // 为什么测这个：守护 flush 开头「先取走 pending」的决定——
    // 取走之后才 await fs.stat，期间到达的 open-file 必须落进新队列，由下一轮 timer 处理。
    coordinator.attach(grants, ensureWindow);
    const sender = makeSender();
    const first = path.join(temporaryRoot, 'first.txt');
    const second = path.join(temporaryRoot, 'second.txt');
    await writeFile(first, '1');
    await writeFile(second, '2');

    deliverFile(first); // 入队并排 timer（下面会被清掉）
    // markRendererReady 同步跑到 await fs.stat(first) 处挂起；此时队列已被取走置空。
    coordinator.markRendererReady(sender as unknown as WebContents);
    deliverFile(second); // 这条进入新队列，不属于上一批

    await waitForCalls(sender.send, 2);
    await settle();

    expect(sender.send).toHaveBeenCalledTimes(2);
    const uris = sender.send.mock.calls.map((call) => (call as [string, OpenDroppedPayload])[1].uri);
    expect(uris).toHaveLength(2);
    expect(uris).toContain(first);
    expect(uris).toContain(second);
  });

  it('stat 期间 sender 被销毁时，发送前二次检查拦住 IPC', async () => {
    // 为什么测这个：守护发送前的第二次 isDestroyed 检查——
    // stat 是异步的，期间窗口可能已关，不能对已释放的 WebContents 发消息。
    coordinator.attach(grants, ensureWindow);
    const filePath = path.join(temporaryRoot, 'destroyed.txt');
    await writeFile(filePath, 'x');

    let destroyed = false;
    const sender = { send: vi.fn(), isDestroyed: () => destroyed };
    deliverFile(filePath); // 入队并排 timer
    coordinator.markRendererReady(sender as unknown as WebContents); // 同步跑过首个 sender 检查，挂在 await fs.stat
    destroyed = true; // stat 期间窗口被关闭
    await settle();

    expect(sender.send).not.toHaveBeenCalled();
  });
});
