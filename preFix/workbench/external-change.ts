export type ExternalChangeDecision =
  | { kind: 'ignore' }
  | { kind: 'reload' }
  | { kind: 'notify'; message: string };

export const DELETED_NOTICE = '磁盘文件已被删除或移动；编辑器中的内容仍然保留。';
const DIRTY_NOTICE = '磁盘文件已变化。当前未保存内容已保留；保存时将检查冲突。';

/**
 * fs.watch 只是线索，不是结论：macOS 上连读取文件都可能触发一次事件，
 * 照单全收就会出现「切换文件时提示磁盘已变化」。
 *
 * `knownText` 必须是文档已知的磁盘基线（不是含未保存编辑的正文），
 * 否则用户改过还没保存时，一次伪事件就会被误判成「磁盘变了」。
 * 内容没变就什么也不做；干净文档静默重载；有未保存内容才提示，且提示不打断操作。
 */
export function decideExternalChange(input: {
  dirty: boolean;
  knownText: string;
  currentText: string;
}): ExternalChangeDecision {
  if (input.currentText === input.knownText) return { kind: 'ignore' };
  return input.dirty ? { kind: 'notify', message: DIRTY_NOTICE } : { kind: 'reload' };
}
