// DAP 的线上格式是 `Content-Length: N\r\n\r\n<json>`；这里只负责「字节流 ↔ 消息」的切分，
// 不碰进程与业务，便于单独测试分帧边界（一次读到半条消息、一次读到两条）。

export interface DapMessage {
  seq?: number;
  type: 'request' | 'response' | 'event';
  command?: string;
  event?: string;
  request_seq?: number;
  success?: boolean;
  message?: string;
  body?: unknown;
}

export function encodeDapMessage(message: unknown): string {
  const payload = JSON.stringify(message);
  // Content-Length 按字节算，中文输出时字符数会小于字节数，必须用 Buffer。
  return `Content-Length: ${Buffer.byteLength(payload, 'utf8')}\r\n\r\n${payload}`;
}

export function createDapParser(onMessage: (message: DapMessage) => void): (chunk: Buffer) => void {
  let buffer = Buffer.alloc(0);

  return (chunk: Buffer): void => {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;

      const header = buffer.subarray(0, headerEnd).toString('ascii');
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        // 头部坏了就丢掉这一段，避免整条流卡死。
        buffer = buffer.subarray(headerEnd + 4);
        continue;
      }

      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (buffer.length < start + length) return;

      const body = buffer.subarray(start, start + length).toString('utf8');
      buffer = buffer.subarray(start + length);
      try {
        onMessage(JSON.parse(body) as DapMessage);
      } catch {
        // 单条消息解析失败不影响后续消息。
      }
    }
  };
}
