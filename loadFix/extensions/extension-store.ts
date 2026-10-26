import { app } from 'electron';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DeclarativeBundle } from '../../shared/protocol';
import { safeRelativePath, type ZipEntry } from './zip';

export interface InstalledRecord {
  id: string;
  displayName: string;
  publisher: string;
  version: string;
  description: string;
  installedAt: number;
  bytes: number;
  sha256: string;
}

// 扩展统一放在 userData/extensions 下，与恢复目录、应用 asar 完全隔离：
//   index.json                        已安装记录（唯一权威）
//   packages/<id>/<version>/bundle.json  规范化后的声明式资源（主题/片段/语言）
// 取消安装直接删掉该扩展的整个目录，不残留下载内容。
const EXTENSION_ID = /^[a-z0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$/i;
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]*$/;

export function extensionRoot(): string {
  return path.join(app.getPath('userData'), 'extensions');
}

export function isValidExtensionId(id: string): boolean {
  return EXTENSION_ID.test(id);
}

export function isValidVersion(version: string): boolean {
  return VERSION.test(version);
}

// 由校验过的 id/version 推导路径，避免任何拼接注入。
export function packageDir(id: string, version: string): string {
  return path.join(extensionRoot(), 'packages', id, version);
}

export async function listInstalled(): Promise<InstalledRecord[]> {
  try {
    const parsed: unknown = JSON.parse(await readFile(indexPath(), 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRecord);
  } catch {
    // 首次启动或索引损坏：视为空，不阻塞编辑器。
    return [];
  }
}

export async function saveInstalled(record: InstalledRecord, bundle: DeclarativeBundle, files: ZipEntry[] = []): Promise<void> {
  const dir = packageDir(record.id, record.version);
  await mkdir(dir, { recursive: true });

  // 先写临时文件再 rename：中途失败不会留下半个 bundle。
  const target = path.join(dir, 'bundle.json');
  await writeFile(`${target}.tmp`, JSON.stringify(bundle), 'utf8');
  await rename(`${target}.tmp`, target);

  // 扩展代码需要落盘才能被宿主加载；只接受 extension/ 下的安全相对路径。
  for (const entry of files) {
    if (!entry.name.startsWith('extension/')) continue;
    const relative = safeRelativePath(entry.name.slice('extension/'.length));
    if (!relative) continue;
    const file = path.join(dir, 'extension', relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, entry.data);
  }

  const current = await listInstalled();
  await writeIndex([...current.filter((item) => item.id !== record.id), record]);
}

// 宿主加载入口：<dir>/extension 下的目录。
export function extensionPathFor(id: string, version: string): string {
  return path.join(packageDir(id, version), 'extension');
}

export async function removeInstalled(id: string): Promise<void> {
  await writeIndex((await listInstalled()).filter((item) => item.id !== id));
  await rm(path.join(extensionRoot(), 'packages', id), { recursive: true, force: true });
}

export async function listBundles(): Promise<DeclarativeBundle[]> {
  const records = await listInstalled();
  const bundles: DeclarativeBundle[] = [];
  for (const record of records) {
    try {
      const raw = await readFile(path.join(packageDir(record.id, record.version), 'bundle.json'), 'utf8');
      const parsed = JSON.parse(raw) as DeclarativeBundle;
      if (parsed && parsed.id === record.id) bundles.push(parsed);
    } catch {
      // 单个扩展的 bundle 损坏不影响其它扩展与编辑器启动。
    }
  }
  return bundles;
}

function indexPath(): string {
  return path.join(extensionRoot(), 'index.json');
}

async function writeIndex(records: InstalledRecord[]): Promise<void> {
  const file = indexPath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(records, null, 2), 'utf8');
  await rename(`${file}.tmp`, file);
}

function isRecord(value: unknown): value is InstalledRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === 'string' && isValidExtensionId(record.id)
    && typeof record.version === 'string' && isValidVersion(record.version)
    && typeof record.displayName === 'string'
    && typeof record.publisher === 'string'
    && typeof record.description === 'string'
    && typeof record.installedAt === 'number'
    && typeof record.bytes === 'number'
    && typeof record.sha256 === 'string';
}
