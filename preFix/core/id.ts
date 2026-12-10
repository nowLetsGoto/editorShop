/**
 * 生成本地关联用的 ID：优先 crypto.randomUUID；
 * 受限上下文（非安全 origin、旧运行时）没有 randomUUID 时退回时间戳 + 随机串。
 * 这些 ID 只用于文档/搜索/保存操作的关联，不承担密码学用途。
 */
export function createId(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') return webCrypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
