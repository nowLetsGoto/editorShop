import { resolveLanguage } from '../extensions/declarative-host';

// 扩展注册的语言优先，其次才是内置映射。
// 抽成独立模块是因为「主编辑器」和「只读差异视图」都要用它：
// 复制一份映射表迟早会漂移成两套高亮。
export function languageFor(uri: string): string {
  const registered = resolveLanguage(uri);
  if (registered) return registered;
  const extension = uri.split('.').pop()?.toLowerCase();
  if (extension === 'ts' || extension === 'tsx') return 'typescript';
  if (extension === 'js' || extension === 'jsx' || extension === 'mjs' || extension === 'cjs') return 'javascript';
  if (extension === 'json') return 'json';
  if (extension === 'md' || extension === 'markdown') return 'markdown';
  return 'plaintext';
}
