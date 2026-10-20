import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js';
// editor.api.js 只带了 format 一个贡献模块，查找与剪贴板必须显式引入：
// 否则对应 action 根本不会注册，getAction(...)?.run() 会静默变成空操作（右键菜单点了没反应）。
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController.js';
import 'monaco-editor/esm/vs/editor/contrib/clipboard/browser/clipboard.js';
// 查找/替换面板、代码折叠、悬停操作条等 UI 的图标是 codicon 私有区字形，
// 只有 @font-face 生效时才能显示；不引这个 CSS，图标会全变成方框（tofu）。
// 图标字形本身由 Monaco 的 getIconsStyleSheet 在运行时注入，这里只缺字体。
import 'monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon.css';
import 'monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon-modifiers.css';
import type { DocumentController } from '../core/document-controller';
import type { Preferences } from '../../shared/protocol';
import { toMonacoOptions } from './monaco-options';

let jsonLanguageRegistered = false;

// 只暴露我们真正用到的编辑动作：菜单只负责转发，语义仍由 Monaco 保证。
export type EditorCommand =
  | 'editor.action.clipboardCutAction'
  | 'editor.action.clipboardCopyAction'
  | 'editor.action.clipboardPasteAction'
  | 'editor.action.selectAll'
  | 'undo'
  | 'redo'
  | 'actions.find'
  | 'editor.action.startFindReplaceAction';

export class MonacoAdapter {
  private editor: monaco.editor.IStandaloneCodeEditor | undefined;
  private model: monaco.editor.ITextModel | undefined;
  private changeSubscription: monaco.IDisposable | undefined;

  attach(element: HTMLElement, document: DocumentController, preferences: Preferences): void {
    this.dispose();
    registerJsonTokenizer();

    this.model = monaco.editor.createModel(
      document.value,
      languageFor(document.uri)
    );
    this.editor = monaco.editor.create(element, {
      model: this.model,
      theme: 'vs-dark',
      automaticLayout: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      // 关掉 Monaco 自带右键菜单：工作台统一用项目自己的 ContextMenu，避免两套外观并存。
      contextmenu: false,
      ...toMonacoOptions(preferences)
    });

    this.changeSubscription = this.model.onDidChangeContent((event) => {
      if (event.isFlush) return;

      const edits = event.changes.map((change) => ({
        startUtf16: this.model?.getOffsetAt({
          lineNumber: change.range.startLineNumber,
          column: change.range.startColumn
        }) ?? 0,
        endUtf16: this.model?.getOffsetAt({
          lineNumber: change.range.endLineNumber,
          column: change.range.endColumn
        }) ?? 0,
        text: change.text
      }));

      try {
        document.applyEdits(edits);
      } catch {
        this.model?.setValue(document.value);
      }
    });
  }

  focus(): void {
    this.editor?.focus();
  }

  // 偏好变化时只更新选项，不重建编辑器（重建会丢光标与撤销栈）。
  setOptions(preferences: Preferences): void {
    this.editor?.updateOptions(toMonacoOptions(preferences));
  }

  runCommand(command: EditorCommand): void {
    // 从菜单按钮触发时焦点已离开编辑器，而 Monaco 的剪贴板等动作依赖编辑器焦点，先还焦点再执行。
    this.editor?.focus();
    this.editor?.getAction(command)?.run();
  }

  // 菜单粘贴走这里：文本由主进程读出后传入。type 命令天然支持多光标与替换当前选区，语义等同粘贴。
  insertText(text: string): void {
    this.editor?.focus();
    this.editor?.trigger('clipboard', 'type', { text });
  }

  // 多光标下任意一个非空选区就算有内容，剪切/复制才有意义。
  hasSelection(): boolean {
    return this.editor?.getSelections()?.some((selection) => !selection.isEmpty()) ?? false;
  }

  // SearchMatch 的 column 是 0-based，Monaco 位置是 1-based，且必须钳制到模型范围内。
  reveal(line: number, column: number): void {
    if (!this.editor || !this.model) return;
    const lineNumber = Math.min(Math.max(line, 1), this.model.getLineCount());
    const position = {
      lineNumber,
      column: Math.min(Math.max(column + 1, 1), this.model.getLineMaxColumn(lineNumber))
    };
    this.editor.revealLineInCenter(lineNumber);
    this.editor.setPosition(position);
    this.editor.focus();
  }

  dispose(): void {
    this.changeSubscription?.dispose();
    this.editor?.dispose();
    this.model?.dispose();
    this.changeSubscription = undefined;
    this.editor = undefined;
    this.model = undefined;
  }

  find(query = ''): void {
    if (!this.editor || !this.model) return;
    if (query.length > 0) {
      this.editor.setSelection(this.model.getFullModelRange());
      this.editor.trigger('find-controller', 'actions.find', { searchString: query });
      return;
    }
    this.editor.getAction('actions.find')?.run();
  }
}

function registerJsonTokenizer(): void {
  if (jsonLanguageRegistered) return;
  jsonLanguageRegistered = true;
  monaco.languages.register({ id: 'json' });
  monaco.languages.setMonarchTokensProvider('json', {
    tokenizer: {
      root: [
        [/"(?:[^"\\]|\\.)*"(?=\s*:)/, 'key'],
        [/"(?:[^"\\]|\\.)*"/, 'string'],
        [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'],
        [/\b(?:true|false|null)\b/, 'keyword'],
        [/[{}\[\],:]/, 'delimiter']
      ]
    }
  });
}

function languageFor(uri: string): string {
  const extension = uri.split('.').pop()?.toLowerCase();
  if (extension === 'ts' || extension === 'tsx') return 'typescript';
  if (extension === 'js' || extension === 'jsx' || extension === 'mjs' || extension === 'cjs') return 'javascript';
  if (extension === 'json') return 'json';
  if (extension === 'md' || extension === 'markdown') return 'markdown';
  return 'plaintext';
}
