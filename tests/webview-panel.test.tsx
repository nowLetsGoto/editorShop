import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// 组件在模块顶层拿 editorAPI；测试环境没有 window，用空实现替掉。
vi.mock('../preFix/api/editor-api', () => ({
  editorAPI: {
    postWebviewMessage: async () => ({ ok: true }),
    onExtensionEvent: () => () => undefined
  }
}));

const { WebviewPanel } = await import('../preFix/workbench/WebviewPanel');

const render = (html: string): string => renderToStaticMarkup(
  <WebviewPanel panel={{ panelId: 'demo.demo:panel:1', title: '提交图', html }} onClose={() => undefined} />
);

describe('Webview 面板', () => {
  it('用沙箱 iframe 承载扩展 HTML，且不带 allow-same-origin', () => {
    const markup = render('<h1>hello</h1>');

    expect(markup).toContain('sandbox="allow-scripts allow-forms"');
    expect(markup).not.toContain('allow-same-origin');
    expect(markup).toContain('提交图');
  });

  it('注入 acquireVsCodeApi 桥，消息带上面板 id', () => {
    const markup = render('<p>内容</p>');

    expect(markup).toContain('acquireVsCodeApi');
    expect(markup).toContain('extension-webview');
    expect(markup).toContain('demo.demo:panel:1');
    expect(markup).toContain('&lt;p&gt;内容&lt;/p&gt;');
  });
});
