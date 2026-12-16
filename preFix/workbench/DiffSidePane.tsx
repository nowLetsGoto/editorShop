import { useEffect, useLayoutEffect, useRef } from 'react';
import * as stylex from '@stylexjs/stylex';
import type * as monacoTypes from 'monaco-editor/esm/vs/editor/editor.api.js';
import type { GitLineRange } from '../../shared/protocol';
import { blameDecorations } from '../editor/blame-decoration';
import { createDiffGapZones, type DiffGapZones } from '../editor/diff-gap-zones';
import { languageFor } from '../editor/language';
import { MONACO_SCROLLBAR } from '../editor/scrollbar';
import { styles } from '../styles/workbench.stylex';
import type { BlameProvider } from './EditorPane';
import type { DiffGap } from './diff-gap';
import { attachScrollLink, type ScrollLink } from './scroll-sync';
import { useT } from '../i18n/I18nProvider';

export type DiffSide = 'original' | 'modified';

// 差异的其中一个固定 side。左右 pane 同时挂载；该组件仅承载只读快照，
// 实际工作区文件由 EditorPane 承载，不能通过这个只读视图写回。
export function DiffSidePane({ uri, text, ranges, gaps, revealLine, revealNonce, side, fontSize, notice, blame, blameSource, blameRevision, scrollLink }: {
  uri: string;
  text: string;
  ranges: GitLineRange[];
  /** 对侧有内容、这一侧缺行的地方：补斜线占位，两侧总高才对齐。 */
  gaps: DiffGap[];
  /** 打开/切换差异时滚到这一行：两侧各自滚到自己的第一处改动，位置才对得上。 */
  revealLine?: number;
  /** 只用来让「同一行再点一次」也算一次新请求；不参与定位计算。 */
  revealNonce?: number;
  side: DiffSide;
  fontSize: number;
  /** 截断、二进制之类的说明，显示在顶部，不影响正文。 */
  notice?: string;
  /** 快照也显示行内 blame；source/revision 决定查哪一份内容。 */
  blame?: BlameProvider;
  /** 与 blame 搭配：'index' 查索引，'commit' 查 revision 指定的历史提交。 */
  blameSource?: 'index' | 'commit';
  /** blameSource 为 'commit' 时必填。 */
  blameRevision?: string;
  /** 两侧共享的滚动链路：左右一起滚，改动点才看得清。 */
  scrollLink?: ScrollLink;
}): JSX.Element {
  const t = useT();
  // Monaco 异步创建的失败提示用 ref 取当前语言，不把 t 塞进 effect 依赖重建编辑器。
  const tRef = useRef(t);
  tRef.current = t;
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monacoTypes.editor.IStandaloneCodeEditor | undefined>(undefined);
  const modelRef = useRef<monacoTypes.editor.ITextModel | undefined>(undefined);
  const monacoRef = useRef<typeof monacoTypes | undefined>(undefined);
  const decorationsRef = useRef<monacoTypes.editor.IEditorDecorationsCollection | undefined>(undefined);
  const gapZonesRef = useRef<DiffGapZones | undefined>(undefined);
  const blameDecorationsRef = useRef<monacoTypes.editor.IEditorDecorationsCollection | undefined>(undefined);
  const blameRequestRef = useRef(0);
  // Monaco 可能晚于 React 挂载完成；异步创建时始终读取最新 props。
  const snapshotRef = useRef({ uri, text, fontSize, ranges, gaps, revealLine, side });
  snapshotRef.current = { uri, text, fontSize, ranges, gaps, revealLine, side };
  const blameRef = useRef({ blame, blameSource, blameRevision });
  blameRef.current = { blame, blameSource, blameRevision };
  const scrollLinkRef = useRef(scrollLink);
  scrollLinkRef.current = scrollLink;

  // 光标行变化时取该行 blame：只读快照同样能看出「这行是谁改的」。
  const requestBlame = (lineNumber: number): void => {
    const requestId = blameRequestRef.current + 1;
    blameRequestRef.current = requestId;
    const { blame: provider, blameSource: source, blameRevision: revision } = blameRef.current;
    const monaco = monacoRef.current;
    const editor = editorRef.current;
    if (!provider || !monaco || !editor) {
      blameDecorationsRef.current?.clear();
      return;
    }
    void provider(lineNumber, source ?? 'index', revision)
      .then((info) => {
        // 光标可能已经移走：只认最后一次请求的结果。
        if (requestId !== blameRequestRef.current) return;
        if (!info) {
          blameDecorationsRef.current?.clear();
          return;
        }
        const maxColumn = editor.getModel()?.getLineMaxColumn(lineNumber) ?? 1;
        blameDecorationsRef.current?.set(blameDecorations(monaco, lineNumber, maxColumn, info));
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let disposed = false;
    let editor: monacoTypes.editor.IStandaloneCodeEditor | undefined;
    let model: monacoTypes.editor.ITextModel | undefined;
    let cursorSubscription: monacoTypes.IDisposable | undefined;
    let scrollSubscription: { dispose(): void } | undefined;

    void import('../editor/monaco-runtime')
      .then(({ monaco }) => {
        if (disposed) return;
        const snapshot = snapshotRef.current;
        monacoRef.current = monaco;
        model = monaco.editor.createModel(snapshot.text, languageFor(snapshot.uri));
        // 主题是 Monaco 全局状态：省略 theme 继承当前全局主题，
        // 否则打开差异视图就会把扩展主题重置成 vs-dark。
        editor = monaco.editor.create(host, {
          model,
          readOnly: true,
          // 只开 readOnly 只是拦住编辑；domReadOnly 才会给 textarea 加 readonly，
          // 输入法、读屏和「不可编辑」的可访问语义才对得上。
          domReadOnly: true,
          automaticLayout: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          fontSize: snapshot.fontSize,
          renderLineHighlight: 'none',
          // 保留 Monaco 原生右键菜单：复制、全选直接可用，不必再自建一套只读菜单。
          contextmenu: true,
          // 行内 blame 的详情要能用鼠标选中复制提交 id。
          hover: { sticky: true },
          // 与侧栏、主编辑器同宽同细，差异视图两侧才不会比别处粗一圈。
          scrollbar: MONACO_SCROLLBAR
        });
        editorRef.current = editor;
        modelRef.current = model;
        decorationsRef.current = editor.createDecorationsCollection(buildDecorations(monaco, snapshot.ranges, snapshot.side));
        gapZonesRef.current = createDiffGapZones(editor);
        gapZonesRef.current.apply(snapshot.gaps);
        blameDecorationsRef.current = editor.createDecorationsCollection();
        cursorSubscription = editor.onDidChangeCursorPosition((event) => requestBlame(event.position.lineNumber));
        requestBlame(editor.getPosition()?.lineNumber ?? 1);
        const link = scrollLinkRef.current;
        if (link) scrollSubscription = attachScrollLink(editor, link);
        if (snapshot.revealLine !== undefined) editor.revealLineInCenter(snapshot.revealLine);
      })
      .catch(() => {
        if (!disposed) host.textContent = tRef.current('diff.viewFailed');
      });

    return () => {
      disposed = true;
      cursorSubscription?.dispose();
      scrollSubscription?.dispose();
      gapZonesRef.current?.dispose();
      editor?.dispose();
      model?.dispose();
      editorRef.current = undefined;
      modelRef.current = undefined;
      decorationsRef.current = undefined;
      gapZonesRef.current = undefined;
      blameDecorationsRef.current = undefined;
      monacoRef.current = undefined;
    };
  }, []);

  // 开关切换时立刻生效：关掉就清空，打开就补当前行。
  useEffect(() => {
    if (!blame) {
      blameRequestRef.current += 1;
      blameDecorationsRef.current?.clear();
      return;
    }
    requestBlame(editorRef.current?.getPosition()?.lineNumber ?? 1);
  }, [blame, blameRevision]);

  // 更新内容与语言在绘制前同步完成，loading/error 切换不会短暂露出旧文件正文。
  useLayoutEffect(() => {
    const model = modelRef.current;
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (model && model.getValue() !== text) model.setValue(text);
    if (model && monaco && model.getLanguageId() !== languageFor(uri)) {
      monaco.editor.setModelLanguage(model, languageFor(uri));
    }
    editor?.updateOptions({ fontSize });
  }, [text, uri, fontSize]);

  // 只换标色时不动编辑器：重建会丢滚动位置；绘制前更新避免跨文件短暂错标。
  useLayoutEffect(() => {
    const monaco = monacoRef.current;
    if (!monaco) return;
    decorationsRef.current?.set(buildDecorations(monaco, ranges, side));
  }, [ranges, side]);

  // 占位同样只换 zone，不重建编辑器；换文件后文本先变，这里必须跟着重算。
  useLayoutEffect(() => {
    gapZonesRef.current?.apply(gaps);
  }, [gaps, text]);

  // 切到另一个文件时编辑器不会重建，滚动位置会留在上一个文件上：
  // 这里滚回本次改动的第一处，并通过滚动链路把可编辑侧一起带过去。
  // revealNonce 只负责「同一行再点一次」时把 effect 重新触发一次，本身不参与定位。
  useEffect(() => {
    if (revealLine === undefined) return;
    editorRef.current?.revealLineInCenter(revealLine);
  }, [revealLine, revealNonce, text]);

  return (
    <section {...stylex.props(styles.diffPane)} aria-label={t('diff.aria', { title: uri })}>
      {notice && <p {...stylex.props(styles.diffNotice)}>{notice}</p>}
      <div ref={hostRef} {...stylex.props(styles.diffBody)} />
    </section>
  );
}

// 整行底色：改动前用红、改动后用绿，与主流编辑器的删除/新增配色一致。
// 区间是 end 不含，所以要退到最后一行的行首，否则会把下一行也染上。
function buildDecorations(
  monaco: typeof monacoTypes,
  ranges: GitLineRange[],
  side: DiffSide
): monacoTypes.editor.IModelDeltaDecoration[] {
  const className = side === 'original' ? 'diff-line-removed' : 'diff-line-added';
  return ranges.map((range) => ({
    range: new monaco.Range(range.start, 1, Math.max(range.start, range.end - 1), 1),
    options: { isWholeLine: true, className }
  }));
}
