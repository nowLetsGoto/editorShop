import { describe, expect, it } from 'vitest';
import { isValidExtensionId, isValidVersion } from '../loadFix/extensions/extension-store';
import { isAllowedDownloadUrl } from '../loadFix/extensions/installer';

describe('扩展安装参数', () => {
  it('只接受 publisher.name 形式且禁止路径字符', () => {
    expect(isValidExtensionId('vscode.git')).toBe(true);
    expect(isValidExtensionId('redhat.java')).toBe(true);
    expect(isValidExtensionId('../etc/passwd')).toBe(false);
    expect(isValidExtensionId('vscode/git')).toBe(false);
    expect(isValidExtensionId('vscode..git')).toBe(false);
    expect(isValidExtensionId('')).toBe(false);
  });

  it('版本只允许字母数字与 . + -', () => {
    expect(isValidVersion('1.95.3')).toBe(true);
    expect(isValidVersion('2.0.0-beta.1')).toBe(true);
    expect(isValidVersion('../1.0.0')).toBe(false);
    expect(isValidVersion('1.0.0/../../x')).toBe(false);
  });
});

describe('下载地址白名单', () => {
  it('允许市场与它实际使用的 CDN', () => {
    expect(isAllowedDownloadUrl('https://open-vsx.org/api/vscode/git/1.95.3/file/vscode.git-1.95.3.vsix')).toBe(true);
    expect(isAllowedDownloadUrl('https://openvsx.eclipsecontent.org/vscode/git/1.95.3/vscode.git-1.95.3.vsix')).toBe(true);
  });

  it('拒绝其它主机、http 与非法地址', () => {
    expect(isAllowedDownloadUrl('https://example.com/a.vsix')).toBe(false);
    expect(isAllowedDownloadUrl('http://open-vsx.org/a.vsix')).toBe(false);
    expect(isAllowedDownloadUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedDownloadUrl('not a url')).toBe(false);
  });
});

describe('图标代理白名单', () => {
  it('只允许市场域名的 https 图标', async () => {
    const { isAllowedIconUrl } = await import('../loadFix/extensions/icon-proxy');
    expect(isAllowedIconUrl('https://open-vsx.org/api/vscode/git/1.95.3/file/git.png')).toBe(true);
    expect(isAllowedIconUrl('https://openvsx.eclipsecontent.org/x.png')).toBe(true);
    expect(isAllowedIconUrl('https://evil.example.com/x.png')).toBe(false);
    expect(isAllowedIconUrl('http://open-vsx.org/x.png')).toBe(false);
    expect(isAllowedIconUrl('file:///etc/passwd')).toBe(false);
  });
});
