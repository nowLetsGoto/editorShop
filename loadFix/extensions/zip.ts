import { inflateRawSync } from 'node:zlib';

// 极简 ZIP 读取器：只支持 VSIX 实际使用的 store/deflate 两种方式。
// 不引入第三方解压库，也不把解压交给 renderer；所有边界检查都在这里完成。
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

export interface ZipLimits {
  maxEntries: number;
  maxEntryBytes: number;
  maxTotalBytes: number;
}

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxEntries: 10_000,
  // 单个文件上限：语言服务器 jar 常有 30~60MB，留到 128MB。
  maxEntryBytes: 128 * 1024 * 1024,
  // 解压后总量：大扩展（如 Claude Code 152MB 压缩包）解压可达数百 MB，512MB 兜底防炸盘。
  maxTotalBytes: 512 * 1024 * 1024
};

export interface ZipEntry {
  name: string;
  data: Buffer;
}

export function readZipEntries(buffer: Buffer, limits: ZipLimits = DEFAULT_ZIP_LIMITS): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd < 0) throw new Error('不是有效的 ZIP 包');

  const count = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (count > limits.maxEntries) throw new Error('包内文件数量超过上限');

  const entries: ZipEntry[] = [];
  let total = 0;
  let cursor = centralOffset;

  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) throw new Error('ZIP 目录结构损坏');

    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');

    if (uncompressedSize > limits.maxEntryBytes) throw new Error(`包内文件过大：${name}`);
    total += uncompressedSize;
    if (total > limits.maxTotalBytes) throw new Error('解压后总大小超过上限');
    if (method !== 0 && method !== 8) throw new Error(`不支持的压缩方式：${method}`);

    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);

    if (buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) throw new Error('ZIP 本地头损坏');
    // 目录项/本地头不一致会让校验与解压读到的不是同一段数据，直接拒绝。
    if (buffer.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString('utf8') !== name) {
      throw new Error(`ZIP 条目名不一致：${name}`);
    }

    if (!name.endsWith('/')) {
      entries.push({ name, data: method === 0 ? Buffer.from(raw) : inflateRawSync(raw) });
    }

    cursor += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

// 只保留 extension/ 下的常规文件，拒绝绝对路径、上跳与 Windows 盘符。
export function safeRelativePath(name: string): string | undefined {
  if (name.length === 0 || name.length > 512) return undefined;
  if (name.startsWith('/') || name.includes('\\') || /^[a-zA-Z]:/.test(name)) return undefined;
  const segments = name.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.' || segment.length === 0)) return undefined;
  return segments.join('/');
}

function findEndOfCentralDirectory(buffer: Buffer): number {
  const minOffset = Math.max(0, buffer.length - 66_000);
  for (let offset = buffer.length - 22; offset >= minOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) return offset;
  }
  return -1;
}
