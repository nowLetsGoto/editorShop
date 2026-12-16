import { describe, expect, it } from 'vitest';
import { replaceInLine } from '../loadFix/services/search-matcher';
import type { ReplaceOptions } from '../shared/protocol';

const options = (overrides: Partial<ReplaceOptions> = {}): ReplaceOptions => ({
  query: 'foo',
  replacement: 'bar',
  matchCase: false,
  matchWholeWord: false,
  useRegex: false,
  ...overrides
});

describe('replaceInLine', () => {
  it('替换同一行内的多次命中并正确计数', () => {
    expect(replaceInLine('foo foo foo', options())).toEqual({ text: 'bar bar bar', count: 3 });
  });

  it('无命中时原样返回且计数为 0', () => {
    expect(replaceInLine('nothing', options())).toEqual({ text: 'nothing', count: 0 });
  });

  it('空查询不触碰内容', () => {
    expect(replaceInLine('foo', options({ query: '' }))).toEqual({ text: 'foo', count: 0 });
  });

  it('matchCase 关闭时忽略大小写，开启时只命中精确大小写', () => {
    expect(replaceInLine('Foo foo', options()).count).toBe(2);
    expect(replaceInLine('Foo foo', options({ matchCase: true }))).toEqual({ text: 'Foo bar', count: 1 });
  });

  it('全字匹配不会替换单词内部的子串', () => {
    expect(replaceInLine('foo foobar foo', options({ matchWholeWord: true }))).toEqual({
      text: 'bar foobar bar',
      count: 2
    });
  });

  it('字面量模式下替换文本里的特殊字符原样写入', () => {
    expect(replaceInLine('a.b', options({ query: 'a.b', replacement: '$&$1' }))).toEqual({
      text: '$&$1',
      count: 1
    });
  });

  it('字面量模式下查询里的正则元字符按字面匹配', () => {
    expect(replaceInLine('a.b axb', options({ query: 'a.b' }))).toEqual({ text: 'bar axb', count: 1 });
  });

  it('正则模式支持 $& 与捕获组引用', () => {
    expect(replaceInLine('id=42', options({ query: 'id=(\\d+)', replacement: '[$1]', useRegex: true }))).toEqual({
      text: '[42]',
      count: 1
    });
    expect(replaceInLine('abc', options({ query: 'b', replacement: '<$&>', useRegex: true }))).toEqual({
      text: 'a<b>c',
      count: 1
    });
  });

  it('正则模式支持 $$ 转义成单个 $', () => {
    expect(replaceInLine('abc', options({ query: 'b', replacement: '$$', useRegex: true }))).toEqual({
      text: 'a$c',
      count: 1
    });
  });

  it('不存在的捕获组保留原样，不会写成 undefined', () => {
    expect(replaceInLine('abc', options({ query: 'b', replacement: '$9', useRegex: true }))).toEqual({
      text: 'a$9c',
      count: 1
    });
  });

  it('零宽匹配不插入内容也不计数', () => {
    expect(replaceInLine('abc', options({ query: 'x*', replacement: '-', useRegex: true }))).toEqual({
      text: 'abc',
      count: 0
    });
    expect(replaceInLine('abc', options({ query: '^', replacement: '>', useRegex: true }))).toEqual({
      text: 'abc',
      count: 0
    });
  });

  it('替换为空串等于删除', () => {
    expect(replaceInLine('afoob', options({ replacement: '' }))).toEqual({ text: 'ab', count: 1 });
  });

  it('非法正则抛出可读错误', () => {
    expect(() => replaceInLine('abc', options({ query: '(', useRegex: true }))).toThrow(/正则表达式无效/);
  });
});
