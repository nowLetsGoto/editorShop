import type { DirectoryEntry } from '../../shared/protocol';

// 路径比较按字符串前缀做，同时兼容 / 与 \；必须带分隔符比较，否则 /a/bc 会被误判为在 /a/b 内。
export function isSameOrInside(parent: string, target: string): boolean {
  return target === parent || target.startsWith(`${parent}/`) || target.startsWith(`${parent}\\`);
}

export function parentOf(uri: string): string {
  const index = Math.max(uri.lastIndexOf('/'), uri.lastIndexOf('\\'));
  return index <= 0 ? uri : uri.slice(0, index);
}

/**
 * 拼出子条目的 uri：渲染层不引 node:path，这里沿用路径已有分隔符，
 * 避免把 Windows 反斜杠路径硬拼成斜杠。
 */
export function childUri(parent: string, name: string): string {
  const separator = parent.includes('\\') && !parent.includes('/') ? '\\' : '/';
  return `${parent.replace(/[\\/]+$/, '')}${separator}${name}`;
}

/**
 * 新建条目的落点目录，与主流编辑器的「跟随当前焦点」语义一致：
 * 定位到目录 → 建在它里面；定位到文件 → 建在文件同级目录；没有定位 → 根目录。
 */
export function createTargetDirectory(
  rootUri: string,
  selected?: Pick<DirectoryEntry, 'uri' | 'type'>
): string {
  if (!selected) return rootUri;
  return selected.type === 'directory' ? selected.uri : parentOf(selected.uri);
}
