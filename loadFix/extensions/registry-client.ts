import { get } from 'node:https';
import type { ExtensionSearchRequest, ExtensionSearchResult, ExtensionSummaryDto } from '../../shared/protocol';

// 只读公共 Open VSX。renderer 受 CSP 与生产期 HTTP 拦截限制，因此请求放在主进程；
// 这里只做「搜索 + 裁剪摘要」，不下载、不解包、不执行任何扩展代码。
const REGISTRY_HOST = 'open-vsx.org';
const SEARCH_PATH = '/api/-/search';
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

interface RegistrySearchEntry {
  namespace?: unknown;
  name?: unknown;
  version?: unknown;
  displayName?: unknown;
  description?: unknown;
  downloadCount?: unknown;
  averageRating?: unknown;
  files?: { icon?: unknown; download?: unknown };
}

interface RegistrySearchResponse {
  offset?: unknown;
  totalSize?: unknown;
  extensions?: unknown;
}

export function buildSearchPath(request: ExtensionSearchRequest): string {
  const params = new URLSearchParams({
    query: request.query,
    size: String(request.size),
    offset: String(request.offset),
    sortBy: 'relevance',
    sortOrder: 'desc'
  });
  return `${SEARCH_PATH}?${params.toString()}`;
}

// 纯映射：把不可信的远端 JSON 收窄成 renderer 可用的摘要，字段缺失时给安全默认值。
export function toExtensionSummary(entry: RegistrySearchEntry): ExtensionSummaryDto | undefined {
  const namespace = asText(entry.namespace, 100);
  const name = asText(entry.name, 100);
  const version = asText(entry.version, 64);
  if (!namespace || !name || !version) return undefined;

  return {
    id: `${namespace}.${name}`,
    displayName: asText(entry.displayName, 200) ?? name,
    publisher: namespace,
    version,
    description: asText(entry.description, 500) ?? '',
    downloads: asCount(entry.downloadCount),
    rating: asRating(entry.averageRating),
    iconUrl: asHttpsUrl(entry.files?.icon),
    downloadUrl: asHttpsUrl(entry.files?.download)
  };
}

export function toSearchResult(raw: RegistrySearchResponse, request: ExtensionSearchRequest): ExtensionSearchResult {
  const entries = Array.isArray(raw.extensions) ? raw.extensions : [];
  const items = entries
    .map((entry) => toExtensionSummary(entry as RegistrySearchEntry))
    .filter((entry): entry is ExtensionSummaryDto => entry !== undefined);

  return {
    items,
    totalSize: asCount(raw.totalSize) || items.length,
    offset: asCount(raw.offset)
  };
}

export async function searchExtensions(request: ExtensionSearchRequest): Promise<ExtensionSearchResult> {
  const raw = await fetchJson(buildSearchPath(request));
  return toSearchResult(raw, request);
}

function fetchJson(path: string): Promise<RegistrySearchResponse> {
  return new Promise((resolve, reject) => {
    const req = get(
      { host: REGISTRY_HOST, path, headers: { accept: 'application/json', 'user-agent': 'AgentAtlas/0.1' } },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status !== 200) {
          response.resume();
          reject(new Error(status === 429 ? '扩展市场请求过于频繁，请稍后再试' : `扩展市场返回 ${status}`));
          return;
        }

        let size = 0;
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_RESPONSE_BYTES) {
            req.destroy(new Error('扩展市场响应过大'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as RegistrySearchResponse);
          } catch {
            reject(new Error('扩展市场返回了无法解析的数据'));
          }
        });
      }
    );

    req.setTimeout(REQUEST_TIMEOUT_MS, () => req.destroy(new Error('扩展市场请求超时')));
    req.on('error', (error) => reject(error));
  });
}

function asText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text.length === 0 ? undefined : text.slice(0, maxLength);
}

function asCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function asRating(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 5 ? value : 0;
}

// 只接受 https 图标/下载地址，避免把任意协议或本地路径透传给 renderer。
function asHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** 按扩展 id 精确取一条安装元数据；市场没有就返回 undefined。 */
export async function fetchInstallRequest(id: string): Promise<{
  id: string;
  displayName: string;
  publisher: string;
  version: string;
  description: string;
  downloadUrl: string;
} | undefined> {
  const result = await searchExtensions({ query: id, size: 20, offset: 0 });
  const match = result.items.find((entry) => entry.id.toLowerCase() === id.toLowerCase());
  // 没有下载地址就没法装（例如市场只给了元数据），当作找不到处理。
  if (!match?.downloadUrl) return undefined;
  return {
    id: match.id,
    displayName: match.displayName,
    publisher: match.publisher,
    version: match.version,
    description: match.description,
    downloadUrl: match.downloadUrl
  };
}
