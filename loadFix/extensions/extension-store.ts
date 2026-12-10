import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DeclarativeBundle } from '../../shared/protocol';
import { DEFAULT_ZIP_LIMITS, safeRelativePath, type ZipEntry } from './zip';
import { parseNls, resolveNls, themeId } from './manifest';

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
  await writeBundle(record, bundle);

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

/** 运行时刷新后的声明式资源写回：下次启动直接使用新内容。 */
export async function updateBundle(record: InstalledRecord, bundle: DeclarativeBundle): Promise<void> {
  await writeBundle(record, bundle);
}

// 先写临时文件再 rename：中途失败不会留下半个 bundle。
async function writeBundle(record: InstalledRecord, bundle: DeclarativeBundle): Promise<void> {
  const target = path.join(packageDir(record.id, record.version), 'bundle.json');
  await writeFile(`${target}.tmp`, JSON.stringify(bundle), 'utf8');
  await rename(`${target}.tmp`, target);
}

/**
 * 把已安装扩展的 extension/ 目录读回成 ZipEntry 形状，供 manifest 重新解析。
 * 与解压时同一套边界（条目数、单文件与总量上限），防止异常目录拖垮主进程。
 */
export async function readInstalledEntries(record: InstalledRecord): Promise<ZipEntry[]> {
  const root = extensionPathFor(record.id, record.version);
  const entries: ZipEntry[] = [];
  let total = 0;

  for (const dirent of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!dirent.isFile()) continue;
    if (entries.length >= DEFAULT_ZIP_LIMITS.maxEntries) throw new Error('扩展文件数量超过上限');
    const absolute = path.join(dirent.parentPath, dirent.name);
    const relative = safeRelativePath(path.relative(root, absolute).split(path.sep).join('/'));
    if (!relative) continue;
    const data = await readFile(absolute);
    if (data.length > DEFAULT_ZIP_LIMITS.maxEntryBytes) throw new Error(`扩展文件过大：${relative}`);
    total += data.length;
    if (total > DEFAULT_ZIP_LIMITS.maxTotalBytes) throw new Error('扩展文件总大小超过上限');
    entries.push({ name: `extension/${relative}`, data });
  }
  return entries;
}

// 宿主加载入口：<dir>/extension 下的目录。
export function extensionPathFor(id: string, version: string): string {
  return path.join(packageDir(id, version), 'extension');
}

// 用户写过的扩展配置：宿主进程与主进程各有一份读写实现（host.ts 的 readState/writeState），
// 因为两者运行在不同进程里、无法共享模块状态。约定是「同一个文件、同一份 JSON 结构」，
// 所以路径只在这里推导一次，两边都按它拼。
export function extensionConfigPath(id: string, version: string): string {
  return path.join(packageDir(id, version), 'config.json');
}

/** 读用户写过的配置；文件不存在或损坏时返回空对象，界面用清单默认值兜底。 */
export async function readExtensionConfig(id: string): Promise<Record<string, unknown>> {
  const record = (await listInstalled()).find((item) => item.id === id);
  if (!record) return {};
  try {
    const parsed: unknown = JSON.parse(await readFile(extensionConfigPath(record.id, record.version), 'utf8'));
    // 数组与 null 都不可能是配置表；当成空配置处理，避免渲染层拿到奇怪形状。
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * 写回同一份 config.json。
 * 先写临时文件再 rename：宿主可能正在读这个文件，半截 JSON 会让它整份回退成默认值。
 * 临时名必须唯一——固定用 `config.json.tmp` 时两个并发 writer 会互相 truncate，
 * 先完成者 rename 之后后者再 rename 就是 ENOENT，而且能把两个 JSON 拼成一个非法文件。
 */
export async function writeExtensionConfig(id: string, values: Record<string, unknown>): Promise<void> {
  const record = (await listInstalled()).find((item) => item.id === id);
  if (!record) throw new Error('扩展未安装');
  const file = extensionConfigPath(record.id, record.version);
  await mkdir(path.dirname(file), { recursive: true });

  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(values, null, 2), 'utf8');
  try {
    await rename(temporary, file);
  } catch (error) {
    // rename 失败（目录被删、权限不足）时清掉自己那个临时文件，别在包目录里留垃圾。
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function removeInstalled(id: string): Promise<void> {
  await writeIndex((await listInstalled()).filter((item) => item.id !== id));
  await rm(path.join(extensionRoot(), 'packages', id), { recursive: true, force: true });
}

/** 删除某个扩展的指定版本目录（迁移完成后清理旧版本）。 */
export async function removePackageVersion(id: string, version: string): Promise<void> {
  await rm(packageDir(id, version), { recursive: true, force: true });
}

/**
 * 旧版安装格式判定：新版 bundle 一定带 commands 字段（哪怕是空数组），
 * 旧版编辑器只存了 themes/snippets/languages/executable 五件套，
 * 且没有导出 extension/ 源码目录——这类扩展永远激活不了，需要重装迁移。
 */
export async function isLegacyInstall(record: InstalledRecord): Promise<boolean> {
  try {
    const raw = await readFile(path.join(packageDir(record.id, record.version), 'bundle.json'), 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return typeof parsed === 'object' && parsed !== null && !('commands' in parsed);
  } catch {
    // 读不到或损坏：交给 listBundles 的容错逻辑处理，这里不判旧格式。
    return false;
  }
}

export async function listBundles(): Promise<DeclarativeBundle[]> {
  const records = await listInstalled();
  const bundles: DeclarativeBundle[] = [];
  for (const record of records) {
    try {
      const raw = await readFile(path.join(packageDir(record.id, record.version), 'bundle.json'), 'utf8');
      const parsed = JSON.parse(raw) as DeclarativeBundle;
      // 旧版本的 bundle.json 没有后加的字段：读的时候补齐，避免各处再判空。
      if (parsed && parsed.id === record.id) {
        // 旧 bundle 里存的是原始 %key%；按已安装的 package.nls*.json 再解析一次，用户不用重装。
        const nls = await readInstalledNls(record);
        bundles.push({
          ...parsed,
          // 旧 bundle 里的主题 id 是 `${id}.theme.${index}`（含点号），defineTheme 会拒绝；
          // 按当前规则重新生成，用户不重装也能看到主题。新 bundle 的 id 本就合法，重算结果不变。
          themes: (parsed.themes ?? []).map((theme, index) => ({
            ...theme,
            id: themeId(record.id, index)
          })),
          activationEvents: parsed.activationEvents ?? [],
          commands: (parsed.commands ?? []).map((item) => ({
            ...item,
            title: resolveNls(item.title, nls) ?? item.title
          })),
          keybindings: parsed.keybindings ?? [],
          menus: parsed.menus ?? [],
          viewContainers: (parsed.viewContainers ?? []).map((item) => ({
            ...item,
            title: resolveNls(item.title, nls) ?? item.title
          })),
          views: (parsed.views ?? []).map((item) => ({
            ...item,
            name: resolveNls(item.name, nls) ?? item.name
          })),
          configuration: (parsed.configuration ?? []).map((item) => ({
            ...item,
            description: resolveNls(item.description, nls) ?? item.description
          })),
          dependencies: parsed.dependencies ?? [],
          extensionPack: parsed.extensionPack ?? []
        });
      }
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

/** 已安装扩展目录里的 package.nls*.json：让旧 bundle 也能显示正常标题。 */
async function readInstalledNls(record: InstalledRecord): Promise<Record<string, string>> {
  const nls: Record<string, string> = {};
  const base = path.join(packageDir(record.id, record.version), 'extension');
  for (const name of ['package.nls.json', 'package.nls.zh-CN.json', 'package.nls.zh-cn.json']) {
    try {
      Object.assign(nls, parseNls(await readFile(path.join(base, name), 'utf8')));
    } catch {
      // 没有该语言的 NLS：继续用已有的键。
    }
  }
  return nls;
}
