import { useEffect, useRef, useState } from 'react';
import type { DocumentController } from '../core/document-controller';
import type { EditorCommand, MonacoAdapter } from '../editor/monaco-adapter';
import type { Preferences } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { ContextMenu } from './ContextMenu';
import { buildEditorMenu } from './editor-context-menu';

export interface RevealTarget {
  uri: string;
  line: number;
  column: number;
  nonce: number;
}

export function EditorPane({ document, reveal, preferences }: {
  document: DocumentController | undefined;
  reveal?: RevealTarget;
  preferences: Preferences;
}): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const adapterRef = useRef<MonacoAdapter | undefined>(undefined);
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  // 适配器是异步 attach 的，用 ref 保留最新目标，attach 完成后才能补上跳转。
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  // 同理：attach 完成前用户可能已经改过设置，用 ref 保证拿到最新的一份。
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;

  useEffect(() => {
    const element = containerRef.current;
    if (!element || !document) return undefined;

    let disposed = false;
    let openFind: (() => void) | undefined;
    const onFind = (): void => openFind?.();
    window.addEventListener('editor.find', onFind);

    void import('../editor/monaco-adapter').then(({ MonacoAdapter: Adapter }) => {
      if (disposed) return;
      const adapter = new Adapter();
      adapter.attach(element, document, preferencesRef.current);
      adapterRef.current = adapter;
      openFind = () => adapter.find();
      applyReveal(adapter, document.uri, revealRef.current);
    }).catch(() => {
      if (!disposed) element.textContent = 'Monaco 编辑器加载失败';
    });

    return () => {
      disposed = true;
      window.removeEventListener('editor.find', onFind);
      adapterRef.current?.dispose();
      adapterRef.current = undefined;
    };
  }, [document]);

  // 偏好变化只更新编辑器选项，不重新 attach（重建会丢光标与撤销栈）。
  useEffect(() => {
    adapterRef.current?.setOptions(preferences);
  }, [preferences]);

  // nonce 变化让「同一行点两次」也能再次跳转。
  useEffect(() => {
    if (!document) return;
    applyReveal(adapterRef.current, document.uri, reveal);
  }, [reveal, document]);

  // 用捕获阶段监听：Monaco 内部也会处理 contextmenu 并可能阻止冒泡，
  // 挂 React 的冒泡事件有被吞掉的风险。容器在整个生命周期内不变，注册一次即可。
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;

    const handleContextMenu = (event: MouseEvent): void => {
      // 编辑器还没挂载（无文档或加载中）时不弹菜单，避免出现点不动的空壳。
      if (!adapterRef.current) return;
      event.preventDefault();
      setMenu({ x: event.clientX, y: event.clientY });
    };

    element.addEventListener('contextmenu', handleContextMenu, true);
    return () => element.removeEventListener('contextmenu', handleContextMenu, true);
  }, []);

  // 粘贴单独走「主进程读剪贴板 + insertText」：Electron 下 navigator.clipboard 不可靠。
  // 读取失败静默兜底，不弹错误、不影响其它命令。
  const runEditorCommand = (command: EditorCommand): void => {
    if (command !== 'editor.action.clipboardPasteAction') {
      adapterRef.current?.runCommand(command);
      return;
    }
    void editorAPI.readClipboardText()
      .then((result) => {
        if (result.text.length > 0) adapterRef.current?.insertText(result.text);
      })
      .catch(() => undefined);
  };

  return (
    <>
      <div ref={containerRef} {...stylex.props(styles.editor)} aria-label="代码编辑器" />
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={buildEditorMenu(
            runEditorCommand,
            adapterRef.current?.hasSelection() ?? false
          )}
          onClose={() => setMenu(undefined)}
        />
      )}
    </>
  );
}

function applyReveal(adapter: MonacoAdapter | undefined, uri: string, reveal: RevealTarget | undefined): void {
  if (!adapter || !reveal || reveal.uri !== uri) return;
  adapter.reveal(reveal.line, reveal.column);
}
