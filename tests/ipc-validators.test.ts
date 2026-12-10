import { describe, expect, it } from 'vitest';
import { validateDebugRequest, validateDebugStopRequest, validateDocumentTextRequest, validatePreferences } from '../loadFix/ipc/validators';

// CodeLens 与格式化共用这份校验，边界值在这里守住即可，两边不必各写一遍。
describe('文档文本请求校验', () => {
  const base = { languageId: 'typescript', uri: 'file:///repo/a.ts', text: 'const a = 1;' };

  it('接受合法请求，缩进参数可选', () => {
    expect(() => validateDocumentTextRequest(base)).not.toThrow();
    expect(() => validateDocumentTextRequest({ ...base, tabSize: 4, insertSpaces: false })).not.toThrow();
  });

  it('拒绝非法语言标识与超长正文', () => {
    expect(() => validateDocumentTextRequest({ ...base, languageId: 'bad id' })).toThrow('语言标识无效');
    expect(() => validateDocumentTextRequest({ ...base, text: 'x'.repeat(2_000_001) })).toThrow('文档内容超出语言服务上限');
  });

  it('缩进宽度只接受 1~8 的整数', () => {
    for (const tabSize of [0, 9, 2.5]) {
      expect(() => validateDocumentTextRequest({ ...base, tabSize })).toThrow('缩进宽度无效');
    }
  });

  it('缩进方式必须是布尔值', () => {
    expect(() => validateDocumentTextRequest({ ...base, insertSpaces: 'yes' })).toThrow('缩进方式无效');
  });
});

// 渲染层的调试请求会原样转给适配器：命令与参数形状必须在这里守住。
describe('调试请求校验', () => {
  const base = { sessionId: 'debug:1', command: 'stackTrace', arguments: { threadId: 1 } };

  it('接受白名单内的命令，arguments 可省略', () => {
    expect(() => validateDebugRequest(base)).not.toThrow();
    expect(() => validateDebugRequest({ sessionId: 'debug:12', command: 'threads' })).not.toThrow();
    expect(() => validateDebugRequest({ sessionId: 'debug:12', command: 'setBreakpoints', arguments: {} })).not.toThrow();
  });

  it('拒绝未知命令', () => {
    expect(() => validateDebugRequest({ ...base, command: 'launch' })).toThrow('调试命令无效');
    expect(() => validateDebugRequest({ ...base, command: '' })).toThrow('调试命令无效');
  });

  it('拒绝非法的会话标识', () => {
    expect(() => validateDebugRequest({ ...base, sessionId: 'debug:' })).toThrow('调试会话标识无效');
    expect(() => validateDebugRequest({ ...base, sessionId: 'session-1' })).toThrow('调试会话标识无效');
    expect(() => validateDebugRequest({ ...base, sessionId: 7 })).toThrow('调试会话标识无效');
  });

  it('arguments 必须是普通对象', () => {
    expect(() => validateDebugRequest({ ...base, arguments: [1, 2] })).toThrow('请求参数必须是对象');
    expect(() => validateDebugRequest({ ...base, arguments: 'threadId=1' })).toThrow('请求参数必须是对象');
  });

  it('停止请求只认会话标识', () => {
    expect(() => validateDebugStopRequest({ sessionId: 'debug:3' })).not.toThrow();
    expect(() => validateDebugStopRequest({ sessionId: 'debug:3', command: 'stop' })).not.toThrow();
    expect(() => validateDebugStopRequest({ sessionId: 'x' })).toThrow('调试会话标识无效');
    expect(() => validateDebugStopRequest(null)).toThrow('请求参数必须是对象');
  });
});

// 显示语言走 Preferences 通道：白名单校验放行合法值、允许字段缺失、拒绝非法值。
describe('偏好设置中的显示语言校验', () => {
  const base = {
    fontSize: 14,
    wordWrap: false,
    lineNumbers: true,
    tabSize: 4 as const,
    theme: 'default' as const,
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
