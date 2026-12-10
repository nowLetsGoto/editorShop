// file:// → 本机路径。Webview 资源、workspace.fs 都走这一份实现，避免两处解码规则漂移。
export function filePathFromUri(value: string): string | undefined {
  if (!value.startsWith('file://')) return value;
  try {
    return decodeURIComponent(value.slice('file://'.length));
  } catch {
    return value.slice('file://'.length);
  }
}
