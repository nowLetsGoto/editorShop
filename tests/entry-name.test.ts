import { describe, expect, it } from 'vitest';
import { assertValidEntryName } from '../loadFix/services/entry-name';

describe('assertValidEntryName', () => {
  it('接受常规文件名（含中文与空格）', () => {
    for (const name of ['a.txt', '中文 文件.md', '.gitignore', 'a b']) {
      expect(() => assertValidEntryName(name)).not.toThrow();
    }
  });

  it('拒绝空名与纯空白', () => {
    expect(() => assertValidEntryName('')).toThrow('文件名不能为空');
    expect(() => assertValidEntryName('   ')).toThrow('文件名不能只包含空白字符');
  });

  it('拒绝 . 与 ..', () => {
    expect(() => assertValidEntryName('.')).toThrow('文件名不能是 . 或 ..');
    expect(() => assertValidEntryName('..')).toThrow('文件名不能是 . 或 ..');
  });

  it('拒绝首尾空白', () => {
    expect(() => assertValidEntryName(' a')).toThrow('文件名首尾不能包含空白字符');
    expect(() => assertValidEntryName('a ')).toThrow('文件名首尾不能包含空白字符');
  });

  it('拒绝路径分隔符', () => {
    expect(() => assertValidEntryName('a/b')).toThrow('文件名不能包含 / 或 \\');
    expect(() => assertValidEntryName('a\\b')).toThrow('文件名不能包含 / 或 \\');
  });

  it('拒绝跨平台非法字符', () => {
    for (const char of [':', '*', '?', '"', '<', '>', '|']) {
      expect(() => assertValidEntryName(`a${char}b`)).toThrow('文件名不能包含 : * ? " < > | 中的任意字符');
    }
  });

  it('按 UTF-8 字节数拒绝超长名（中文按字节算）', () => {
    expect(() => assertValidEntryName('a'.repeat(256))).toThrow('文件名过长');
    // 85 个中文 = 255 字节，刚好允许；86 个 = 258 字节，超限
    expect(() => assertValidEntryName('中'.repeat(85))).not.toThrow();
    expect(() => assertValidEntryName('中'.repeat(86))).toThrow('文件名过长');
  });
});
