// 路径比较按字符串前缀做，同时兼容 / 与 \；必须带分隔符比较，否则 /a/bc 会被误判为在 /a/b 内。
export function isSameOrInside(parent: string, target: string): boolean {
  return target === parent || target.startsWith(`${parent}/`) || target.startsWith(`${parent}\\`);
}

export function parentOf(uri: string): string {
  const index = Math.max(uri.lastIndexOf('/'), uri.lastIndexOf('\\'));
  return index <= 0 ? uri : uri.slice(0, index);
}
