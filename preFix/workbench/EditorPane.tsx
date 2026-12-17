import { useEffect, useRef, useState } from 'react';
import type { DocumentController } from '../core/document-controller';
import type { EditorCommand, MonacoAdapter } from '../editor/monaco-adapter';
import { documentModels } from '../editor/document-model-pool';
import { readViewState, saveViewState } from './view-state-store';
import type { BlameSource, GitBlameLine, GitLineRange, Preferences } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { ContextMenu } from './ContextMenu';
import { buildEditorMenu } from './editor-context-menu';
import type { ScrollLink } from './scroll-sync';
import type { DiffGap } from './diff-gap';
import { useT } from '../i18n/I18nProvider';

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

export function EditorPane({ document, groupId, reveal, revealLine, revealNonce, preferences, blame, diffRanges, diffGaps, fillAvailableSpace = false, scrollLink, onBlur }: {
  document: DocumentController | undefined;
  /** 所在编辑组 id：视图状态按「组 + 文档」隔离，同一文档分屏时两组各自记光标与滚动。 */
  groupId: string;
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
  /** Let the editor host fill an enclosing flex column, used by the nested diff group only. */
  fillAvailableSpace?: boolean;
  /** 与只读快照共享滚动（差异双栏用）。 */
  scrollLink?: ScrollLink;
  /** 编辑器失去焦点：上层据此自动保存。 */
  onBlur?: (document: DocumentController) => void;
}): JSX.Element {
  const t = useT();
  // 适配器异步 attach，错误分支必须读最新语言，不能把它冻结在挂载那一刻。
  const tRef = useRef(t);
  tRef.current = t;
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

  useEffect(() => {
    const element = containerRef.current;
    // 二进制文件走占位分支，绝不挂载 Monaco：空模型会被当成可编辑文本。
    if (!element || !document || document.isBinary) return undefined;

    let disposed = false;
    let openFind: (() => void) | undefined;
    const onFind = (): void => openFind?.();
    window.addEventListener('editor.find', onFind);

    void import('../editor/monaco-adapter').then(async ({ MonacoAdapter: Adapter }) => {
      if (disposed) return;
      // model 由池按文档异步创建并共享，Monaco 运行时只在这里首次需要时才加载。
      const model = await documentModels.acquire(document);
      // 加载期间文档可能已被关闭并释放 model，此时不能再把已销毁的 model 绑到视图上。
      if (disposed || model.isDisposed()) return;
      const adapter = new Adapter();
      adapter.attach(element, model, preferencesRef.current);
      adapter.restoreViewState(readViewState(groupId, document.id));
      adapterRef.current = adapter;
      openFind = () => adapter.find();
      adapter.setBlameProvider(blameRef.current);
      adapter.setDiffRanges(diffRangesRef.current);
      adapter.setDiffGaps(diffGapsRef.current);
      adapter.setScrollLink(scrollLinkRef.current);
      adapter.setBlurHandler(() => onBlurRef.current?.(document));
      if (revealLineRef.current !== undefined) adapter.revealLine(revealLineRef.current);
      applyReveal(adapter, document.uri, revealRef.current);
    }).catch((error: unknown) => {
      // 吞掉原因会让人无从排查；至少把真实错误留在控制台。
      console.error(tRef.current('editor.monacoFailed'), error);
      if (!disposed) element.textContent = tRef.current('editor.monacoFailed');
    });

    return () => {
      disposed = true;
      window.removeEventListener('editor.find', onFind);
      // 切标签/收起组时保存视图状态：共享 model 仍活着，撤销栈也随之保留。
      saveViewState(groupId, document.id, adapterRef.current?.saveViewState());
      adapterRef.current?.dispose();
      adapterRef.current = undefined;
    };
  }, [document, groupId]);

  // 磁盘重载由 DocumentModelPool 同步到共享 model，所有绑定视图自动更新，无需视图层再订阅。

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

  if (document?.isBinary) {
    const name = document.uri.split(/[\\/]/).pop() ?? document.uri;
    return (
      <div
        role="status"
        {...stylex.props(styles.binaryPlaceholder, fillAvailableSpace && styles.editorFillAvailableSpace)}
      >
        {t('editor.binaryPlaceholder', { name })}
      </div>
    );
  }

  return (
    <>
      <div
        ref={containerRef}
        {...stylex.props(styles.editor, fillAvailableSpace && styles.editorFillAvailableSpace)}
        aria-label={t('editor.aria')}
      />
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={buildEditorMenu(
            runEditorCommand,
            adapterRef.current?.hasSelection() ?? false,
            t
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
