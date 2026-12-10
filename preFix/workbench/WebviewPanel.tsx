import { useEffect, useMemo, useRef } from 'react';
import * as stylex from '@stylexjs/stylex';
import { editorAPI } from '../api/editor-api';
import { styles } from '../styles/workbench.stylex';

export interface ExtensionWebview {
  panelId: string;
  title: string;
  html: string;
}

// Webview 面板：只负责把扩展的 HTML 放进沙箱 iframe，并在两侧转发消息。
// 沙箱不带 allow-same-origin：iframe 拿不到父页面 DOM，只能通过 postMessage 说话。
export function WebviewPanel({ panel, onClose }: {
  panel: ExtensionWebview;
  onClose: () => void;
}): JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null);
  const srcDoc = useMemo(() => withBridge(panel.html, panel.panelId), [panel.html, panel.panelId]);

  // iframe → 宿主：扩展脚本用 acquireVsCodeApi().postMessage 发回来。
  useEffect(() => {
    const listener = (event: MessageEvent): void => {
      const data = event.data as { source?: string; panelId?: string; message?: unknown } | undefined;
      if (!data || data.source !== 'extension-webview' || data.panelId !== panel.panelId) return;
      void editorAPI.postWebviewMessage(panel.panelId, data.message).catch(() => undefined);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [panel.panelId]);

  // 宿主 → iframe：只转发发给本面板的消息。
  useEffect(() => editorAPI.onExtensionEvent((event) => {
    if (event.type !== 'webview' || event.panelId !== panel.panelId) return;
    if (event.action === 'message') {
      frame.current?.contentWindow?.postMessage({ source: 'extension-host', message: event.message }, '*');
    } else if (event.action === 'reveal') {
      frame.current?.focus();
    }
  }), [panel.panelId]);

  return (
    <section {...stylex.props(styles.webviewPanel)} aria-label={panel.title}>
      <header {...stylex.props(styles.webviewHeader)}>
        <strong>{panel.title}</strong>
        <button type="button" onClick={onClose} {...stylex.props(styles.extensionPrimaryAction)}>关闭</button>
      </header>
      {panel.html.length > 0 ? (
        <iframe
          ref={frame}
          title={panel.title}
          sandbox="allow-scripts allow-forms"
          srcDoc={srcDoc}
          {...stylex.props(styles.webviewFrame)}
        />
      ) : (
        // 先等扩展把 HTML 写进来再挂 iframe：空 srcDoc 再更新成几十 KB 的内容时，
        // 沙箱 iframe 可能不重新解析，表现为一片空白。
        <p {...stylex.props(styles.panelEmpty)}>正在加载扩展页面…</p>
      )}
    </section>
  );
}

// 在扩展 HTML 前面注入 VS Code 的 webview 桥；扩展脚本本身不用改。
function withBridge(html: string, panelId: string): string {
  const id = JSON.stringify(panelId);
  const bridge = `<script>(function(){
    window.acquireVsCodeApi = function () {
      return {
        postMessage: function (message) {
          parent.postMessage({ source: 'extension-webview', panelId: ${id}, message: message }, '*');
        },
        getState: function () { return undefined; },
        setState: function () {}
      };
    };
  })();</script>`;
  // 扩展的 HTML 默认没有样式；给一份浅色基线，避免白底 iframe 里出现白字。
  const baseStyle = `<style>
    :root { color-scheme: light; }
    html, body { margin: 0; padding: 12px; background: #ffffff; color: #1f2328; font-family: system-ui, -apple-system, sans-serif; font-size: 13px; line-height: 1.6; }
    a { color: #0969da; }
    pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    pre { background: #f6f8fa; padding: 12px; overflow: auto; border-radius: 6px; }
    img { max-width: 100%; }
  </style>`;
  return bridge + baseStyle + html;
}
