import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DapClient } from '../loadFix/debug/dap-client';

// DapClient 的收尾语义：进程没了要通知上层（会话才不会永远停在「运行中」），
// 并且之后的请求必须立刻失败，而不是等满 15s 超时。

// 收到第一条请求后回一条成功响应，然后按 exitAfter 毫秒退出（不发 terminated）。
const adapterSource = (exitAfter: number | null): string => `
let buffer = Buffer.alloc(0);
const send = (message) => {
  const payload = JSON.stringify(message);
  process.stdout.write('Content-Length: ' + Buffer.byteLength(payload) + '\\r\\n\\r\\n' + payload);
};
const handle = (request) => {
  if (request.type !== 'request') return;
  send({ seq: 1, type: 'response', request_seq: request.seq, success: true, command: request.command, body: {} });
  if (request.command === 'initialize' && ${exitAfter === null ? 'false' : 'true'}) setTimeout(() => process.exit(1), ${exitAfter ?? 0});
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

const spawnAdapter = (exitAfter: number | null): DapClient => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dap-client-'));
  const file = path.join(dir, 'adapter.cjs');
  writeFileSync(file, adapterSource(exitAfter));
  return DapClient.spawn({ command: process.execPath, args: [file] });
};

const waitFor = async (condition: () => boolean, timeoutMs: number, label: string): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`等待超时：${label}`);
};

describe('DapClient 生命周期', () => {
  it('进程存活时请求正常 resolve', async () => {
    const client = spawnAdapter(null);
    await expect(client.request('initialize', {})).resolves.toEqual({});
    client.dispose();
  });

  it('进程退出只通知一次，之后的请求立刻失败而不是等 15s', async () => {
    const client = spawnAdapter(30);
    const exits: number[] = [];
    client.onExit(() => exits.push(Date.now()));

    await client.request('initialize', {});
    await waitFor(() => exits.length > 0, 5_000, '进程退出回调');

    // 退出只通知一次：上层据此收尾一次，不会重复发 terminated。
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(exits).toHaveLength(1);

    const begin = Date.now();
    await expect(client.request('threads')).rejects.toThrow('调试连接已关闭');
    // 关键：不等 DAP 的 15s 超时。
    expect(Date.now() - begin).toBeLessThan(500);
    client.dispose();
  });

  it('dispose 是幂等的，并且会让后续请求立刻失败', async () => {
    const client = spawnAdapter(null);
    await client.request('initialize', {});
    client.dispose();
    expect(() => client.dispose()).not.toThrow();
    await expect(client.request('threads')).rejects.toThrow('调试连接已关闭');
  });

  it('主动 dispose 不通知 onExit（自己 kill 的进程不算意外退出）', async () => {
    const client = spawnAdapter(null);
    const exits: number[] = [];
    client.onExit(() => exits.push(Date.now()));

    await client.request('initialize', {});
    client.dispose();
    // kill 之后子进程仍会发 exit：那是我们自己触发的，不该反过来通知上层收尾。
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(exits).toEqual([]);
  });
});
