import { describe, expect, it } from 'vitest';
import { isExternalUrlAllowed } from '../loadFix/external-url';

describe('外部链接白名单', () => {
  it('放行 http / https / mailto', () => {
    expect(isExternalUrlAllowed('https://example.com')).toBe(true);
    expect(isExternalUrlAllowed('http://example.com')).toBe(true);
    expect(isExternalUrlAllowed('mailto:a@b.com')).toBe(true);
  });

  it('拒绝 file://、自定义协议与超长地址', () => {
    expect(isExternalUrlAllowed('file:///etc/passwd')).toBe(false);
    expect(isExternalUrlAllowed('javascript:alert(1)')).toBe(false);
    expect(isExternalUrlAllowed('vscode:extension/x')).toBe(false);
    expect(isExternalUrlAllowed(`https://example.com/${'a'.repeat(2100)}`)).toBe(false);
    expect(isExternalUrlAllowed('')).toBe(false);
  });
});
