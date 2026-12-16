import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { IconTheme } from '../../shared/icon-theme';

/**
 * 当前生效的图标主题。整个渲染层只有这一处持有主题数据，图标组件通过 useIconTheme() 取用。
 *
 * 为什么用 Context 而不是每个组件各自请求：
 * - 一个文件树有几百行，逐行发 IPC 会打出几百次同样的请求；
 * - 切换主题必须**同时**作用于所有图标，各自持有状态会出现「一部分换了一部分没换」。
 *
 * 主题数据由上层注入（App 在偏好变化时重新拉取），本组件不自己发 IPC——
 * 保持「取数据」和「存数据」分离，测试时可以直接塞一份假主题进来渲染。
 */
const IconThemeContext = createContext<IconTheme | undefined>(undefined);

export function IconThemeProvider({ theme, children }: {
  theme: IconTheme | undefined;
  children: ReactNode;
}): JSX.Element {
  return <IconThemeContext.Provider value={theme}>{children}</IconThemeContext.Provider>;
}

/** 读取当前主题；未注入时返回 undefined，图标会走内置矢量兜底（SSR 测试即此路径）。 */
export function useIconTheme(): IconTheme | undefined {
  return useContext(IconThemeContext);
}

/**
 * 按主题 id 加载并跟踪当前图标主题。
 *
 * 放在独立 hook 里而不是 Provider 内部，是为了让 Provider 保持纯展示——
 * 数据来源（IPC）与呈现（Context）解耦后，两者可以各自替换、各自测试。
 */
export function useIconThemeLoader(themeId: string, load: (id: string) => Promise<IconTheme | null>): IconTheme | undefined {
  const [theme, setTheme] = useState<IconTheme>();

  // 用 ref 固定加载函数：把它放进依赖数组的话，调用方一旦传入内联箭头函数，
  // 每次渲染都会生成新引用，于是每次渲染都重新发一次 IPC。加载只应由 themeId 变化触发。
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let active = true;
    // 加载期间保留旧主题而不是先清空：否则每次切换都会闪一下兜底图标。
    void loadRef.current(themeId)
      .then((loaded) => {
        if (active && loaded) setTheme(loaded);
      })
      // 加载失败保持当前主题不变：主题是装饰，不该因为一次读取失败就让界面退回兜底。
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [themeId]);

  return theme;
}
