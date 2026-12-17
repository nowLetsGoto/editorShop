import type { MonacoAdapter } from '../editor/monaco-adapter';

/** 一个 Monaco 编辑器的视图状态（光标、选区、滚动、折叠）。 */
export type EditorViewState = NonNullable<ReturnType<MonacoAdapter['saveViewState']>>;

const states = new Map<string, EditorViewState>();

/**
 * 视图状态按「编辑组 + 文档 id」区分：文档 id 在重命名/另存为后保持不变，
 * 同一文档分屏到两个组时两组各自保留独立的光标与滚动位置。
 */
function keyOf(groupId: string, documentId: string): string {
  return `${groupId}\u0000${documentId}`;
}

export function readViewState(groupId: string, documentId: string): EditorViewState | undefined {
  return states.get(keyOf(groupId, documentId));
}

/** 只有拿到有效状态才写入，避免视图销毁时用 undefined 覆盖掉上一次保存的位置。 */
export function saveViewState(groupId: string, documentId: string, state: EditorViewState | null | undefined): void {
  if (!state) return;
  states.set(keyOf(groupId, documentId), state);
}

/** 文档关闭时清掉它在所有组里的视图状态，避免 Map 长期积累已关闭文档的状态。 */
export function clearViewStatesForDocument(documentId: string): void {
  const suffix = `\u0000${documentId}`;
  for (const key of [...states.keys()]) {
    if (key.endsWith(suffix)) states.delete(key);
  }
}
