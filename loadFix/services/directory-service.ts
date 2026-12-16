import { opendir } from 'node:fs/promises';
import type { Dir } from 'node:fs';
import path from 'node:path';
import type { DirectoryPage } from '../../shared/protocol';

const PAGE_SIZE = 200;

/**
 * 文件树默认不展示的条目，对齐 VS Code `files.exclude` 的出厂默认：
 * 版本库元数据（.git/.svn/.hg/CVS）与系统垃圾文件（.DS_Store/Thumbs.db）。
 * 只作用于文件树的列目录结果（page），不拦截用户主动打开的同名文件，
 * 也不改变搜索/替换的既有遍历口径（那边另有 listFiles）。
 */
const DEFAULT_EXCLUDED_NAMES: ReadonlySet<string> = new Set([
  '.git',
  '.svn',
  '.hg',
  'CVS',
  '.DS_Store',
  'Thumbs.db'
]);

export function isDefaultExcludedName(name: string): boolean {
  return DEFAULT_EXCLUDED_NAMES.has(name);
}

export interface ListFilesOptions {
  signal?: AbortSignal;
  limit: number;
}

export interface FileListing {
  files: string[];
  truncated: boolean;
  aborted: boolean;
}

export class DirectoryService {
  async page(uri: string, cursor = '0'): Promise<DirectoryPage> {
    const offset = parseCursor(cursor);
    const directory = await opendir(uri);
    const entries: DirectoryPage['entries'] = [];
    let skipped = 0;
    let hasMore = false;

    for await (const entry of directory) {
      // 过滤放在游标计数之前：分页游标按「可见条目」推进，
      // 否则被隐藏项会占掉 offset，导致翻页漏条或重复。
      if (isDefaultExcludedName(entry.name)) continue;
      if (skipped < offset) {
        skipped += 1;
        continue;
      }
      if (entries.length === PAGE_SIZE) {
        hasMore = true;
        break;
      }
      entries.push({
        name: entry.name,
        uri: path.join(uri, entry.name),
        type: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other'
      });
    }

    const nextCursor = hasMore ? String(offset + entries.length) : undefined;
    return { entries, nextCursor };
  }

  // 递归列出普通文件供全局搜索消费。limit 由调用方显式给出，避免遍历在超大目录上失控。
  async listFiles(rootUri: string, options: ListFilesOptions): Promise<FileListing> {
    const files: string[] = [];
    const pending: string[] = [rootUri];

    while (pending.length > 0) {
      if (options.signal?.aborted) return { files, truncated: false, aborted: true };
      if (files.length >= options.limit) return { files, truncated: true, aborted: false };

      const current = pending.pop() as string;
      let directory: Dir;
      try {
        directory = await opendir(current);
      } catch {
        // 单个子目录不可读（权限/竞态删除）不应中断整棵树。
        continue;
      }

      for await (const entry of directory) {
        if (options.signal?.aborted) return { files, truncated: false, aborted: true };
        if (files.length >= options.limit) return { files, truncated: true, aborted: false };
        // Dirent 不跟随符号链接：链接目录既不会形成环，也不会把范围带出 rootUri。
        if (entry.isDirectory()) {
          pending.push(path.join(current, entry.name));
        } else if (entry.isFile()) {
          files.push(path.join(current, entry.name));
        }
      }
    }

    return { files, truncated: false, aborted: false };
  }
}

function parseCursor(cursor: string): number {
  if (!/^(0|[1-9]\d{0,8})$/.test(cursor)) throw new Error('目录分页游标无效');
  return Number.parseInt(cursor, 10);
}
