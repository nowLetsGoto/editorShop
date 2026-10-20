import type { Preferences } from '../../shared/protocol';

export interface MonacoOptions {
  fontSize: number;
  wordWrap: 'on' | 'off';
  lineNumbers: 'on' | 'off';
  tabSize: number;
}

// 偏好到 Monaco 选项的映射单独成纯函数：适配器只负责调用，映射本身可单测。
export function toMonacoOptions(preferences: Preferences): MonacoOptions {
  return {
    fontSize: preferences.fontSize,
    wordWrap: preferences.wordWrap ? 'on' : 'off',
    lineNumbers: preferences.lineNumbers ? 'on' : 'off',
    tabSize: preferences.tabSize
  };
}
