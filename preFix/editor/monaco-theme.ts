import type * as monacoTypes from 'monaco-editor/esm/vs/editor/editor.api.js';
import type { ResolvedThemeId } from '../../shared/protocol';
import { monacoThemeDefinition } from './monaco-theme-definition';

/** 每套内置主题在 Monaco 中的主题名：统一前缀，避免与将来扩展提供的主题重名。 */
const MONACO_THEME_NAMES: Record<ResolvedThemeId, string> = {
  dark: 'local-dark',
  midnight: 'local-midnight',
  light: 'local-light'
};

const definedThemes = new Set<string>();

/**
 * 把当前主题注册并应用到 Monaco。Monaco 主题是全局状态：主编辑器、diff 两侧与统一 diff
 * 都继承这里设置的当前主题，所以只在主题变化时调用一次即可，不在各编辑器 create 时重复设置。
 * Monaco 实例由调用方传入（monaco-runtime 是唯一加载入口），本模块不反向依赖它，避免循环引用。
 */
export function applyMonacoTheme(monacoInstance: typeof monacoTypes, theme: ResolvedThemeId): void {
  const name = MONACO_THEME_NAMES[theme];
  if (!definedThemes.has(name)) {
    monacoInstance.editor.defineTheme(name, monacoThemeDefinition(theme));
    definedThemes.add(name);
  }
  monacoInstance.editor.setTheme(name);
}
