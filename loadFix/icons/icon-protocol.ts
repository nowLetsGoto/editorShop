import { net, protocol } from 'electron';
import { pathToFileURL } from 'node:url';
import { ICON_HOST, ICON_SCHEME, parseIconUrl, resolveAssetWithin } from './icon-asset';
import type { IconThemeLoader } from './theme-loader';

/**
 * icon:// 协议：把渲染层请求的图标 URL 映射到主题目录内的真实文件。
 *
 * 为什么要协议而不是直接给 file:// 路径：
 * - 渲染层 CSP 只放行 'self'、data: 与 icon:，磁盘任意路径会被拦；
 * - 用户主题在 userData 下，不在 app.asar 内，app:// 的静态映射够不到；
 * - 走协议时磁盘布局不会外泄给渲染层，且越界拦截集中在一处。
 *
 * 该函数必须在 app.whenReady() 之前调用（registerSchemesAsPrivileged 的时序要求）。
 */
export function registerIconScheme(): void {
  protocol.registerSchemesAsPrivileged([{
    scheme: ICON_SCHEME,
    // standard + secure 与 app:// 一致：非 standard 协议在 WHATWG 里 origin 恒为 'null'，
    // secure 让它在被 <img> 加载时不触发混合内容告警。
    privileges: { standard: true, secure: true, supportFetchAPI: true }
  }]);
}

/** 注册实际处理器；必须在 app.whenReady() 之后调用。 */
export function registerIconProtocol(loader: IconThemeLoader): void {
  protocol.handle(ICON_SCHEME, async (request) => {
    const target = parseIconUrl(request.url);
    if (!target) return new Response('Bad request', { status: 400 });

    const root = await loader.rootOf(target.themeId);
    if (!root) return new Response('Theme not found', { status: 404 });

    // 越界拦截发生在拼出真实路径之前：即使 URL 里带 ..，也拿不到主题目录之外的文件。
    const assetPath = resolveAssetWithin(root, target.relativePath);
    if (!assetPath) return new Response('Forbidden', { status: 403 });

    return net.fetch(pathToFileURL(assetPath).href);
  });
}

export { ICON_HOST, ICON_SCHEME };
