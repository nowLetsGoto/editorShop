import type { ResolvedThemeId } from '../../shared/protocol';

/**
 * 当前生效主题的模块级状态：外壳由 React 按 useTheme 的返回值渲染，
 * Monaco 是懒加载的（打开文件才加载），所以它不能靠 React 传参，而是在加载时读这里的最新值，
 * 并通过 subscribeTheme 订阅后续的主题切换。
 */
let current: ResolvedThemeId = 'dark';
const listeners = new Set<(theme: ResolvedThemeId) => void>();

/** 主题变化时更新状态并通知订阅者（目前只有 Monaco 运行时）。 */
export function setCurrentTheme(theme: ResolvedThemeId): void {
  if (theme === current) return;
  current = theme;
  listeners.forEach((listener) => listener(theme));
}

export function getCurrentTheme(): ResolvedThemeId {
  return current;
}

/** 订阅主题变化，返回取消订阅函数。 */
export function subscribeTheme(listener: (theme: ResolvedThemeId) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
