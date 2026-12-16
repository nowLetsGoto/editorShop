import { useEffect, useState } from 'react';
import type { ResolvedThemeId, ThemeId } from '../../shared/protocol';
import { setCurrentTheme } from './current-theme';

/** 读取系统深色偏好；无浏览器环境（SSR/单测）默认按深色处理。 */
function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * 把偏好里的主题解析成实际生效的主题，并写入模块级状态供 Monaco 同步。
 *
 * - 具体主题（dark/midnight/light）原样返回；
 * - 'system' 跟随操作系统深浅色，并监听系统切换；
 * - 不直接 import Monaco：Monaco 按需懒加载，由 monaco-runtime 订阅 current-theme 后自行应用。
 */
export function useTheme(theme: ThemeId): ResolvedThemeId {
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    if (theme !== 'system' || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = (): void => setSystemDark(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, [theme]);

  const resolved: ResolvedThemeId = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    setCurrentTheme(resolved);
  }, [resolved]);

  return resolved;
}
