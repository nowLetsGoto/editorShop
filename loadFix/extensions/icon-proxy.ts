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
    const data = await download(url);
    // 不信任响应头：市场 CDN 对 icon.png 返回 application/octet-stream，
    // 只看类型会把所有图标判成非图片；按文件内容嗅探才可靠。
    const mime = sniffImageMime(data);
    if (!mime) return undefined;
    const dataUrl = `data:${mime};base64,${data.toString('base64')}`;
    remember(url, dataUrl);
    return dataUrl;
  } catch {
    // 图标拿不到就用首字母占位，不影响列表可用性。
    return undefined;
  }
}

/**
 * 按文件头魔数识别图片类型，识别不了返回 undefined（当作非图片拒绝）。
 * 覆盖市场图标实际出现的格式；不依赖扩展名，也不依赖服务端 Content-Type。
 */
export function sniffImageMime(data: Buffer): string | undefined {
  if (data.length >= 8 && data.readUInt32BE(0) === 0x89504e47 && data.readUInt32BE(4) === 0x0d0a1a0a) {
    return 'image/png';
  }
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (data.length >= 6 && data.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  if (data.length >= 12 && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  // SVG 是文本：允许 BOM、XML 声明与注释，真正的根元素必须是 <svg。
  const head = data.toString('utf8', 0, Math.min(data.length, 512)).toLowerCase();
  return /^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/.test(head) ? 'image/svg+xml' : undefined;
}

function remember(url: string, dataUrl: string): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(url, dataUrl);
}

function download(url: string, redirects = 0): Promise<Buffer> {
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
        response.on('end', () => resolve(Buffer.concat(chunks)));
      }
    );

    req.setTimeout(TIMEOUT_MS, () => req.destroy(new Error('图标请求超时')));
    req.on('error', reject);
  });
}
