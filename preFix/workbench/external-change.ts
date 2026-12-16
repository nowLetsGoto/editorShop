import type { Translate } from '../i18n/translate';

export type ExternalChangeDecision =
  | { kind: 'ignore' }
  | { kind: 'reload' }
  | { kind: 'notify'; message: string };

/** 文件被删除时的提示：接收 t 才能跟随当前语言，不能冻结在模块加载时。 */
export function deletedNotice(t: Translate): string {
  return t('notice.fileDeletedOnDisk');
}

/** 有未保存内容时的提示：同样按调用方语言即时翻译。 */
function dirtyNotice(t: Translate): string {
  return t('notice.fileChangedOnDisk');
}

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
}, t: Translate): ExternalChangeDecision {
  if (input.currentText === input.knownText) return { kind: 'ignore' };
  return input.dirty ? { kind: 'notify', message: dirtyNotice(t) } : { kind: 'reload' };
}
