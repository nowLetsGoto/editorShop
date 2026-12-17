import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEME_IDS, defaultPreferences, isThemeId, resolveThemeId } from '../shared/protocol';
import { THEME_PALETTES } from '../preFix/styles/themes.stylex';
import { monacoThemeDefinition } from '../preFix/editor/monaco-theme-definition';

describe('主题标识', () => {
  it('内置主题包含暗色、深蓝、亮色与跟随系统，默认暗色', () => {
    expect(THEME_IDS).toEqual(['dark', 'midnight', 'light', 'system']);
    expect(DEFAULT_THEME).toBe('dark');
    expect(defaultPreferences.theme).toBe('dark');
  });

  it('白名单只接受内置主题，旧版 default 与未知值都归一为暗色', () => {
    for (const id of THEME_IDS) expect(isThemeId(id)).toBe(true);
    for (const value of ['default', 'solarized', '', 1, null, undefined]) {
      expect(isThemeId(value)).toBe(false);
      expect(resolveThemeId(value)).toBe('dark');
    }
    expect(resolveThemeId('light')).toBe('light');
  });
});

describe('主题色板', () => {
  it('三套具体主题的每个颜色变量都齐全且非空', () => {
    const paletteKeys = Object.keys(THEME_PALETTES.dark).sort();
    expect(paletteKeys).toEqual([
      'accent', 'accentOverlay', 'background', 'border', 'elevated', 'focusRing',
      'muted', 'overlay', 'panel', 'status', 'tab', 'text'
    ]);
    for (const theme of ['dark', 'midnight', 'light'] as const) {
      expect(Object.keys(THEME_PALETTES[theme]).sort()).toEqual(paletteKeys);
      for (const [key, value] of Object.entries(THEME_PALETTES[theme])) {
        expect(value, `${theme}.${key}`).not.toBe('');
      }
    }
  });

  it('暗色主题与 tokens 的默认深色保持一致', () => {
    expect(THEME_PALETTES.dark.background).toBe('#1e1e1e');
    expect(THEME_PALETTES.dark.text).toBe('#d4d4d4');
  });
});

describe('Monaco 主题映射', () => {
  it('深色系继承 vs-dark，亮色继承 vs，且不自建语法规则', () => {
    const dark = monacoThemeDefinition('dark');
    expect(dark.base).toBe('vs-dark');
    expect(dark.inherit).toBe(true);
    expect(dark.rules).toEqual([]);
    expect(monacoThemeDefinition('midnight').base).toBe('vs-dark');
    expect(monacoThemeDefinition('light').base).toBe('vs');
  });

  it('编辑器背景、前景、选区与行号颜色与共享色板同源', () => {
    for (const theme of ['dark', 'midnight', 'light'] as const) {
      const definition = monacoThemeDefinition(theme);
      const palette = THEME_PALETTES[theme];
      expect(definition.colors?.['editor.background'], `${theme}.background`).toBe(palette.background);
      expect(definition.colors?.['editor.foreground'], `${theme}.foreground`).toBe(palette.text);
      expect(definition.colors?.['editor.selectionBackground'], `${theme}.selection`).toBe(palette.accentOverlay);
      expect(definition.colors?.['editorLineNumber.foreground'], `${theme}.lineNumber`).toBe(palette.muted);
    }
  });
});
