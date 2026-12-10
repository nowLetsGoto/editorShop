import path from 'node:path';
import { filePathFromUri } from './file-uri';

// Webview 资源的 URL 规则集中在这里：宿主拼 URL、主进程解析路径都调用同一份实现，
// 避免两边各写一套编码/越界判断而出现「能生成、打不开」或目录穿越。
export const WEBVIEW_SCHEME = 'vscode-resource';
export const WEBVIEW_HOST = 'extension';

/** 把扩展包内文件映射成 iframe 可加载的 URL；越界或非法输入返回 undefined。 */
export function webviewResourceUrl(extensionId: string, extensionPath: string, target: string): string | undefined {
  const filePath = filePathFromUri(target);
  const relative = filePath ? relativeInside(extensionPath, filePath) : undefined;
  if (!relative) return undefined;
  const encoded = relative.split(path.sep).map(encodeURIComponent).join('/');
  return `${WEBVIEW_SCHEME}://${WEBVIEW_HOST}/${encodeURIComponent(extensionId)}/${encoded}`;
}

/** 主进程侧：把 URL 里的相对路径还原成扩展目录内的绝对路径。 */
export function resolveWebviewPath(extensionRoot: string, relative: string): string | undefined {
  const decoded = decodeURIComponent(relative);
  const inside = relativeInside(extensionRoot, decoded);
  return inside ? path.resolve(extensionRoot, inside) : undefined;
}

function relativeInside(root: string, target: string): string | undefined {
  if (!target) return undefined;
  const absoluteRoot = path.resolve(root);
  const absoluteTarget = path.resolve(absoluteRoot, target);
  const relative = path.relative(absoluteRoot, absoluteTarget);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return undefined;
  return relative;
}
