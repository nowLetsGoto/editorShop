import { app } from 'electron';

// renderer 端点的唯一来源：window.ts 加载、webRequest 过滤、资源协议处理和 IPC 来源校验都从这里取值，
// 避免字面量在多处漂移导致打包后来源校验与实际加载地址不一致。
export const APP_SCHEME = 'app';
export const APP_HOST = 'editor';
export const DEVELOPMENT_ORIGIN = 'http://127.0.0.1:5173';

// 判定是否为本应用自身的资源 URL，是打包态来源校验与 protocol.handle 的共同真源。
// 端口必须为空：app://editor:1234/ 与 app://editor/ 是不同端点，不能当作同一资源来源。
// 非特殊协议（app:）在 WHATWG URL 中 origin 恒为字符串 'null'，因此不能比较 origin。
export function isAppUrl(url: URL): boolean {
  return url.protocol === `${APP_SCHEME}:` && url.hostname === APP_HOST && url.port === '';
}

export function isTrustedRendererUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (!app.isPackaged) return parsed.origin === DEVELOPMENT_ORIGIN;
  return isAppUrl(parsed);
}
