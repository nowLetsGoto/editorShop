// 路径 → 语言 id 的唯一映射。渲染层（Monaco）与扩展宿主（openTextDocument）共用，
// 避免两处各写一份扩展名表而逐渐漂移。
const BY_EXTENSION: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  md: 'markdown',
  markdown: 'markdown'
};

export function languageIdForPath(filePath: string): string {
  const extension = filePath.split('.').pop()?.toLowerCase();
  return (extension && BY_EXTENSION[extension]) || 'plaintext';
}
