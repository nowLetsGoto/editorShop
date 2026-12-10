import { describe, expect, it } from 'vitest';
import { resolveWebviewPath, webviewResourceUrl } from '../loadFix/extensions/webview-uri';

const root = '/Users/demo/extensions/packages/demo.demo/1.0.0/extension';

describe('Webview 资源 URL', () => {
  it('扩展包内的文件映射成自定义协议，目录与文件名都编码', () => {
    expect(webviewResourceUrl('demo.demo', root, `${root}/media/logo.png`))
      .toBe('vscode-resource://extension/demo.demo/media/logo.png');
    expect(webviewResourceUrl('demo.demo', root, `${root}/media/my icon.png`))
      .toBe('vscode-resource://extension/demo.demo/media/my%20icon.png');
    expect(webviewResourceUrl('demo.demo', root, `file://${root}/dist/app.js`))
      .toBe('vscode-resource://extension/demo.demo/dist/app.js');
  });

  it('包外路径一律拒绝，避免泄露本机文件', () => {
    expect(webviewResourceUrl('demo.demo', root, '/etc/passwd')).toBeUndefined();
    expect(webviewResourceUrl('demo.demo', root, `${root}/../secret.txt`)).toBeUndefined();
    expect(webviewResourceUrl('demo.demo', root, root)).toBeUndefined();
  });
});

describe('Webview 资源路径还原', () => {
  it('把 URL 相对路径还原到扩展目录内', () => {
    expect(resolveWebviewPath(root, 'media/logo.png')).toBe(`${root}/media/logo.png`);
    expect(resolveWebviewPath(root, 'media/my%20icon.png')).toBe(`${root}/media/my icon.png`);
  });

  it('拒绝上跳与空路径', () => {
    expect(resolveWebviewPath(root, '../secret.txt')).toBeUndefined();
    expect(resolveWebviewPath(root, '')).toBeUndefined();
  });
});
