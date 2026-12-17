import { createContext, useContext, useEffect, useMemo, type ReactElement, type ReactNode } from 'react';
import { DEFAULT_LOCALE, type LocaleId } from '../../shared/protocol';
import { createTranslator, zhT, type Translate } from './translate';

export interface I18nValue {
  locale: LocaleId;
  t: Translate;
}

/**
 * Context 默认值必须是 zh-CN + zhT：现有大量测试用 renderToStaticMarkup(<C/>)
 * 且不包 Provider，若默认值为空或抛错，这些 SSR 测试会全部挂掉。
 * 同时保证「现有用户升级后界面零变化」——没接 Provider 的路径仍显示中文。
 */
const I18nContext = createContext<I18nValue>({ locale: DEFAULT_LOCALE, t: zhT });

export interface I18nProviderProps {
  locale: LocaleId;
  children: ReactNode;
}

/**
 * 显示语言 Provider。只负责下发 locale / t 并同步两个 DOM 副作用，
 * 不持有持久化状态（Preferences 通道由 App 负责），也不与主进程同步 locale。
 */
export function I18nProvider({ locale, children }: I18nProviderProps): ReactElement {
  const t = useMemo<Translate>(() => createTranslator(locale), [locale]);

  // 同步 html lang；窗口标题由 App 统一设置（需要带上当前文件夹名，多窗口时才能区分）。
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = locale;
  }, [locale]);

  return <I18nContext.Provider value={{ locale, t }}>{children}</I18nContext.Provider>;
}

/** 取当前 locale 与 translator。 */
export function useI18n(): I18nValue {
  return useContext(I18nContext);
}

/** 只取 translator：绝大多数 UI 组件用这一个 hook 即可。 */
export function useT(): Translate {
  return useContext(I18nContext).t;
}
