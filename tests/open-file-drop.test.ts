import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * DropOpenCoordinator 只负责 OS open-file 事件的采集与微批合并：
 * 用可变状态桥接 vi.mock('electron')，测试直接触发被捕获的 handler，不启动真实 app。
 */
const electronState = vi.hoisted(() => ({
  openFileHandler: undefined as ((event: { preventDefault: () => void }, filePath: string) => void) | undefined
}));

vi.mock('electron', () => ({
  app: {
    on: vi.fn((channel: string, handler: (event: { preventDefault: () => void }, filePath: string) => void) => {
      if (channel === 'open-file') electronState.openFileHandler = handler;
    })
  }
}));

import { DropOpenCoordinator } from '../loadFix/drop-open';

function deliverFile(filePath: string): { preventDefault: ReturnType<typeof vi.fn> } {
  const preventDefault = vi.fn();
  const handler = electronState.openFileHandler;
  if (!handler) throw new Error('open-file handler 未注册');
  handler({ preventDefault }, filePath);
  return { preventDefault };
}

async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 20));
}

beforeEach(() => {
  electronState.openFileHandler = undefined;
  vi.clearAllMocks();
});

describe('OS 拖放事件采集', () => {
  it('handler 调用 event.preventDefault()，阻止 macOS 继续默认打开流程', async () => {
    const coordinator = new DropOpenCoordinator();
    coordinator.registerEarly();
    const received = vi.fn();
    coordinator.start(received);

    const { preventDefault } = deliverFile('/tmp/a.txt');
    expect(preventDefault).toHaveBeenCalledTimes(1);
    await settle();
    expect(received).toHaveBeenCalledWith(['/tmp/a.txt']);
  });

  it('start 之前到达的冷启动事件只排队不丢失，start 后按顺序投递', async () => {
    const coordinator = new DropOpenCoordinator();
    coordinator.registerEarly();
    deliverFile('/tmp/first.txt');
    deliverFile('/tmp/second.txt');
    await settle();

    const received = vi.fn();
    coordinator.start(received);
    await settle();

    expect(received).toHaveBeenCalledTimes(1);
    expect(received).toHaveBeenCalledWith(['/tmp/first.txt', '/tmp/second.txt']);
  });

  it('同一 run loop 内连续触发的多个 open-file 合并为一批投递', async () => {
    const coordinator = new DropOpenCoordinator();
    coordinator.registerEarly();
    const received = vi.fn();
    coordinator.start(received);

    deliverFile('/tmp/a.txt');
    deliverFile('/tmp/b.txt');
    deliverFile('/tmp/c.txt');
    await settle();

    expect(received).toHaveBeenCalledTimes(1);
    expect(received).toHaveBeenCalledWith(['/tmp/a.txt', '/tmp/b.txt', '/tmp/c.txt']);
  });

  it('flush 期间新到达的事件进入下一批，不重复也不丢失', async () => {
    const coordinator = new DropOpenCoordinator();
    coordinator.registerEarly();
    let releaseFirst: (() => void) | undefined;
    const received = vi.fn((paths: string[]) => {
      if (paths[0] === '/tmp/a.txt') {
        return new Promise<void>((resolve) => { releaseFirst = resolve; });
      }
      return undefined;
    });
    coordinator.start(received);

    deliverFile('/tmp/a.txt');
    await settle();
    expect(received).toHaveBeenNthCalledWith(1, ['/tmp/a.txt']);

    // 第一批 handler 尚未完成时又来新事件：先进入新队列，由下一轮定时器单独投递。
    deliverFile('/tmp/b.txt');
    await settle();
    expect(received).toHaveBeenNthCalledWith(2, ['/tmp/b.txt']);
    releaseFirst?.();
  });

  it('handler 抛出/拒绝异常不会变成未处理 rejection', async () => {
    const coordinator = new DropOpenCoordinator();
    coordinator.registerEarly();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const received = vi.fn(async () => {
      throw new Error('router failed');
    });
    coordinator.start(received);

    deliverFile('/tmp/fail.txt');
    await settle();
    expect(errorSpy).toHaveBeenCalled();

    errorSpy.mockRestore();
  });
});
