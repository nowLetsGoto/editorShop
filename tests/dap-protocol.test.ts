import { describe, expect, it } from 'vitest';
import { createDapParser, encodeDapMessage, type DapMessage } from '../loadFix/debug/dap-protocol';

const collect = (): { feed: (chunk: Buffer) => void; messages: DapMessage[] } => {
  const messages: DapMessage[] = [];
  const feed = createDapParser((message) => messages.push(message));
  return { feed, messages };
};

describe('DAP 分帧', () => {
  it('按 Content-Length 字节数编码，中文按 UTF-8 计长', () => {
    const encoded = encodeDapMessage({ type: 'event', event: 'output', body: { output: '中文' } });

    expect(encoded.startsWith('Content-Length: ')).toBe(true);
    const [header, payload] = encoded.split('\r\n\r\n');
    expect(Number(header.split(': ')[1])).toBe(Buffer.byteLength(payload, 'utf8'));
    expect(JSON.parse(payload)).toMatchObject({ event: 'output' });
  });

  it('半条消息分多次到达时才解析', () => {
    const { feed, messages } = collect();
    const encoded = Buffer.from(encodeDapMessage({ type: 'event', event: 'stopped' }), 'utf8');

    feed(encoded.subarray(0, 10));
    expect(messages).toHaveLength(0);
    feed(encoded.subarray(10, encoded.length - 3));
    expect(messages).toHaveLength(0);
    feed(encoded.subarray(encoded.length - 3));
    expect(messages).toEqual([{ type: 'event', event: 'stopped' }]);
  });

  it('一次读到两条消息时全部解析', () => {
    const { feed, messages } = collect();
    const first = Buffer.from(encodeDapMessage({ type: 'event', event: 'a' }), 'utf8');
    const second = Buffer.from(encodeDapMessage({ type: 'event', event: 'b' }), 'utf8');

    feed(Buffer.concat([first, second]));
    expect(messages.map((message) => message.event)).toEqual(['a', 'b']);
  });

  it('头部坏掉时丢弃该段，不影响后续消息', () => {
    const { feed, messages } = collect();
    const broken = Buffer.from('X-Nope: 1\r\n\r\n', 'ascii');
    const good = Buffer.from(encodeDapMessage({ type: 'event', event: 'ok' }), 'utf8');

    feed(Buffer.concat([broken, good]));
    expect(messages.map((message) => message.event)).toEqual(['ok']);
  });

  it('正文不是合法 JSON 时跳过，不抛错', () => {
    const { feed, messages } = collect();
    const bad = Buffer.from('Content-Length: 3\r\n\r\n{x}', 'utf8');
    const good = Buffer.from(encodeDapMessage({ type: 'event', event: 'next' }), 'utf8');

    expect(() => feed(Buffer.concat([bad, good]))).not.toThrow();
    expect(messages.map((message) => message.event)).toEqual(['next']);
  });
});
