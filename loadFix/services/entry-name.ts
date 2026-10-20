const MAX_NAME_BYTES = 255;

// 跨平台安全的文件名校验：宁可严格，也不要让一个在 macOS 合法、到 Windows 就炸的名字落盘。
export function assertValidEntryName(name: string): void {
  if (name.length === 0) throw new Error('文件名不能为空');
  if (name.trim().length === 0) throw new Error('文件名不能只包含空白字符');
  if (name === '.' || name === '..') throw new Error('文件名不能是 . 或 ..');
  if (name !== name.trim()) throw new Error('文件名首尾不能包含空白字符');
  if (/[/\\\0]/.test(name)) throw new Error('文件名不能包含 / 或 \\');
  if (/[:*?"<>|]/.test(name)) throw new Error('文件名不能包含 : * ? " < > | 中的任意字符');
  if (Buffer.byteLength(name, 'utf8') > MAX_NAME_BYTES) {
    throw new Error(`文件名过长（UTF-8 编码后不能超过 ${MAX_NAME_BYTES} 字节）`);
  }
}
