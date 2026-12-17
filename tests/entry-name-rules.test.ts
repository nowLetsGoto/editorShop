import { describe, expect, it } from 'vitest';
import { checkEntryName, checkEntryPath, normalizeEntryName } from '../shared/entry-name';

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

describe('checkEntryPath', () => {
  it('单段路径与原单名规则完全一致', () => {
    expect(checkEntryPath('a.txt')).toBeNull();
    expect(checkEntryPath('.')).toEqual({ code: 'dot' });
    expect(checkEntryPath(' a')).toEqual({ code: 'edgeWhitespace' });
  });

  it('允许相对子路径（/ 与 \\ 两种分隔符）', () => {
    expect(checkEntryPath('a/b/c.ts')).toBeNull();
    expect(checkEntryPath('a\\b\\c.ts')).toBeNull();
    expect(checkEntryPath('a/b/')).toBeNull();
  });

  it('拒绝绝对路径、空段、. / .. 段与非法段', () => {
    expect(checkEntryPath('/a')).toEqual({ code: 'startsWithSlash' });
    expect(checkEntryPath('\\a')).toEqual({ code: 'startsWithSlash' });
    expect(checkEntryPath('a//b')).toEqual({ code: 'invalidSegment' });
    expect(checkEntryPath('a/../b')).toEqual({ code: 'invalidSegment' });
    expect(checkEntryPath('a/./b')).toEqual({ code: 'invalidSegment' });
    expect(checkEntryPath('a/b:c')).toEqual({ code: 'invalidSegment' });
  });
});
