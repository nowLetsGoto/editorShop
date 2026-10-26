import { get } from 'node:https';

// 图标代理：renderer 的 CSP 只允许 data: 图片，且生产期会拦截外网请求，
// 因此由主进程下载图标并转成 data URL；只接受市场域名、只接受图片、限制体积。
const ALLOWED_HOSTS = new Set(['open-vsx.org', 'openvsx.eclipsecontent.org']);
const TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;
const MAX_ICON_BYTES = 256 * 1024;
const CACHE_LIMIT = 200;

const cache = new Map<string, string>();

export function isAllowedIconUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

export async function readExtensionIcon(url: string): Promise<string | undefined> {
  if (!isAllowedIconUrl(url)) return undefined;
  const cached = cache.get(url);
  if (cached) return cached;

  try {
    const { contentType, data } = await download(url);
    if (!contentType.startsWith('image/')) return undefined;
    const dataUrl = `data:${contentType};base64,${data.toString('base64')}`;
    remember(url, dataUrl);
    return dataUrl;
  } catch {
    // 图标拿不到就用首字母占位，不影响列表可用性。
    return undefined;
  }
}

function remember(url: string, dataUrl: string): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(url, dataUrl);
}

function download(url: string, redirects = 0): Promise<{ contentType: string; data: Buffer }> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = get(
      { host: target.hostname, path: `${target.pathname}${target.search}`, headers: { 'user-agent': 'AgentAtlas/0.1' } },
      (response) => {
        const status = response.statusCode ?? 0;

        // 图标同样会被重定向到 CDN：逐跳校验主机，避免被引到任意地址。
        if (status >= 300 && status < 400) {
          const location = response.headers.location;
          response.resume();
          if (!location || redirects >= MAX_REDIRECTS) {
            reject(new Error('图标重定向异常'));
            return;
          }
          const next = new URL(location, target).toString();
          if (!isAllowedIconUrl(next)) {
            reject(new Error('图标被重定向到非白名单地址'));
            return;
          }
          resolve(download(next, redirects + 1));
          return;
        }

        if (status !== 200) {
          response.resume();
          reject(new Error(`图标请求失败（${status}）`));
          return;
        }

        let size = 0;
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_ICON_BYTES) {
            req.destroy(new Error('图标超过上限'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => resolve({
          contentType: String(response.headers['content-type'] ?? 'image/png').split(';')[0],
          data: Buffer.concat(chunks)
        }));
      }
    );

    req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error('图标请求超时')));
    req.on('error', reject);
  });
}
