import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export type GrantMode = 'read' | 'write';
export type GrantKind = 'file' | 'directory';

export interface Grant {
  id: string;
  root: string;
  mode: GrantMode;
  kind: GrantKind;
  /** 签发这张授权的窗口 id：窗口关闭时按 owner 整批回收，避免授权表随会话无限增长。 */
  ownerId?: number;
}

export class GrantRegistry {
  private readonly grants = new Map<string, Grant>();

  create(root: string, mode: GrantMode, kind: GrantKind = 'directory', ownerId?: number): Grant {
    const grant = { id: crypto.randomUUID(), root: path.resolve(root), mode, kind, ownerId };
    this.grants.set(grant.id, grant);
    return grant;
  }

  /**
   * 把一个已选定的路径变成「可读写授权选择」，不负责路径从哪来。
   * mode='write' 是打开文件/文件夹的统一策略：choose、chooseSaveTarget 与 Dock 拖放三条入口一致，
   * 因此这里固定 write，调用方只需给出路径与条目类型。
   */
  grantForPath(uri: string, kind: GrantKind, ownerId?: number): { uri: string; grantId: string } {
    return { uri, grantId: this.create(uri, 'write', kind, ownerId).id };
  }

  revoke(id: string): void {
    this.grants.delete(id);
  }

  /** 回收某窗口签发的全部授权：窗口销毁后它持有的路径权限不应继续有效。 */
  revokeByOwner(ownerId: number): void {
    for (const [id, grant] of this.grants) {
      if (grant.ownerId === ownerId) this.grants.delete(id);
    }
  }

  async assert(id: string, target: string, mode: GrantMode): Promise<Grant> {
    const grant = this.grants.get(id);
    if (!grant || (mode === 'write' && grant.mode !== 'write')) {
      throw new Error('文件授权不存在或权限不足');
    }

    const canonicalRoot = await resolveGrantedPath(grant.root);
    const canonicalTarget = await resolveGrantedPath(target);
    if (grant.kind === 'file') {
      if (!samePlatformPath(canonicalRoot, canonicalTarget)) throw new Error('路径超出文件授权范围');
      return grant;
    }

    const relative = path.relative(canonicalRoot, canonicalTarget);
    const insideRoot = relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
    if (!insideRoot) throw new Error('路径超出授权范围');
    return grant;
  }
}

async function resolveGrantedPath(target: string): Promise<string> {
  const absoluteTarget = path.resolve(target);
  try {
    return await fs.realpath(absoluteTarget);
  } catch (error) {
    if (!isMissingPath(error)) throw error;
    const parent = await fs.realpath(path.dirname(absoluteTarget));
    return path.join(parent, path.basename(absoluteTarget));
  }
}

function samePlatformPath(left: string, right: string): boolean {
  if (process.platform === 'win32') return left.toLowerCase() === right.toLowerCase();
  return left === right;
}

function isMissingPath(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR');
}
