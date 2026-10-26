import { useEffect, useRef } from 'react';
import * as stylex from '@stylexjs/stylex';
import type * as monacoTypes from 'monaco-editor/esm/vs/editor/editor.api.js';
import { styles } from '../styles/workbench.stylex';
import { MONACO_SCROLLBAR } from '../editor/scrollbar';
import { IconClose } from './icons';

let diffLanguageReady = false;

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
        registerDiffLanguage(monaco);
        model = monaco.editor.createModel(text, 'diff');
        editor = monaco.editor.create(host, {
          model,
          theme: 'diff-dark',
          readOnly: true,
          automaticLayout: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          fontSize,
          renderLineHighlight: 'none',
          contextmenu: false,
          // 与左侧面板的原生滚动条同宽同细，否则差异视图里那两条会明显更粗。
          scrollbar: MONACO_SCROLLBAR
        });

        // 统一 diff 的第一处改动以 `@@` 开头；没有 hunk（例如只有二进制提示）就停在顶部。
        if (revealFirstHunk) {
          const hunkLine = model.getLinesContent().findIndex((line) => line.startsWith('@@'));
          if (hunkLine >= 0) editor.revealLineInCenter(hunkLine + 1);
        }
      })
      .catch(() => {
        if (!disposed) host.textContent = '差异视图加载失败';
      });

    return () => {
      disposed = true;
      editor?.dispose();
      model?.dispose();
    };
  }, [text, fontSize, revealFirstHunk]);

  return (
    <section {...stylex.props(styles.diffPane)} aria-label={`差异：${title}`}>
      <header {...stylex.props(styles.diffHeader)}>
        <span {...stylex.props(styles.diffTitle)}>{title}</span>
        {subtitle && <span {...stylex.props(styles.diffSubtitle)}>{subtitle}</span>}
        <button type="button" aria-label="关闭差异视图" title="关闭" {...stylex.props(styles.diffClose)} onClick={onClose}>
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
  monaco.editor.defineTheme('diff-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'inserted', foreground: '7ec699' },
      { token: 'deleted', foreground: 'e2777a' },
      { token: 'keyword', foreground: '569cd6' },
      { token: 'comment', foreground: '6a9955' }
    ],
    colors: {}
  });
}
