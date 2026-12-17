import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { DiskStamp } from '../../shared/document';
import type { AtomicWriteResult, FileAdapter } from './contracts';

export class FileConflictError extends Error {
  constructor() {
    super('文件已被外部修改');
    this.name = 'FileConflictError';
  }
}

export class CommitUnknownError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommitUnknownError';
  }
}

// 整文件会同时驻留在 JS 字符串与 Monaco 模型中，阈值越高单文件的内存放大越明显。
// 10MB 已覆盖绝大多数源码/文本文件，再大则交给专门的外部工具处理。
export const MAX_TEXT_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_FILE_MB = MAX_TEXT_FILE_BYTES / (1024 * 1024);

const stamp = async (uri: string): Promise<DiskStamp> => {
  try {
    const linkStat = await fs.lstat(uri);
    if (linkStat.isSymbolicLink()) throw new Error('首版不支持直接编辑符号链接');
    const file = await fs.open(uri, 'r');
    try {
      const stat = await file.stat();
      if (!stat.isFile()) throw new Error('仅支持普通文件');
      const digest = await digestFile(uri);
      return {
        exists: true,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ino: String(stat.ino),
        mode: stat.mode & 0o7777,
        linkCount: stat.nlink,
        digest
      };
    } finally {
      await file.close();
    }
  } catch (error) {
    if (isMissing(error)) return { exists: false };
    throw error;
  }
};

export const fileAdapter: FileAdapter = {
  stat: stamp,
  async read(uri) {
    const metadata = await fs.stat(uri);
    if (!metadata.isFile()) throw new Error('仅支持普通文件');
    if (metadata.size > MAX_TEXT_FILE_BYTES) {
      throw new Error(`文件超过${MAX_TEXT_FILE_MB}MB，首版不以普通编辑模式打开`);
    }
    return fs.readFile(uri);
  },
  async writeAtomic(uri, bytes, expected): Promise<AtomicWriteResult> {
    const target = path.resolve(uri);
    const before = await stamp(target);
    if (!sameDiskStamp(before, expected)) throw new FileConflictError();
    if ((before.linkCount ?? 1) > 1) throw new Error('首版不支持原位替换硬链接文件');

    const temporary = `${target}.${crypto.randomUUID()}.tmp`;
    let renamed = false;
    let handle: Awaited<ReturnType<typeof fs.open>> | undefined;

    try {
      handle = await fs.open(temporary, 'wx', 0o600);
      await handle.writeFile(bytes);
      if (expected.mode !== undefined) await handle.chmod(expected.mode);
      await handle.sync();
      await handle.close();
      handle = undefined;

      const current = await stamp(target);
      if (!sameDiskStamp(current, expected)) throw new FileConflictError();

      await fs.rename(temporary, target);
      renamed = true;

      let durability: AtomicWriteResult['durability'] = 'file-and-directory-synced';
      try {
        const directory = await fs.open(path.dirname(target), 'r');
        try {
          await directory.sync();
        } finally {
          await directory.close();
        }
      } catch {
        durability = 'limited';
      }

      try {
        return { disk: await stamp(target), durability };
      } catch (error) {
        throw new CommitUnknownError(error instanceof Error ? error.message : '保存后无法确认磁盘状态');
      }
    } catch (error) {
      if (renamed) {
        if (error instanceof CommitUnknownError) throw error;
        throw new CommitUnknownError(error instanceof Error ? error.message : '提交后状态未知');
      }
      throw error;
    } finally {
      await handle?.close().catch(() => undefined);
      if (!renamed) await fs.unlink(temporary).catch(() => undefined);
    }
  }
};

async function digestFile(uri: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  for await (const chunk of createReadStream(uri)) hash.update(chunk);
  return hash.digest('hex');
}

function sameDiskStamp(actual: DiskStamp, expected: DiskStamp): boolean {
  return actual.exists === expected.exists &&
    (!expected.exists || (actual.digest === expected.digest && actual.size === expected.size));
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
