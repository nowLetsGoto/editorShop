import { createHash } from 'node:crypto';
import { get } from 'node:https';
import {
  isLegacyInstall,
  isValidExtensionId,
  isValidVersion,
  listBundles,
  listInstalled,
  removeInstalled,
  removePackageVersion,
  saveInstalled,
  type InstalledRecord
} from './extension-store';
import { missingDependencies } from './dependencies';
import { readDeclarativeBundle } from './manifest';
import type { DeclarativeBundle } from '../../shared/protocol';
import { readZipEntries } from './zip';

// 安装 = 从公共 Open VSX 下载 VSIX 并保存到 userData/extensions。
// 不解包、不执行扩展代码；卸载只删除本应用仓库内的包与记录。
const ALLOWED_HOSTS = new Set(['open-vsx.org', 'openvsx.eclipsecontent.org']);
const REQUEST_TIMEOUT_MS = 30_000;
// 上限按真实市场体积设定：Java 语言支持 51MB、Claude Code 152MB，
// 256MB 仍能挡住异常超大包，又不误伤正常扩展。
const MAX_PACKAGE_BYTES = 256 * 1024 * 1024;
const MAX_REDIRECTS = 3;

export interface InstallRequest {
  id: string;
  displayName: string;
  publisher: string;
  version: string;
  description: string;
  downloadUrl: string;
}

export function isAllowedDownloadUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

// 依赖最多再追三层：避免一个环或超长链条把安装拖成无限循环。
const MAX_DEPENDENCY_DEPTH = 3;

/** 装一个扩展；顺带把它缺的依赖也装上（依赖本身可能还有依赖）。 */
export async function installExtensionWithDependencies(
  request: InstallRequest,
  resolve: (id: string) => Promise<InstallRequest | undefined>
): Promise<InstalledRecord> {
  const root = await installOne(request);
  const installed = new Set((await listInstalled()).map((item) => item.id));
  let queue = missingDependencies(root.bundle, root.record.id, installed).map((id) => ({ id, depth: 1 }));

  while (queue.length > 0) {
    const next: Array<{ id: string; depth: number }> = [];
    for (const item of queue) {
      if (installed.has(item.id) || item.depth > MAX_DEPENDENCY_DEPTH) continue;
      // 市场里找不到就跳过：激活时会明确报「缺少依赖」，安装阶段不因此失败。
      const meta = await resolve(item.id).catch(() => undefined);
      if (!meta) continue;
      const child = await installOne(meta).catch(() => undefined);
      if (!child) continue;
      installed.add(child.record.id);
      for (const dep of missingDependencies(child.bundle, child.record.id, installed)) {
        next.push({ id: dep, depth: item.depth + 1 });
      }
    }
    queue = next;
  }
  return root.record;
}

export async function installExtension(request: InstallRequest): Promise<InstalledRecord> {
  return (await installOne(request)).record;
}

async function installOne(request: InstallRequest): Promise<{ record: InstalledRecord; bundle: DeclarativeBundle }> {
  if (!isValidExtensionId(request.id) || !isValidVersion(request.version)) {
    throw new Error('扩展标识或版本无效');
  }
  if (!isAllowedDownloadUrl(request.downloadUrl)) {
    throw new Error('扩展下载地址不在允许的市场域名内');
  }

  const content = await download(request.downloadUrl);
  // 解包只提取声明式资源（主题/片段/语言），不执行任何插件代码。
  const entries = readZipEntries(content);
  const bundle = readDeclarativeBundle(request.id, entries);
  const record: InstalledRecord = {
    id: request.id,
    displayName: request.displayName.slice(0, 200),
    publisher: request.publisher.slice(0, 100),
    version: request.version,
    description: request.description.slice(0, 500),
    installedAt: Date.now(),
    bytes: content.length,
    sha256: createHash('sha256').update(content).digest('hex')
  };

  await saveInstalled(record, bundle, entries);
  return { record, bundle };
}

export async function uninstallExtension(id: string): Promise<void> {
  if (!isValidExtensionId(id)) throw new Error('扩展标识无效');
  await removeInstalled(id);
}

/**
 * 旧版编辑器安装的扩展（只有 bundle.json、没有源码目录）永远无法激活，
 * 启动时按市场最新包重装迁移一次。返回被修复的扩展 id。
 * 依赖解析仍由调用方注入，和普通安装保持同一条数据来源。
 */
export async function repairInstalledExtensions(
  resolve: (id: string) => Promise<InstallRequest | undefined>
): Promise<string[]> {
  const repaired: string[] = [];
  for (const record of await listInstalled()) {
    if (!(await isLegacyInstall(record))) continue;
    const meta = await resolve(record.id).catch(() => undefined);
    // 市场找不到就保持原样：激活时会明确报错，不悄悄删用户数据。
    if (!meta) continue;
    try {
      await installExtension(meta);
    } catch {
      // 单个扩展修复失败不阻塞其它扩展；下次启动会再试。
      continue;
    }
    // 新版本目录就位后再清理旧版本目录（同版本时是原地覆盖，无需清理）。
    if (meta.version !== record.version) {
      await removePackageVersion(record.id, record.version).catch(() => undefined);
    }
    repaired.push(record.id);
  }
  return repaired;
}

export { listBundles, listInstalled };

function download(url: string, redirects = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = get(
      { host: target.hostname, path: `${target.pathname}${target.search}`, headers: { 'user-agent': 'AgentAtlas/0.1' } },
      (response) => {
        const status = response.statusCode ?? 0;

        if (status >= 300 && status < 400) {
          const location = response.headers.location;
          response.resume();
          if (!location || redirects >= MAX_REDIRECTS) {
            reject(new Error('扩展下载重定向异常'));
            return;
          }
          // 逐跳校验：只允许白名单主机，避免被引到任意地址。
          const next = new URL(location, target).toString();
          if (!isAllowedDownloadUrl(next)) {
            reject(new Error('扩展下载被重定向到非白名单地址'));
            return;
          }
          resolve(download(next, redirects + 1));
          return;
        }

        if (status !== 200) {
          response.resume();
          reject(new Error(status === 404 ? '扩展包不存在' : `扩展下载失败（${status}）`));
          return;
        }

        let size = 0;
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_PACKAGE_BYTES) {
            req.destroy(new Error(`扩展包超过 ${MAX_PACKAGE_BYTES / 1024 / 1024}MB 上限`));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );

    req.setTimeout(REQUEST_TIMEOUT_MS, () => req.destroy(new Error('扩展下载超时')));
    req.on('error', reject);
  });
}
