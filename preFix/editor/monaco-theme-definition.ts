import type * as monacoTypes from 'monaco-editor/esm/vs/editor/editor.api.js';
import type { ResolvedThemeId } from '../../shared/protocol';
import { THEME_PALETTES } from '../styles/themes.stylex';

/**
 * 把共享色板翻译成 Monaco 主题定义（纯函数，便于单测）。
 *
 * 只覆盖界面颜色（背景、前景、光标、选区、行号、浮层与输入框），语法着色交给 inherit
 * 继承内置 vs-dark / vs 的规则：这样外壳与编辑器始终共用 THEME_PALETTES 这一份色值，
 * 又不必自建几十条 tokenColors 规则。
 */
export function monacoThemeDefinition(theme: ResolvedThemeId): monacoTypes.editor.IStandaloneThemeData {
  const palette = THEME_PALETTES[theme];
  return {
    // 亮色主题继承浅色语法着色，其余主题继承深色语法着色。
    base: theme === 'light' ? 'vs' : 'vs-dark',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': palette.background,
      'editor.foreground': palette.text,
      'editorCursor.foreground': palette.accent,
      'editor.selectionBackground': palette.accentOverlay,
      'editorLineNumber.foreground': palette.muted,
      'editorLineNumber.activeForeground': palette.text,
      'editorGutter.background': palette.background,
      'editor.lineHighlightBorder': palette.border,
      'editorWidget.background': palette.panel,
      'editorWidget.border': palette.border,
      'editorHoverWidget.background': palette.panel,
      'editorHoverWidget.border': palette.border,
      'editorSuggestWidget.background': palette.panel,
      'editorSuggestWidget.border': palette.border,
      'editorSuggestWidget.selectedBackground': palette.elevated,
      'input.background': palette.tab,
      'input.border': palette.border,
      'focusBorder': palette.accent,
      'list.hoverBackground': palette.elevated,
      'list.activeSelectionBackground': palette.accentOverlay
    }
  };
}
