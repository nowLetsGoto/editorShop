import { net, protocol } from 'electron';
import { pathToFileURL } from 'node:url';
import { extensionPathFor, isValidExtensionId, listInstalled } from './extensions/extension-store';
import { resolveWebviewPath, WEBVIEW_HOST, WEBVIEW_SCHEME } from './extensions/webview-uri';

// Webview 里的 <img>/<link> 只能走自定义协议；必须限制在已安装扩展目录内。
// 这个注册要在 app ready 之前执行。
export function registerWebviewScheme(): void {
  protocol.registerSchemesAsPrivileged([{
    scheme: WEBVIEW_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
  }]);
}

export function registerWebviewProtocol(): void {
  protocol.handle(WEBVIEW_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== WEBVIEW_HOST) return new Response('Not found', { status: 404 });

    // 只解码一次：id 段单独解码，其余段交给 resolveWebviewPath 统一处理。
    const segments = url.pathname.replace(/^\//, '').split('/');
    const rawId = decodeURIComponent(segments[0] ?? '');
    const rest = segments.slice(1);
    if (!rawId || !isValidExtensionId(rawId) || rest.length === 0) {
      return new Response('Bad request', { status: 400 });
    }

    const record = (await listInstalled()).find((item) => item.id === rawId);
    if (!record) return new Response('Not found', { status: 404 });

    const root = extensionPathFor(record.id, record.version);
    const target = resolveWebviewPath(root, rest.join('/'));
    if (!target) return new Response('Forbidden', { status: 403 });

    return net.fetch(pathToFileURL(target).href);
  });
}
