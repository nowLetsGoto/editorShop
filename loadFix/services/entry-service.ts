import fs from 'node:fs/promises';
import path from 'node:path';
import type { ClipboardAdapter } from '../platform/clipboard';
import type { ShellAdapter } from '../platform/shell';
import type { EntryCreateKind } from '../../shared/protocol';
import { splitEntryPath } from '../../shared/entry-name';
import { assertValidEntryName, assertValidEntryPath } from './entry-name';

export class EntryService {
  constructor(
    private readonly shell: ShellAdapter,
    private readonly clipboard: ClipboardAdapter
  ) {}

  reveal(uri: string): void {
    this.shell.showItemInFolder(uri);
  }

  async rename(uri: string, newName: string): Promise<{ uri: string }> {
    assertValidEntryName(newName);
    const target = path.join(path.dirname(uri), newName);
    // 改成同名是合法的 no-op，不该报错。
    if (target === uri) return { uri };

    await assertAbsent(target, '同名文件已存在');
    await fs.rename(uri, target);
    return { uri: target };
  }

  async trash(uri: string): Promise<void> {
    // 必须走系统回收站，给用户留反悔余地；绝不直接 fs.rm。
    await this.shell.trashItem(uri);
  }

  /**
   * 在指定目录下新建空文件或空目录，支持相对子路径（如 a/b.ts）。
   * 逐段校验、递归建父目录、拒绝越界与重名；返回新条目 uri 供渲染层展开定位。
   */
  async create(directoryUri: string, name: string, kind: EntryCreateKind): Promise<{ uri: string }> {
    assertValidEntryPath(name);
    const segments = splitEntryPath(name);
    const target = path.join(directoryUri, ...segments);

    // grant 已在 IPC 层校验过 directoryUri；这里再复核一次，防止任何形式的路径逃逸。
    if (!isInside(directoryUri, target)) throw new Error('路径不在当前文件夹内');

    // 先查末段重名再落盘，绝不覆盖既有条目。
    await assertAbsent(target, '同名文件或文件夹已存在');
    if (segments.length > 1) await fs.mkdir(path.dirname(target), { recursive: true });

    if (kind === 'directory') {
      await fs.mkdir(target);
    } else {
      // wx：即使校验与写入之间被其他进程抢先创建，也不会覆盖已有文件。
      await fs.writeFile(target, '', { flag: 'wx' });
    }
    return { uri: target };
  }

  async copyPath(uri: string, rootUri: string, mode: 'absolute' | 'relative'): Promise<string> {
    if (mode === 'absolute') {
      this.clipboard.writeText(uri);
      return uri;
    }

    const relative = path.relative(rootUri, uri);
    // 只认真正的父级逃逸：`..foo` 这种以两点开头的合法文件名不能被误判。
    if (relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error('路径不在当前文件夹内');
    }
    this.clipboard.writeText(relative);
    return relative;
  }

  async transfer(sourceUri: string, targetDirectoryUri: string, mode: 'copy' | 'move'): Promise<{ uri: string }> {
    const target = path.join(targetDirectoryUri, path.basename(sourceUri));
    if (path.resolve(target) === path.resolve(sourceUri)) throw new Error('源与目标相同');
    // 目录放进自己或自己的子目录会无限递归（cp）或直接失败（rename），显式拒绝。
    if (isInside(sourceUri, targetDirectoryUri)) throw new Error('目标位置位于源文件夹内部');

    await assertAbsent(target, '目标位置已存在同名文件');

    if (mode === 'copy') {
      await fs.cp(sourceUri, target, { recursive: true, force: false, errorOnExist: true });
    } else {
      try {
        await fs.rename(sourceUri, target);
      } catch (error) {
        // 跨磁盘时不做 cp+rm 兜底：那会在中途失败时留下两份半成品，交给用户显式选择复制。
        if (isCrossDevice(error)) throw new Error('跨磁盘移动暂不支持，请改用复制');
        throw error;
      }
    }

    return { uri: target };
  }
}

async function assertAbsent(target: string, message: string): Promise<void> {
  try {
    await fs.lstat(target);
  } catch (error) {
    if (isMissing(error)) return;
    throw error;
  }
  // 文件或目录同名都拒绝，绝不覆盖。
  throw new Error(message);
}

function isInside(root: string, target: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function isCrossDevice(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'EXDEV';
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
