// 扩展可以要求打开外部链接；只放行常见的公开协议，避免 file:// 或自定义协议被用来做危险跳转。
const ALLOWED = /^(https?:\/\/|mailto:)/i;

export function isExternalUrlAllowed(url: string): boolean {
  return url.length > 0 && url.length <= 2048 && ALLOWED.test(url);
}
