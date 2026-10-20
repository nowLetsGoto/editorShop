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
}

export class GrantRegistry {
  private readonly grants = new Map<string, Grant>();

  create(root: string, mode: GrantMode, kind: GrantKind = 'directory'): Grant {
    const grant = { id: crypto.randomUUID(), root: path.resolve(root), mode, kind };
    this.grants.set(grant.id, grant);
    return grant;
  }

  revoke(id: string): void {
    this.grants.delete(id);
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
