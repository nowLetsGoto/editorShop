import type * as monaco from 'monaco-editor';
import type { DocumentController } from '../core/document-controller';
import { languageFor } from './language';

interface PooledModel {
  model: monaco.editor.ITextModel;
  /** 统一成无参释放函数：Monaco 订阅返回 IDisposable，DocumentController 订阅直接返回函数。 */
  disposables: Array<() => void>;
}

/**
 * 文档文本模型池：一份打开的文档只对应一个 Monaco model，所有编辑视图共享它。
 * 因此切换标签不会丢撤销栈，同一文档分屏时两侧也天然实时同步；
 * model 生命周期跟随文档本身（关闭文档才释放），而不是随编辑视图卸载销毁。
 *
 * 性能要点：本模块对 Monaco 只做类型引用，运行时在 acquire 里动态 import，
 * 避免静态导入把整套 Monaco 拉进入口 chunk，让空窗口不加载编辑器运行时。
 */
export class DocumentModelPool {
  private readonly entries = new Map<string, PooledModel>();
  private readonly loading = new Map<string, Promise<monaco.editor.ITextModel>>();
  /** 加载期间文档就被关闭的 id：加载完成后立刻丢弃新 model，避免泄漏。 */
  private readonly revoked = new Set<string>();

  /** 取得（必要时异步加载 Monaco 并创建）文档对应的唯一 model；已存在时直接复用。 */
  async acquire(document: DocumentController): Promise<monaco.editor.ITextModel> {
    const existing = this.entries.get(document.id);
    if (existing) return existing.model;
    const pending = this.loading.get(document.id);
    if (pending) return pending;

    const promise = this.createEntry(document).finally(() => {
      this.loading.delete(document.id);
    });
    this.loading.set(document.id, promise);
    return promise;
  }

  private async createEntry(document: DocumentController): Promise<monaco.editor.ITextModel> {
    const { monaco: runtime } = await import('./monaco-runtime');
    const model = runtime.editor.createModel(document.value, languageFor(document.uri));

    // 加载 Monaco 期间文档可能已被关闭：直接销毁 model，不让它泄漏在池外。
    if (this.revoked.delete(document.id)) {
      model.dispose();
      return model;
    }

    // 只有这一处监听编辑：多个视图共享同一 model，编辑事件不会重复回写 DocumentController。
    const modelSubscription = model.onDidChangeContent((event) => {
      if (event.isFlush) return;
      const edits = event.changes.map((change) => ({
        startUtf16: model.getOffsetAt({ lineNumber: change.range.startLineNumber, column: change.range.startColumn }),
        endUtf16: model.getOffsetAt({ lineNumber: change.range.endLineNumber, column: change.range.endColumn }),
        text: change.text
      }));
      try {
        document.applyEdits(edits);
      } catch {
        // 编辑范围非法（例如多视图竞争导致版本落后）：回滚到控制器认可的文本。
        model.setValue(document.value);
      }
    });

    // 只有磁盘重载才会递增 externalRevision：此时把新内容刷进共享 model，所有视图自动同步。
    // 普通编辑也会触发订阅回调，按版本号过滤可避免每次按键都做整文比较（大文件下开销明显）。
    let seenExternalRevision = document.externalRevision;
    const documentSubscription = document.subscribe(() => {
      if (document.externalRevision === seenExternalRevision) return;
      seenExternalRevision = document.externalRevision;
      if (model.getValue() !== document.value) model.setValue(document.value);
    });

    this.entries.set(document.id, {
      model,
      disposables: [() => modelSubscription.dispose(), documentSubscription]
    });
    return model;
  }

  /** 文档关闭时释放 model；存在正在加载的请求时标记撤销，避免加载完成后泄漏。 */
  release(documentId: string): void {
    const entry = this.entries.get(documentId);
    if (!entry) {
      if (this.loading.has(documentId)) this.revoked.add(documentId);
      return;
    }
    for (const dispose of entry.disposables) dispose();
    entry.model.dispose();
    this.entries.delete(documentId);
  }
}

/** 全应用唯一实例：与 DocumentRegistry 同生命周期。 */
export const documentModels = new DocumentModelPool();
