import * as stylex from '@stylexjs/stylex';
import type { ResolvedThemeId } from '../../shared/protocol';
import { tokens } from './tokens.stylex';

/**
 * 一套主题需要覆盖的全部颜色变量；键集合与 tokens.stylex.ts 中的颜色变量一一对应。
 * 间距等尺寸变量不随主题变化，因此不在其中。
 */
export interface ThemePalette {
  background: string;
  panel: string;
  elevated: string;
  tab: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  accentOverlay: string;
  focusRing: string;
  status: string;
  overlay: string;
}

/**
 * 内置主题色板的唯一来源：外壳 StyleX 主题类与 Monaco 主题（preFix/editor/monaco-theme.ts）
 * 都从这里取色，避免两套颜色各自维护而漂移。
 *
 * 为什么放在 .stylex.ts 同文件而不是拆到 shared：stylex.createTheme 只接受同文件静态可求值的
 * 色值，跨文件 import 会在编译期报「Only static values are allowed」。tokens.stylex.ts 的默认值
 * 对应 dark，仅在没有挂主题类时兜底，修改色板时两处需保持一致。
 */
export const THEME_PALETTES = {
  // 默认暗色：VS Code Dark+ 色板，与 tokens.stylex.ts 的默认值一致。
  dark: {
    background: '#1e1e1e',
    panel: '#252526',
    elevated: '#333333',
    tab: '#2d2d2d',
    text: '#d4d4d4',
    muted: '#858585',
    border: '#3b3b3b',
    accent: '#3794ff',
    accentOverlay: 'rgba(55, 148, 255, 0.25)',
    focusRing: '#6cb6ff',
    status: '#007acc',
    overlay: 'rgba(0, 0, 0, 0.5)'
  },
  // 深蓝：深空蓝底 + 亮蓝强调色，保持暗色下的对比度。
  midnight: {
    background: '#0f172a',
    panel: '#131c31',
    elevated: '#1e2a44',
    tab: '#18233a',
    text: '#dbe4f5',
    muted: '#7c8db0',
    border: '#2a3a5c',
    accent: '#60a5fa',
    accentOverlay: 'rgba(96, 165, 250, 0.25)',
    focusRing: '#93c5fd',
    status: '#1d4ed8',
    overlay: 'rgba(2, 6, 23, 0.6)'
  },
  // 亮色：VS Code Light+ 色板；accent 加深以保证白底上的可读性。
  light: {
    background: '#ffffff',
    panel: '#f3f3f3',
    elevated: '#e8e8e8',
    tab: '#ececec',
    text: '#333333',
    muted: '#6e6e6e',
    border: '#d4d4d4',
    accent: '#0066bf',
    accentOverlay: 'rgba(0, 102, 191, 0.18)',
    focusRing: '#3399ff',
    status: '#007acc',
    overlay: 'rgba(0, 0, 0, 0.35)'
  }
} as const satisfies Record<ResolvedThemeId, ThemePalette>;

// createTheme 必须绑定到顶层裸变量（StyleX 编译期约束），不能直接写成对象属性值。
const darkTheme = stylex.createTheme(tokens, { ...THEME_PALETTES.dark });
const midnightTheme = stylex.createTheme(tokens, { ...THEME_PALETTES.midnight });
const lightTheme = stylex.createTheme(tokens, { ...THEME_PALETTES.light });

/**
 * 每套主题对应一个 StyleX 主题类：挂在应用根元素上即可整体覆盖 tokens 的 CSS 变量，
 * 所有引用 tokens 的样式随之切换，无需逐个组件改色。
 */
export const themeClasses = {
  dark: darkTheme,
  midnight: midnightTheme,
  light: lightTheme
};
