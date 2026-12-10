import type { ExtensionTextEdit } from '../../shared/protocol';
import { modelForUri } from './model-registry';

/**
 * 把扩展的编辑一次性应用到打开着的模型。
 * 返回应用后的全文（宿主据此更新文档快照）；模型不在编辑器里时返回 undefined。
 *
 * 这里刻意不 import monaco：主包一旦静态引入 monaco，就会和懒加载的编辑器
 * 各自打出一份 Monaco（两套服务注册表），CodeLens 之类会报「未知服务」。
 * 编辑操作接受结构化 range，用普通对象即可。
 */
export function applyExtensionEdits(uri: string, edits: ExtensionTextEdit[]): string | undefined {
  const model = modelForUri(uri);
  if (!model) return undefined;
  if (edits.length === 0) return model.getValue();

  const operations = edits.map((edit) => ({
    range: {
      startLineNumber: edit.line,
      startColumn: edit.column,
      endLineNumber: edit.endLine,
      endColumn: edit.endColumn
    },
    text: edit.newText,
    forceMoveMarkers: true
  }));

  // 一次 push：撤销栈里是一步，不会出现「撤销一半」的中间态。
  // 注意：光标回调返回 null 时 pushEditOperations 也返回 null，但编辑已经生效，
  // 所以结果只看模型内容，不看返回值。
  model.pushEditOperations([], operations, () => null);
  return model.getValue();
}
