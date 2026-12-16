import { monaco } from './monaco-runtime';
import type { DocumentController } from '../core/document-controller';
import type { GitBlameLine, GitLineRange, Preferences } from '../../shared/protocol';
import { toMonacoOptions } from './monaco-options';
import { MONACO_SCROLLBAR } from './scrollbar';
import { languageFor } from './language';
import { blameDecorations } from './blame-decoration';
import { createDiffGapZones, type DiffGapZones } from './diff-gap-zones';
import { attachScrollLink, type ScrollLink } from '../workbench/scroll-sync';
import type { DiffGap } from '../workbench/diff-gap';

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
  private blameProvider: ((line: number) => Promise<GitBlameLine | null>) | undefined;
  private blameDecorations: monaco.editor.IEditorDecorationsCollection | undefined;
  private blameSubscription: monaco.IDisposable | undefined;
  private blameRequestId = 0;
  private diffDecorations: monaco.editor.IEditorDecorationsCollection | undefined;
  private gapZones: DiffGapZones | undefined;
  /** attach 之前下发的占位先存着，编辑器建好后补上。 */
  private diffGaps: readonly DiffGap[] = [];
  private scrollLink: ScrollLink | undefined;
  private scrollSubscription: { dispose(): void } | undefined;
  private blurHandler: (() => void) | undefined;
  private blurSubscription: monaco.IDisposable | undefined;

  /** 与只读快照共享滚动：两侧一起滚，改动点才对得上。 */
  setScrollLink(link: ScrollLink | undefined): void {
    this.scrollLink = link;
    this.scrollSubscription?.dispose();
    this.scrollSubscription = this.editor && link ? attachScrollLink(this.editor, link) : undefined;
  }

  /** 编辑器失去焦点时通知上层（自动保存用）。 */
  setBlurHandler(handler: (() => void) | undefined): void {
    this.blurHandler = handler;
    this.blurSubscription?.dispose();
    this.blurSubscription = this.editor && handler
      ? this.editor.onDidBlurEditorText(() => this.blurHandler?.())
      : undefined;
  }

  attach(element: HTMLElement, document: DocumentController, preferences: Preferences): void {
    this.dispose();

    this.model = monaco.editor.createModel(
      document.value,
      languageFor(document.uri)
    );
    // Monaco 的主题是全局状态（monaco.editor.setTheme 对所有编辑器生效）：
    // create 时省略 theme 才能继承当前全局主题，写死 'vs-dark' 会在切页签/重开文件时
    // 覆盖掉已经生效的主题。
    this.editor = monaco.editor.create(element, {
      model: this.model,
      automaticLayout: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      // 关掉 Monaco 自带右键菜单：工作台统一用项目自己的 ContextMenu，避免两套外观并存。
      contextmenu: false,
      // 行内 blame 的详情要能用鼠标选中复制提交 id，所以悬停面板不能一离开文本就消失。
      hover: { sticky: true },
      // 与侧栏、差异视图共用同一套滚动条尺寸（10/6），全应用只保留一种观感。
      scrollbar: MONACO_SCROLLBAR,
      ...toMonacoOptions(preferences)
    });

    if (this.scrollLink) this.scrollSubscription = attachScrollLink(this.editor, this.scrollLink);
    if (this.blurHandler) this.blurSubscription = this.editor.onDidBlurEditorText(() => this.blurHandler?.());

    this.gapZones = createDiffGapZones(this.editor);
    this.gapZones.apply(this.diffGaps);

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

  /**
   * 磁盘内容替换当前正文：setValue 是 flush 事件，不会回写成用户编辑，
   * 撤销栈随模型重置——这正是外部重载的语义。
   */
  replaceContent(text: string): void {
    if (!this.model || this.model.getValue() === text) return;
    this.model.setValue(text);
  }

  // 偏好变化时只更新选项，不重建编辑器（重建会丢光标与撤销栈）。
  setOptions(preferences: Preferences): void {
    this.editor?.updateOptions(toMonacoOptions(preferences));
  }

  // 行内 blame：只装饰光标所在行，用注入文本（after）呈现，不往模型里写任何字符。
  setBlameProvider(provider: ((line: number) => Promise<GitBlameLine | null>) | undefined): void {
    this.blameProvider = provider;
    this.blameSubscription?.dispose();
    this.blameSubscription = undefined;
    this.blameRequestId += 1;
    if (!this.editor) return;
    this.blameDecorations ??= this.editor.createDecorationsCollection();
    if (!provider) {
      this.blameDecorations.clear();
      return;
    }
    this.blameSubscription = this.editor.onDidChangeCursorPosition((event) => {
      this.refreshBlame(event.position.lineNumber);
    });
    this.refreshBlame(this.editor.getPosition()?.lineNumber ?? 1);
  }

  // 工作区差异的绿色标色：右侧是可编辑的真实文档，改动行由 Git 面板算出后下发。
  // 与 blame 不同，这里不跟光标走，整份文件的改动行一次标完。
  setDiffRanges(ranges: GitLineRange[] | undefined): void {
    if (!this.editor) return;
    this.diffDecorations ??= this.editor.createDecorationsCollection();
    if (!ranges || ranges.length === 0) {
      this.diffDecorations.clear();
      return;
    }
    this.diffDecorations.set(ranges.map((range) => ({
      // 区间 end 不含：退到最后一行的行首，否则会多染一行。
      range: new monaco.Range(range.start, 1, Math.max(range.start, range.end - 1), 1),
      options: { isWholeLine: true, className: 'diff-line-added' }
    })));
  }

  // 「改动前」多出来的那几行在这里没有对应内容：补斜线占位，两侧总高才对齐。
  setDiffGaps(gaps: readonly DiffGap[] | undefined): void {
    this.diffGaps = gaps ?? [];
    this.gapZones?.apply(this.diffGaps);
  }

  private refreshBlame(lineNumber: number): void {
    const provider = this.blameProvider;
    if (!provider) return;
    const requestId = this.blameRequestId + 1;
    this.blameRequestId = requestId;
    void provider(lineNumber)
      .then((info) => {
        // 光标可能已经移走：只认最后一次请求的结果。
        if (requestId !== this.blameRequestId) return;
        const decorations = this.blameDecorations;
        if (!decorations) return;
        if (!info) {
          decorations.clear();
          return;
        }
        const maxColumn = this.model?.getLineMaxColumn(lineNumber) ?? 1;
        decorations.set(blameDecorations(monaco, lineNumber, maxColumn, info));
      })
      .catch(() => undefined);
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

  // 只滚动、不动光标也不抢焦点：差异双栏打开时要靠它把两侧对齐到各自的改动处。
  revealLine(line: number): void {
    if (!this.editor || !this.model) return;
    this.editor.revealLineInCenter(Math.min(Math.max(line, 1), this.model.getLineCount()));
  }

  dispose(): void {
    this.blameRequestId += 1;
    this.blameSubscription?.dispose();
    this.blameDecorations?.clear();
    this.diffDecorations?.clear();
    this.gapZones?.dispose();
    this.changeSubscription?.dispose();
    this.scrollSubscription?.dispose();
    this.blurSubscription?.dispose();
    this.editor?.dispose();
    this.model?.dispose();
    this.changeSubscription = undefined;
    this.scrollSubscription = undefined;
    this.blurSubscription = undefined;
    this.blameSubscription = undefined;
    this.blameDecorations = undefined;
    this.blameProvider = undefined;
    this.gapZones = undefined;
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

