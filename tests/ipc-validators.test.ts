import { describe, expect, it } from 'vitest';
import { validatePreferences } from '../loadFix/ipc/validators';

// 显示语言走 Preferences 通道：白名单校验放行合法值、允许字段缺失、拒绝非法值。
describe('偏好设置中的显示语言校验', () => {
  const base = {
    fontSize: 14,
    wordWrap: false,
    lineNumbers: true,
    tabSize: 4 as const,
    theme: 'dark' as const,
    gitBlameInline: true,
    autoSave: 'onBlur' as const
  };

  it('接受两个受支持的 locale', () => {
    expect(() => validatePreferences({ ...base, locale: 'zh-CN' })).not.toThrow();
    expect(() => validatePreferences({ ...base, locale: 'en' })).not.toThrow();
  });

  it('允许 locale 字段缺失，以兼容旧版本配置文件', () => {
    expect(() => validatePreferences({ ...base })).not.toThrow();
  });

  it('拒绝白名单之外的 locale 值', () => {
    for (const locale of ['ja', 'zh', 'EN', '', 1, null, {}]) {
      expect(() => validatePreferences({ ...base, locale })).toThrow('显示语言无效');
    }
  });
});

// 主题同样走 Preferences 通道：只放行内置主题，旧版 'default' 与未知值一律拒绝。
describe('偏好设置中的主题校验', () => {
  const base = {
    fontSize: 14,
    wordWrap: false,
    lineNumbers: true,
    tabSize: 4 as const,
    theme: 'dark' as const,
    gitBlameInline: true,
    autoSave: 'onBlur' as const,
    locale: 'zh-CN' as const
  };

  it('接受四个内置主题', () => {
    for (const theme of ['dark', 'midnight', 'light', 'system']) {
      expect(() => validatePreferences({ ...base, theme })).not.toThrow();
    }
  });

  it('拒绝旧版 default 与白名单之外的取值', () => {
    for (const theme of ['default', 'solarized', '', 1, null, {}]) {
      expect(() => validatePreferences({ ...base, theme })).toThrow('主题无效');
    }
  });
});
