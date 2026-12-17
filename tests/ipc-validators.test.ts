import { describe, expect, it } from 'vitest';
import { validateCreateEntryRequest, validatePreferences, validateReplaceRequest } from '../loadFix/ipc/validators';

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

// 批量替换走独立 IPC：选项与搜索同源，但多了替换文本与定向文件列表。
// 这些用例守住「替换真的会写盘」这条链路的入参边界。
describe('批量替换请求校验', () => {
  const base = {
    replaceId: 'r1',
    rootUri: '/tmp/root',
    grantId: 'g1',
    options: { query: 'a', matchCase: false, matchWholeWord: false, useRegex: false, replacement: 'b' }
  };

  it('接受最小合法请求', () => {
    expect(() => validateReplaceRequest(base)).not.toThrow();
  });

  it('允许空替换文本（等价于删除命中内容）', () => {
    expect(() => validateReplaceRequest({
      ...base,
      options: { ...base.options, replacement: '' }
    })).not.toThrow();
  });

  it('允许可选的定向文件与排除列表', () => {
    expect(() => validateReplaceRequest({
      ...base,
      fileUris: ['/tmp/root/a.txt'],
      excludeUris: ['/tmp/root/b.txt']
    })).not.toThrow();
  });

  it('拒绝缺失或超长的替换文本', () => {
    for (const replacement of [undefined, 1, null, 'x'.repeat(4097)]) {
      expect(() => validateReplaceRequest({
        ...base,
        options: { ...base.options, replacement }
      })).toThrow('替换内容无效');
    }
  });

  it('拒绝空查询与非法选项类型', () => {
    expect(() => validateReplaceRequest({
      ...base,
      options: { ...base.options, query: '' }
    })).toThrow();
    expect(() => validateReplaceRequest({
      ...base,
      options: { ...base.options, matchCase: 'yes' }
    })).toThrow('搜索选项无效');
  });

  it('拒绝空的定向文件列表（会变成静默不替换）', () => {
    expect(() => validateReplaceRequest({ ...base, fileUris: [] })).toThrow('替换文件列表无效');
  });

  it('拒绝非字符串元素与超量文件', () => {
    expect(() => validateReplaceRequest({ ...base, fileUris: [1] })).toThrow();
    const tooMany = Array.from({ length: 501 }, (_, index) => `/tmp/root/${index}.txt`);
    expect(() => validateReplaceRequest({ ...base, fileUris: tooMany })).toThrow('替换文件列表无效');
  });

  it('拒绝缺少 grantId 的请求', () => {
    const { grantId: _grantId, ...withoutGrant } = base;
    expect(() => validateReplaceRequest(withoutGrant)).toThrow();
  });
});

// 新建条目 IPC 入参：目录 uri、授权 id、名称与类型都必须合法。
describe('新建条目请求校验', () => {
  const base = { uri: '/tmp/root/src', grantId: 'g1', name: 'new.txt', kind: 'file' as const };

  it('接受文件与文件夹两种类型', () => {
    expect(() => validateCreateEntryRequest(base)).not.toThrow();
    expect(() => validateCreateEntryRequest({ ...base, name: 'dir', kind: 'directory' })).not.toThrow();
  });

  it('拒绝非法类型与缺失字段', () => {
    expect(() => validateCreateEntryRequest({ ...base, kind: 'symlink' })).toThrow('新建条目类型无效');
    expect(() => validateCreateEntryRequest({ ...base, name: '' })).toThrow();
    const { grantId: _grantId, ...withoutGrant } = base;
    expect(() => validateCreateEntryRequest(withoutGrant)).toThrow();
  });
});

describe('新建条目请求中的相对子路径', () => {
  const base = { uri: '/tmp/root', grantId: 'g1', name: 'a/b/c.ts', kind: 'file' as const };

  it('接受含分隔符的名称', () => {
    expect(() => validateCreateEntryRequest(base)).not.toThrow();
  });

  it('拒绝超过 4096 字符的入参（精确字节限制由共享规则负责）', () => {
    expect(() => validateCreateEntryRequest({ ...base, name: 'a'.repeat(4097) })).toThrow();
  });
});
