import { useEffect, useRef, useState } from 'react';
import type { DocumentController } from '../core/document-controller';
import type { EditorCommand, MonacoAdapter } from '../editor/monaco-adapter';
import type { BlameSource, ExtensionTextEdit, GitBlameLine, GitLineRange, Preferences } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { buildEditorMenu } from './editor-context-menu';
import type { ScrollLink } from './scroll-sync';
import type { DiffGap } from './diff-gap';

export interface RevealTarget {
  uri: string;
  line: number;
  column: number;
  nonce: number;
}

// blame 返回 null 表示「这行没有可归属的提交」（未跟踪文件、尚未提交的新行），
// 由适配器决定清空装饰而不是显示占位文本。
// source 决定读哪一份内容：可编辑编辑器用工作区，暂存快照用索引，历史提交用 commit + revision。
export type BlameProvider = (
  line: number,
  source?: BlameSource,
  revision?: string
) => Promise<GitBlameLine | null>;

export function EditorPane({ document, reveal, revealLine, revealNonce, preferences, blame, diffRanges, diffGaps, breakpoints, executionLine, fillAvailableSpace = false, scrollLink, onBlur, onSelectionChange, onContentChange, onToggleBreakpoint, extensionActions = [] }: {
  document: DocumentController | undefined;
  reveal?: RevealTarget;
  /** 只把视图滚到这一行（不动光标、不抢焦点）：差异双栏打开时两侧对齐用。 */
  revealLine?: number;
  /** 只用来让「同一行再点一次」也算一次新请求；不参与定位计算。 */
  revealNonce?: number;
  preferences: Preferences;
  blame?: BlameProvider;
  /** 该文件作为「改动后」一侧展示时要标绿的行；普通打开时为 undefined。 */
  diffRanges?: GitLineRange[];
  /** 「改动前」多出来的行：在这一侧补斜线占位，两侧总高才对齐。 */
  diffGaps?: DiffGap[];
  /** 该文件的断点行号（1 基）；由调试状态决定，编辑器只负责画红点。 */
  breakpoints?: number[];
  /** 当前暂停在这一行（1 基）：整行高亮，undefined 表示不标。 */
  executionLine?: number;
  /** Let the editor host fill an enclosing flex column, used by the nested diff group only. */
  fillAvailableSpace?: boolean;
  /** 与只读快照共享滚动（差异双栏用）。 */
  scrollLink?: ScrollLink;
  /** 编辑器失去焦点：上层据此自动保存。 */
  onBlur?: (document: DocumentController) => void;
  /** 扩展通过 menus.editor/context 贡献的动作。 */
  extensionActions?: ContextMenuItem[];
  /** 光标位置变化（1 基）：上层据此同步给扩展。 */
  onSelectionChange?: (line: number, column: number) => void;
  /** 内容变化（1 基范围）：上层去抖后把用户输入同步给扩展。 */
  onContentChange?: (changes: ExtensionTextEdit[]) => void;
  /** 点击断点栏：上层据此增删断点（行号 1 基）。 */
  onToggleBreakpoint?: (line: number) => void;
}): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const adapterRef = useRef<MonacoAdapter | undefined>(undefined);
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  // 适配器是异步 attach 的，用 ref 保留最新目标，attach 完成后才能补上跳转。
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  const revealLineRef = useRef(revealLine);
  revealLineRef.current = revealLine;
  // 同理：attach 完成前用户可能已经改过设置，用 ref 保证拿到最新的一份。
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;
  // blame 回调会随「切换文件 / 开关设置」变化，attach 时同样要取最新的一份。
  const blameRef = useRef(blame);
  blameRef.current = blame;
  const diffRangesRef = useRef(diffRanges);
  diffRangesRef.current = diffRanges;
  const diffGapsRef = useRef(diffGaps);
  diffGapsRef.current = diffGaps;
  const scrollLinkRef = useRef(scrollLink);
  scrollLinkRef.current = scrollLink;
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;
  const onSelectionChangeRef = useRef(onSelectionChange);
  onSelectionChangeRef.current = onSelectionChange;
  const onContentChangeRef = useRef(onContentChange);
  onContentChangeRef.current = onContentChange;
  // 断点与执行行同样可能在 attach 完成前就下发：先存 ref，建好编辑器再补。
  const breakpointsRef = useRef(breakpoints);
  breakpointsRef.current = breakpoints;
  const executionLineRef = useRef(executionLine);
  executionLineRef.current = executionLine;
  const onToggleBreakpointRef = useRef(onToggleBreakpoint);
  onToggleBreakpointRef.current = onToggleBreakpoint;

  useEffect(() => {
    const element = containerRef.current;
    if (!element || !document) return undefined;

    let disposed = false;
    let openFind: (() => void) | undefined;
    const onFind = (): void => openFind?.();
    const onFormat = (): void => adapterRef.current?.format();
    window.addEventListener('editor.find', onFind);
    window.addEventListener('editor.format', onFormat);

    void import('../editor/monaco-adapter').then(({ MonacoAdapter: Adapter }) => {
      if (disposed) return;
      const adapter = new Adapter();
      adapter.attach(element, document, preferencesRef.current);
      adapterRef.current = adapter;
      openFind = () => adapter.find();
      adapter.setBlameProvider(blameRef.current);
      adapter.setDiffRanges(diffRangesRef.current);
      adapter.setDiffGaps(diffGapsRef.current);
      adapter.setScrollLink(scrollLinkRef.current);
      adapter.setBlurHandler(() => onBlurRef.current?.(document));
      adapter.setSelectionHandler((line, column) => onSelectionChangeRef.current?.(line, column));
      adapter.setChangeHandler((changes) => onContentChangeRef.current?.(changes));
      adapter.setBreakpoints(breakpointsRef.current ?? []);
      adapter.setExecutionLine(executionLineRef.current);
      adapter.setBreakpointHandler(onToggleBreakpointRef.current
        ? (line) => onToggleBreakpointRef.current?.(line)
        : undefined);
      if (revealLineRef.current !== undefined) adapter.revealLine(revealLineRef.current);
      applyReveal(adapter, document.uri, revealRef.current);
    }).catch((error: unknown) => {
      // 吞掉原因会让人无从排查；至少把真实错误留在控制台。
      console.error('Monaco 编辑器加载失败', error);
      if (!disposed) element.textContent = 'Monaco 编辑器加载失败';
    });

    return () => {
      disposed = true;
      window.removeEventListener('editor.find', onFind);
      window.removeEventListener('editor.format', onFormat);
      adapterRef.current?.dispose();
      adapterRef.current = undefined;
    };
  }, [document]);

  // 磁盘重载是唯一需要回灌模型的路径：用户敲键时模型本身就是源头，不能反向覆盖。
  useEffect(() => {
    if (!document) return undefined;
    let seen = document.externalRevision;
    return document.subscribe(() => {
      if (document.externalRevision === seen) return;
      seen = document.externalRevision;
      adapterRef.current?.replaceContent(document.value);
    });
  }, [document]);

  // 偏好变化只更新编辑器选项，不重新 attach（重建会丢光标与撤销栈）。
  useEffect(() => {
    adapterRef.current?.setOptions(preferences);
  }, [preferences]);

  // 双栏会话切换时链路会换一条：重新挂到新的链路上。
  useEffect(() => {
    adapterRef.current?.setScrollLink(scrollLink);
  }, [scrollLink]);

  // blame 来源变化（换文件、切开关）单独下发，同样不重建编辑器。
  useEffect(() => {
    adapterRef.current?.setBlameProvider(blame);
  }, [blame]);

  // 差异标色同理：只换装饰，不重建编辑器，否则会丢光标与滚动位置。
  useEffect(() => {
    adapterRef.current?.setDiffRanges(diffRanges);
  }, [diffRanges]);

  // 缺行占位跟着同一份差异走，换文件或重新取到差异时一起更新。
  useEffect(() => {
    adapterRef.current?.setDiffGaps(diffGaps);
  }, [diffGaps]);

  // 断点变化只换装饰，不重建编辑器（重建会丢光标与撤销栈）。
  useEffect(() => {
    adapterRef.current?.setBreakpoints(breakpoints ?? []);
  }, [breakpoints]);

  // 当前执行行同理：继续运行后会被上层置为 undefined，这里随之清空高亮。
  useEffect(() => {
    adapterRef.current?.setExecutionLine(executionLine);
  }, [executionLine]);

  // 断点回调可能随文件切换变化：重新订阅即可，不必重建编辑器。
  useEffect(() => {
    adapterRef.current?.setBreakpointHandler(onToggleBreakpoint
      ? (line) => onToggleBreakpoint(line)
      : undefined);
  }, [onToggleBreakpoint]);

  // nonce 变化让「同一行点两次」也能再次跳转。
  useEffect(() => {
    if (!document) return;
    applyReveal(adapterRef.current, document.uri, reveal);
  }, [reveal, document]);

  // 换到另一处改动时两侧要落在同一处：只滚视图，不动光标（否则每次刷新都会跳光标）。
  // revealNonce 只负责「同一行再点一次」时把 effect 重新触发一次，本身不参与定位。
  useEffect(() => {
    if (revealLine !== undefined) adapterRef.current?.revealLine(revealLine);
  }, [revealLine, revealNonce, document]);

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
      <div
        ref={containerRef}
        {...stylex.props(styles.editor, fillAvailableSpace && styles.editorFillAvailableSpace)}
        aria-label="代码编辑器"
      />
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={buildEditorMenu(
            runEditorCommand,
            adapterRef.current?.hasSelection() ?? false,
            extensionActions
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
