import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DebugService } from '../loadFix/debug/debug-service';

// 最小 DAP 适配器：握手后发一条 output 再 terminated，用来验证会话生命周期。
const ADAPTER_SOURCE = `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: request.command, body: {} });
  if (request.command === 'initialize') send({ seq: 2, type: 'event', event: 'initialized' });
  if (request.command === 'configurationDone') {
    setTimeout(() => {
      send({ seq: 3, type: 'event', event: 'output', body: { category: 'stdout', output: 'hello from adapter\\n' } });
      send({ seq: 4, type: 'event', event: 'terminated' });
      setTimeout(() => process.exit(0), 30);
    }, 10);
  }
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
    if (headerEnd < 0) return;
    const length = Number(/Content-Length: (\\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1]);
    if (buffer.length < headerEnd + 4 + length) return;
    const body = JSON.parse(buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(body);
  }
});
`;

// 第二个假适配器：configurationDone 之后发一条带 threadId 的 stopped，用来验证断点暂停。
const STOPPED_ADAPTER_SOURCE = `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: request.command, body: {} });
  if (request.command === 'initialize') send({ seq: 2, type: 'event', event: 'initialized' });
  if (request.command === 'configurationDone') {
    setTimeout(() => {
      send({ seq: 3, type: 'event', event: 'stopped', body: { reason: 'breakpoint', threadId: 7 } });
    }, 10);
  }
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
    if (headerEnd < 0) return;
    const length = Number(/Content-Length: (\\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1]);
    if (buffer.length < headerEnd + 4 + length) return;
    const body = JSON.parse(buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(body);
  }
});
`;

// 第三个假适配器：收到 launch 就立刻发 stopped（早于 configurationDone），
// 用来验证握手期间的事件不会被丢掉、且一定排在 started 之后。
const EARLY_STOPPED_ADAPTER_SOURCE = `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: request.command, body: {} });
  if (request.command === 'initialize') send({ seq: 2, type: 'event', event: 'initialized' });
  if (request.command === 'launch') send({ seq: 3, type: 'event', event: 'stopped', body: { reason: 'entry', threadId: 3 } });
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
    if (headerEnd < 0) return;
    const length = Number(/Content-Length: (\\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1]);
    if (buffer.length < headerEnd + 4 + length) return;
    const body = JSON.parse(buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(body);
  }
});
`;

// 第四个假适配器：握手期间就 exited + terminated，用来验证 terminatedBeforeStart 的收尾。
const EARLY_TERMINATED_ADAPTER_SOURCE = `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: request.command, body: {} });
  if (request.command === 'initialize') send({ seq: 2, type: 'event', event: 'initialized' });
  if (request.command === 'launch') {
    send({ seq: 3, type: 'event', event: 'stopped', body: { reason: 'entry', threadId: 5 } });
    send({ seq: 4, type: 'event', event: 'exited', body: { exitCode: 0 } });
    send({ seq: 5, type: 'event', event: 'terminated' });
  }
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
    if (headerEnd < 0) return;
    const length = Number(/Content-Length: (\\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1]);
    if (buffer.length < headerEnd + 4 + length) return;
    const body = JSON.parse(buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(body);
  }
});
`;

// 第五个假适配器：握手期间刷 120 条 output，用来验证缓存上限（只保留最早的 100 条）。
const FLOOD_ADAPTER_SOURCE = `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: request.command, body: {} });
  if (request.command === 'initialize') send({ seq: 2, type: 'event', event: 'initialized' });
  if (request.command === 'launch') {
    for (let index = 0; index < 120; index += 1) {
      send({ seq: 10 + index, type: 'event', event: 'output', body: { category: 'stdout', output: 'output-' + index } });
    }
  }
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
    if (headerEnd < 0) return;
    const length = Number(/Content-Length: (\\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1]);
    if (buffer.length < headerEnd + 4 + length) return;
    const body = JSON.parse(buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(body);
  }
});
`;

// 第六个假适配器：握手完成后进程直接退出，一条 exited/terminated 都不发（模拟崩溃）。
const CRASH_ADAPTER_SOURCE = `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: request.command, body: {} });
  if (request.command === 'initialize') send({ seq: 2, type: 'event', event: 'initialized' });
  if (request.command === 'configurationDone') setTimeout(() => process.exit(1), 10);
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
    if (headerEnd < 0) return;
    const length = Number(/Content-Length: (\\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1]);
    if (buffer.length < headerEnd + 4 + length) return;
    const body = JSON.parse(buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(body);
  }
});
`;

const services: DebugService[] = [];

// 安静适配器：只回响应、不发事件、也不退出，用来观察我们主动收尾时的行为。
const QUIET_ADAPTER_SOURCE = `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: request.command, body: {} });
  if (request.command === 'initialize') send({ seq: 2, type: 'event', event: 'initialized' });
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
    if (headerEnd < 0) return;
    const length = Number(/Content-Length: (\\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1]);
    if (buffer.length < headerEnd + 4 + length) return;
    const body = JSON.parse(buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(body);
  }
});
`;

// 线程号不合法的适配器：stopped 依次带 0 / 负数 / 小数，用来验证主进程侧的收窄。
const BAD_THREAD_ADAPTER_SOURCE = `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: request.command, body: {} });
  if (request.command === 'initialize') send({ seq: 2, type: 'event', event: 'initialized' });
  if (request.command === 'configurationDone') {
    setTimeout(() => {
      send({ seq: 3, type: 'event', event: 'stopped', body: { reason: 'breakpoint', threadId: 0 } });
      send({ seq: 4, type: 'event', event: 'stopped', body: { reason: 'step', threadId: -2 } });
      send({ seq: 5, type: 'event', event: 'stopped', body: { reason: 'step', threadId: 1.5 } });
    }, 10);
  }
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
    if (headerEnd < 0) return;
    const length = Number(/Content-Length: (\\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1]);
    if (buffer.length < headerEnd + 4 + length) return;
    const body = JSON.parse(buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(body);
  }
});
`;
// 第七个假适配器：发完 initialized 就退出，且不回 configurationDone。
// 这正好复现「launch 的 promise 在挂上 catch 之前就被拒绝」的窗口：挂晚了会变成 unhandled rejection。
const EXIT_AFTER_INITIALIZED_ADAPTER_SOURCE = `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  if (request.command !== 'initialize') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: 'initialize', body: {} });
  setTimeout(() => process.exit(1), 10);
};
process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf('\\r\\n\\r\\n');
    if (headerEnd < 0) return;
    const length = Number(/Content-Length: (\\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1]);
    if (buffer.length < headerEnd + 4 + length) return;
    const body = JSON.parse(buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString());
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(body);
  }
});
`;

const createService = (): DebugService => {
  const service = new DebugService();
  services.push(service);
  return service;
};

const writeAdapter = (source = ADAPTER_SOURCE): string => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dap-'));
  const file = path.join(dir, 'adapter.cjs');
  writeFileSync(file, source);
  return file;
};

// 等某个条件成立：涉及子进程的用例不能靠「睡固定毫秒」，否则机器繁忙时必然假失败。
const waitFor = async (condition: () => boolean, timeoutMs: number, label: string): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`等待超时：${label}`);
};

afterEach(() => {
  for (const service of services.splice(0)) service.disposeAll();
});

describe('调试会话', () => {
  it('完成握手后转发 output 并在 terminated 时结束会话', async () => {
    const service = createService();
    const events: string[] = [];
    service.onEvent((event) => events.push(event.kind === 'output' ? `output:${event.text.trim()}` : event.kind));

    const session = await service.start({
      type: 'fake',
      name: '假调试',
      request: 'launch',
      configuration: {},
      adapter: { command: process.execPath, args: [writeAdapter()] }
    });

    expect(session.id).toBe('debug:1');
    expect(events).toEqual(['started']);

    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(events).toEqual(['started', 'output:hello from adapter', 'terminated']);
  });

  it('stopped 事件带上适配器给的 threadId，渲染层据此直接取调用栈', async () => {
    const service = createService();
    const stopped: Array<{ reason: string; threadId?: number }> = [];
    service.onEvent((event) => {
      if (event.kind === 'stopped') stopped.push({ reason: event.reason, threadId: event.threadId });
    });

    await service.start({
      type: 'fake',
      name: '断点调试',
      request: 'launch',
      configuration: {},
      adapter: { command: process.execPath, args: [writeAdapter(STOPPED_ADAPTER_SOURCE)] }
    });

    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(stopped).toEqual([{ reason: 'breakpoint', threadId: 7 }]);
  });

  it('握手期间就发 stopped 时，started 先到且暂停事件不被丢掉', async () => {
    const service = createService();
    const events: string[] = [];
    service.onEvent((event) => {
      if (event.kind === 'started') events.push('started');
      if (event.kind === 'stopped') events.push(`stopped:${event.reason}:${event.threadId}`);
    });

    await service.start({
      type: 'fake',
      name: '入口断点',
      request: 'launch',
      configuration: {},
      adapter: { command: process.execPath, args: [writeAdapter(EARLY_STOPPED_ADAPTER_SOURCE)] }
    });

    await new Promise((resolve) => setTimeout(resolve, 300));
    // started 必须排在 stopped 之前：渲染层靠它建立会话，顺序反了这次暂停就会被丢弃。
    expect(events).toEqual(['started', 'stopped:entry:3']);
  });

  it('适配器命令不存在时启动失败，不会留下会话', async () => {
    const service = createService();

    await expect(service.start({
      type: 'fake',
      name: '坏适配器',
      request: 'launch',
      configuration: {},
      adapter: { command: '/nonexistent/adapter', args: [] }
    })).rejects.toThrow();

    // 会话表已清空：再请求同一个 id 会报「不存在」。
    await expect(service.request('debug:1', 'threads')).rejects.toThrow('调试会话不存在');
  });

  it('握手期间就退出：started 先补发、terminated 只发一次、会话不残留', async () => {
    const service = createService();
    const events: string[] = [];
    service.onEvent((event) => {
      if (event.kind === 'started') events.push('started');
      if (event.kind === 'stopped') events.push(`stopped:${event.reason}:${event.threadId}`);
      if (event.kind === 'terminated') events.push('terminated');
    });

    const session = await service.start({
      type: 'fake',
      name: '握手即退出',
      request: 'launch',
      configuration: {},
      adapter: { command: process.execPath, args: [writeAdapter(EARLY_TERMINATED_ADAPTER_SOURCE)] }
    });

    await new Promise((resolve) => setTimeout(resolve, 300));
    // exited 与 terminated 都到了：只收尾一次，且 started 仍排在 stopped/terminated 之前。
    expect(events).toEqual(['started', 'stopped:entry:5', 'terminated']);
    // 会话已被收走，不会留下一个「看起来还在跑」的壳。
    await expect(service.request(session.id, 'threads')).rejects.toThrow('调试会话不存在');
    await expect(service.stop(session.id)).resolves.toBeUndefined();
  });

  it('握手期间的事件超过 100 条时只保留最早的一批', async () => {
    const service = createService();
    const outputs: string[] = [];
    service.onEvent((event) => {
      if (event.kind === 'output') outputs.push(event.text);
    });

    await service.start({
      type: 'fake',
      name: '刷屏适配器',
      request: 'launch',
      configuration: {},
      adapter: { command: process.execPath, args: [writeAdapter(FLOOD_ADAPTER_SOURCE)] }
    });

    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(outputs).toHaveLength(100);
    expect(outputs[0]).toBe('output-0');
    expect(outputs.at(-1)).toBe('output-99');
  });

  it('适配器崩溃且没发 terminated 时，进程退出即收尾、请求立刻失败', async () => {
    const service = createService();
    const events: string[] = [];
    const marks: Record<string, number> = {};
    service.onEvent((event) => {
      events.push(event.kind);
      marks[event.kind] = Date.now();
    });

    const session = await service.start({
      type: 'fake',
      name: '崩溃适配器',
      request: 'launch',
      configuration: {},
      adapter: { command: process.execPath, args: [writeAdapter(CRASH_ADAPTER_SOURCE)] }
    });

    // 等 terminated 到达，而不是睡固定时长：崩溃收尾靠的是子进程退出事件，
    // 「几十毫秒内必到」的假设在机器繁忙时会假失败（并发跑 tsc 时实测到过一次）。
    await waitFor(() => events.includes('terminated'), 5_000, '进程退出后收尾');
    // 进程退出兜底收尾：不发 terminated 也不能让会话停在「运行中」。
    expect(events).toEqual(['started', 'terminated']);
    // 关键是不等 15s 超时：5s 上限既表达「很快收尾」，又不依赖机器速度。
    expect(marks.terminated - marks.started).toBeLessThan(5_000);
    // 会话已收走，请求立即失败（不会等满 DAP 的 15s 超时）。
    const begin = Date.now();
    await expect(service.request(session.id, 'threads')).rejects.toThrow('调试会话不存在');
    expect(Date.now() - begin).toBeLessThan(1_000);
    await expect(service.stop(session.id)).resolves.toBeUndefined();
  });

  it('适配器发完 initialized 就崩溃时，start 里的 launch 承诺不会变成未处理拒绝', async () => {
    const service = createService();
    const events: string[] = [];
    service.onEvent((event) => events.push(event.kind));

    const session = await service.start({
      type: 'fake',
      name: '握手崩溃',
      request: 'launch',
      configuration: {},
      adapter: { command: process.execPath, args: [writeAdapter(EXIT_AFTER_INITIALIZED_ADAPTER_SOURCE)] }
    });

    await waitFor(() => events.includes('terminated'), 5_000, '握手期间崩溃后收尾');
    // launch 在等 initialized 的窗口里就被拒绝：catch 挂晚了，这次运行会以 unhandled rejection 失败。
    expect(events).toEqual(['started', 'terminated']);
    await expect(service.request(session.id, 'threads')).rejects.toThrow('调试会话不存在');
  });

  it('停止不存在的会话是幂等的，不抛错也不发事件', async () => {
    const service = createService();
    const events: string[] = [];
    service.onEvent((event) => events.push(event.kind));

    await expect(service.stop('debug:999')).resolves.toBeUndefined();
    expect(events).toEqual([]);
  });

  it('主动 stop 只发一条 terminated（自己 kill 的进程不再触发退出收尾）', async () => {
    const service = createService();
    const events: string[] = [];
    service.onEvent((event) => events.push(event.kind));

    await service.start({
      type: 'fake',
      name: '安静适配器',
      request: 'launch',
      configuration: {},
      adapter: { command: process.execPath, args: [writeAdapter(QUIET_ADAPTER_SOURCE)] }
    });

    await service.stop('debug:1');
    expect(events).toEqual(['started', 'terminated']);

    // kill 之后子进程还会发 exit：那是我们主动关的，不能再补一条 terminated。
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(events.filter((kind) => kind === 'terminated')).toHaveLength(1);
  });

  it('stopped 的 threadId 只接受正安全整数，非法值一律不带（渲染层退回 threads）', async () => {
    const service = createService();
    const threadIds: Array<number | undefined> = [];
    service.onEvent((event) => {
      if (event.kind === 'stopped') threadIds.push(event.threadId);
    });

    await service.start({
      type: 'fake',
      name: '坏线程号',
      request: 'launch',
      configuration: {},
      adapter: { command: process.execPath, args: [writeAdapter(BAD_THREAD_ADAPTER_SOURCE)] }
    });

    await waitFor(() => threadIds.length === 3, 5_000, '三条 stopped');
    expect(threadIds).toEqual([undefined, undefined, undefined]);
  });
});
