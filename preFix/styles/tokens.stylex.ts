import * as stylex from '@stylexjs/stylex';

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
  status: '#007acc',
  overlay: 'rgba(0, 0, 0, 0.5)',
  spacing1: '4px',
  spacing2: '8px',
  spacing3: '12px'
});
