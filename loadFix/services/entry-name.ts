import {
  checkEntryName,
  checkEntryPath,
  ENTRY_NAME_MAX_BYTES,
  ENTRY_PATH_MAX_BYTES,
  type EntryNameIssueCode
} from '../../shared/entry-name';

/**
 * 主进程侧的错误文案：保持既有中文报错不变（IPC 异常直接透传给用户），
 * 判定逻辑统一来自 shared/entry-name，与渲染层的实时校验同一口径。
 */
const ISSUE_MESSAGES: Record<EntryNameIssueCode, string> = {
  empty: '文件名不能为空',
  whitespaceOnly: '文件名不能只包含空白字符',
  startsWithSlash: '文件名不能以 / 或 \\ 开头',
  dot: '文件名不能是 . 或 ..',
  edgeWhitespace: '文件名首尾不能包含空白字符',
  slash: '文件名不能包含 / 或 \\',
  reservedChar: '文件名不能包含 : * ? " < > | 中的任意字符',
  tooLong: `文件名过长（UTF-8 编码后不能超过 ${ENTRY_NAME_MAX_BYTES} 字节）`,
  invalidSegment: '路径中存在无效的文件夹或文件名',
  tooLongPath: `路径过长（UTF-8 编码后不能超过 ${ENTRY_PATH_MAX_BYTES} 字节）`
};

// 跨平台安全的文件名校验：宁可严格，也不要让一个在 macOS 合法、到 Windows 就炸的名字落盘。
export function assertValidEntryName(name: string): void {
  const issue = checkEntryName(name);
  if (issue) throw new Error(ISSUE_MESSAGES[issue.code]);
}

/** 新建条目的路径校验：允许相对子路径（a/b.ts），其余规则与 assertValidEntryName 同源。 */
export function assertValidEntryPath(name: string): void {
  const issue = checkEntryPath(name);
  if (issue) throw new Error(ISSUE_MESSAGES[issue.code]);
}
