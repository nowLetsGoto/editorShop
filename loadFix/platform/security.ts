import type { SecurityAdapter } from './contracts';
import { isTrustedRendererUrl } from './app-endpoints';

type SenderFrame = { url: string; parent: unknown };

export const securityAdapter: SecurityAdapter = {
  verifySender(sender): boolean {
    if (!isSenderFrame(sender)) return false;
    // 只有主框架可调用本地能力：子框架（iframe/嵌套页面）不得继承 renderer 的 IPC 权限。
    if (sender.parent !== null) return false;
    return isTrustedRendererUrl(sender.url);
  }
};

function isSenderFrame(value: unknown): value is SenderFrame {
  return typeof value === 'object' && value !== null &&
    'url' in value && typeof value.url === 'string' &&
    'parent' in value;
}
