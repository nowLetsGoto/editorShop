import path from 'node:path';

/**
 * 图标资源的路径与 URL 规则。全是纯函数，没有 Electron 依赖——
 * 「谁有权读哪个文件」这件事必须有单测覆盖，而协议注册本身没法在单测里跑。
 *
 * URL 形态：icon://asset/<themeId>/<encoded 相对路径>
 * 主题 id 放在 hostname 之外，是因为 WHATWG 解析会把 hostname 强制小写；
 * 主题 id 来自目录名，可能含大写，放在 path 里才不会被悄悄改写。
 */

export const ICON_SCHEME = 'icon';
export const ICON_HOST = 'asset';

/** 图标只允许位图与矢量图；限定扩展名，避免这条通道变成任意文件读取器。 */
const ALLOWED_EXTENSIONS = new Set(['.svg', '.png']);

/**
 * 相对路径是否安全：必须是相对路径、不以 .. 逃逸、不含空字节。
 * 清单是不可信输入（用户可自行投放），所以这一层必须在拼 URL 之前就拦住。
 */
export function isSafeRelativeAssetPath(relativePath: string): boolean {
  if (!relativePath || relativePath.includes('\0')) return false;
  // 反斜杠在 POSIX 上是合法文件名字符，但在 Windows 风格清单里是分隔符；
  // 统一拒绝，避免同一份清单在两端语义不同。
  if (relativePath.includes('\\')) return false;
  if (path.isAbsolute(relativePath)) return false;
  return !relativePath.split('/').some((segment) => segment === '..');
}

/**
 * 把清单里的相对 iconPath 转成可请求的 URL；不安全时返回 null，由调用方丢弃该条定义。
 * 逐段 encode：文件名可能含空格或 #，整串 encode 会把 / 也编码掉，协议就解析不回来了。
 */
export function toIconUrl(themeId: string, relativePath: string): string | null {
  if (!isSafeRelativeAssetPath(relativePath)) return null;
  const segments = relativePath.split('/').map((segment) => encodeURIComponent(segment));
  return `${ICON_SCHEME}://${ICON_HOST}/${encodeURIComponent(themeId)}/${segments.join('/')}`;
}

/** URL → { themeId, relativePath }；不是本协议的 URL 返回 null。 */
export function parseIconUrl(rawUrl: string): { themeId: string; relativePath: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${ICON_SCHEME}:` || parsed.hostname !== ICON_HOST) return null;

  // pathname 形如 /<themeId>/<相对路径…>，首段为空串，故从 1 开始。
  const segments = parsed.pathname.split('/').slice(1).map((segment) => decodeURIComponent(segment));
  if (segments.length < 2) return null;
  const [themeId, ...rest] = segments;
  const relativePath = rest.join('/');
  if (!themeId || !isSafeRelativeAssetPath(relativePath)) return null;
  return { themeId, relativePath };
}

/**
 * 把主题目录内的相对路径解析成真实磁盘路径；越界、扩展名不符、或路径本身不安全时返回 null。
 * root 必须是已归一化的绝对路径（由主题加载器保证）。
 */
export function resolveAssetWithin(root: string, relativePath: string): string | null {
  if (!isSafeRelativeAssetPath(relativePath)) return null;

  const resolved = path.resolve(root, relativePath);
  const relativeToRoot = path.relative(root, resolved);
  // 空串意味着解析结果就是 root 本身（目录而非文件），同样不接受。
  if (relativeToRoot === '' || relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) return null;

  if (!ALLOWED_EXTENSIONS.has(path.extname(resolved).toLowerCase())) return null;
  return resolved;
}
