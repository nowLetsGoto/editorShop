import { describe, expect, it } from 'vitest';
import { checkEntryName, normalizeEntryName } from '../shared/entry-name';

describe('normalizeEntryName', () => {
  it('去掉首尾制表符与尾部路径分隔符，不动普通空格', () => {
    expect(normalizeEntryName('\tfoo\t')).toBe('foo');
    expect(normalizeEntryName('dir/')).toBe('dir');
    expect(normalizeEntryName('dir\\')).toBe('dir');
    expect(normalizeEntryName('foo ')).toBe('foo ');
  });
});

describe('checkEntryName', () => {
  it('按约定返回问题码', () => {
    expect(checkEntryName('')).toEqual({ code: 'empty' });
    expect(checkEntryName('  ')).toEqual({ code: 'whitespaceOnly' });
    expect(checkEntryName('.')).toEqual({ code: 'dot' });
    expect(checkEntryName('..')).toEqual({ code: 'dot' });
    expect(checkEntryName('/a')).toEqual({ code: 'startsWithSlash' });
    expect(checkEntryName('\\a')).toEqual({ code: 'startsWithSlash' });
    expect(checkEntryName(' a')).toEqual({ code: 'edgeWhitespace' });
    expect(checkEntryName('a/b')).toEqual({ code: 'slash' });
    expect(checkEntryName('a:b')).toEqual({ code: 'reservedChar' });
    expect(checkEntryName('a'.repeat(256))).toEqual({ code: 'tooLong' });
    expect(checkEntryName('a.txt')).toBeNull();
  });
});
