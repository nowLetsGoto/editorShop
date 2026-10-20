import iconv from 'iconv-lite';
import type { Encoding, WriteMeta } from '../../shared/document';
import { detectEol, normalizeEol } from './eol';

export interface DecodedText {
  text: string;
  meta: WriteMeta;
  protectedReadonly: boolean;
}

export class DecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DecodeError';
  }
}

export function decodeBytes(bytes: Buffer, requestedEncoding?: Encoding): DecodedText {
  const detected = detectEncoding(bytes, requestedEncoding);
  const payload = bytes.subarray(detected.bomBytes);
  const text = decodeStrict(payload, detected.encoding);
  const eol = detectEol(text);

  return {
    text: normalizeEol(text),
    meta: { encoding: detected.encoding, bom: detected.bomBytes > 0, eol },
    protectedReadonly: eol === 'mixed-protected'
  };
}

function detectEncoding(bytes: Buffer, requested?: Encoding): { encoding: Encoding; bomBytes: number } {
  if (requested) {
    const matchingBomBytes = bomLength(bytes, requested);
    return { encoding: requested, bomBytes: matchingBomBytes };
  }
  if (bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) {
    return { encoding: 'utf8', bomBytes: 3 };
  }
  if (bytes.subarray(0, 2).equals(Buffer.from([0xff, 0xfe]))) {
    return { encoding: 'utf16le', bomBytes: 2 };
  }
  if (bytes.subarray(0, 2).equals(Buffer.from([0xfe, 0xff]))) {
    return { encoding: 'utf16be', bomBytes: 2 };
  }
  return { encoding: 'utf8', bomBytes: 0 };
}

function bomLength(bytes: Buffer, encoding: Encoding): number {
  const bom = encoding === 'utf8'
    ? [0xef, 0xbb, 0xbf]
    : encoding === 'utf16le'
      ? [0xff, 0xfe]
      : encoding === 'utf16be'
        ? [0xfe, 0xff]
        : [];
  return bom.length > 0 && bytes.subarray(0, bom.length).equals(Buffer.from(bom)) ? bom.length : 0;
}

function decodeStrict(bytes: Buffer, encoding: Encoding): string {
  try {
    if (encoding === 'gb18030') {
      const decoded = iconv.decode(bytes, 'gb18030');
      if (!iconv.encode(decoded, 'gb18030').equals(bytes)) {
        throw new DecodeError('GB18030 数据无法无损往返，请选择其他编码或以只读方式打开');
      }
      return decoded;
    }

    if (encoding === 'utf16le' || encoding === 'utf16be') {
      if (bytes.length % 2 !== 0) throw new DecodeError('UTF-16 文件包含不完整码元');
      const littleEndian = encoding === 'utf16le' ? bytes : swapBytePairs(bytes);
      return new TextDecoder('utf-16le', { fatal: true }).decode(littleEndian);
    }

    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    if (error instanceof DecodeError) throw error;
    throw new DecodeError(`${encoding} 解码失败，请选择编码或以只读方式打开`);
  }
}

function swapBytePairs(bytes: Buffer): Buffer {
  const swapped = Buffer.allocUnsafe(bytes.length);
  for (let index = 0; index < bytes.length; index += 2) {
    swapped[index] = bytes[index + 1] ?? 0;
    swapped[index + 1] = bytes[index] ?? 0;
  }
  return swapped;
}
