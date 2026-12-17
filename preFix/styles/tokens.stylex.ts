import * as stylex from '@stylexjs/stylex';

// 设计令牌：默认值对应 dark 主题，与 preFix/styles/themes.stylex.ts 的 THEME_PALETTES.dark
// 保持一致，仅在没有挂载主题类时兜底；运行时由根元素上的 StyleX 主题类覆盖颜色变量。
export const tokens = stylex.defineVars({
  background: '#1e1e1e',
  panel: '#252526',
  elevated: '#333333',
  tab: '#2d2d2d',
  text: '#d4d4d4',
  muted: '#858585',
  border: '#3b3b3b',
  accent: '#3794ff',
  // accent(#3794ff = rgb(55,148,255)) 的半透明变体，用于选中态蒙层：
  // 透出面板底色而不是实心蓝。改 accent 时必须同步这里的 rgb 值。
  accentOverlay: 'rgba(55, 148, 255, 0.25)',
  // 输入框焦点外框的柔化蓝：比 accent 更浅，避免深色底上外框过重。
  focusRing: '#6cb6ff',
  status: '#007acc',
  overlay: 'rgba(0, 0, 0, 0.5)',
  spacing1: '4px',
  spacing2: '8px',
  spacing3: '12px'
});
