import { useEffect, useRef } from 'react';
import * as stylex from '@stylexjs/stylex';
import type * as monacoTypes from 'monaco-editor/esm/vs/editor/editor.api.js';
import { styles } from '../styles/workbench.stylex';
import { MONACO_SCROLLBAR } from '../editor/scrollbar';
import { IconClose } from './icons';
import { useT } from '../i18n/I18nProvider';

let diffLanguageReady = false;

/**
 * 只读 diff 编辑器的创建选项。
 * 刻意不设 theme：Monaco 的主题是全局状态，create 传 theme 会调用全局 setTheme，
 * 关闭 diff 浮层后主编辑器重新 attach 时会继承这里的主题，把扩展主题顶掉。
 */
export function diffEditorOptions(fontSize: number): monacoTypes.editor.IStandaloneEditorConstructionOptions {
  return {
    readOnly: true,
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    fontSize,
    renderLineHighlight: 'none',
    contextmenu: false,
    // 与左侧面板的原生滚动条同宽同细，否则差异视图里那两条会明显更粗。
    scrollbar: MONACO_SCROLLBAR
  };
}

/**
 * 统一 diff 里 +/- 行的整行底色，替代原来 diff-dark 主题里的前景 token 配色。
 * 复用拆分 diff 视图已有的全局 CSS 类（preFix/styles/global.css），两处观感一致。
 */
export function diffLineDecorations(
  monaco: typeof monacoTypes,
  lines: readonly string[]
): monacoTypes.editor.IModelDeltaDecoration[] {
  const decorations: monacoTypes.editor.IModelDeltaDecoration[] = [];
  lines.forEach((line, index) => {
    // `--- a/x` / `+++ b/x` 是文件头，不是改动行，不染色。
    if (line.startsWith('--- ') || line.startsWith('+++ ')) return;
    const className = line.startsWith('+')
      ? 'diff-line-added'
      : line.startsWith('-') ? 'diff-line-removed' : undefined;
    if (!className) return;
    decorations.push({
      range: new monaco.Range(index + 1, 1, index + 1, 1),
      options: { isWholeLine: true, className }
    });
  });
  return decorations;
}

/** 建好只读 diff 编辑器：注册 diff 语言、上差异底色、按需定位首个 hunk。 */
export function mountDiffEditor(
  monaco: typeof monacoTypes,
  host: HTMLElement,
  text: string,
  fontSize: number,
  revealFirstHunk: boolean
): { editor: monacoTypes.editor.IStandaloneCodeEditor; model: monacoTypes.editor.ITextModel } {
  registerDiffLanguage(monaco);
  const model = monaco.editor.createModel(text, 'diff');
  // 省略 theme：继承当前全局主题（扩展主主题），不产生任何 setTheme 副作用。
  const editor = monaco.editor.create(host, { model, ...diffEditorOptions(fontSize) });
  const lines = model.getLinesContent();
  editor.createDecorationsCollection(diffLineDecorations(monaco, lines));

  // 统一 diff 的第一处改动以 `@@` 开头；没有 hunk（例如只有二进制提示）就停在顶部。
  if (revealFirstHunk) {
    const hunkLine = lines.findIndex((line) => line.startsWith('@@'));
    if (hunkLine >= 0) editor.revealLineInCenter(hunkLine + 1);
  }
  return { editor, model };
}

// 差异视图：用 Monaco 只读编辑器渲染统一 diff（git diff / git show 的原文）。
// 不自造 diff 渲染，是因为 git 的输出本身已包含上下文、行号与重命名信息。
export function DiffPane({ title, subtitle, text, fontSize, revealFirstHunk, onClose }: {
  title: string;
  subtitle?: string;
  text: string;
  fontSize: number;
  /** 从变更列表点进来时定位到第一处改动，省掉手动滚动。 */
  revealFirstHunk?: boolean;
  onClose: () => void;
}): JSX.Element {
  const t = useT();
  // 异步 import 的 catch 在挂载后执行，用 ref 取当前语言，避免重建 Monaco 实例。
  const tRef = useRef(t);
  tRef.current = t;
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let disposed = false;
    let editor: monacoTypes.editor.IStandaloneCodeEditor | undefined;
    let model: monacoTypes.editor.ITextModel | undefined;

    void import('../editor/monaco-runtime')
      .then(({ monaco }) => {
        if (disposed) return;
        const mounted = mountDiffEditor(monaco, host, text, fontSize, Boolean(revealFirstHunk));
        editor = mounted.editor;
        model = mounted.model;
      })
      .catch(() => {
        if (!disposed) host.textContent = tRef.current('diff.viewFailed');
      });

    return () => {
      disposed = true;
      editor?.dispose();
      model?.dispose();
    };
  }, [text, fontSize, revealFirstHunk]);

  return (
    <section {...stylex.props(styles.diffPane)} aria-label={t('diff.aria', { title })}>
      <header {...stylex.props(styles.diffHeader)}>
        <span {...stylex.props(styles.diffTitle)}>{title}</span>
        {subtitle && <span {...stylex.props(styles.diffSubtitle)}>{subtitle}</span>}
        <button type="button" aria-label={t('diff.closeView')} title={t('common.close')} {...stylex.props(styles.diffClose)} onClick={onClose}>
          <IconClose />
        </button>
      </header>
      <div ref={hostRef} {...stylex.props(styles.diffBody)} />
    </section>
  );
}

function registerDiffLanguage(monaco: typeof monacoTypes): void {
  if (diffLanguageReady) return;
  diffLanguageReady = true;
  monaco.languages.register({ id: 'diff' });
  monaco.languages.setMonarchTokensProvider('diff', {
    tokenizer: {
      root: [
        [/^\+.*$/, 'inserted'],
        [/^-.*$/, 'deleted'],
        [/^@@.*$/, 'keyword'],
        [/^(diff --git|index |new file mode|deleted file mode|similarity index|rename (from|to)).*$/, 'comment'],
        [/^(commit|Author|AuthorDate|Commit|CommitDate):.*$/, 'comment']
      ]
    }
  });
  // 不再 defineTheme('diff-dark')：单个只读视图不该改全局主题。
  // inserted/deleted 的区分改由 diffLineDecorations 的整行底色承担；
  // keyword(@@) / comment(文件头) 交给当前全局主题着色，仍然清晰可读。
}
