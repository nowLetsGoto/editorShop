import { describe, expect, it } from 'vitest';
import { createLineMatcher } from '../loadFix/services/search-matcher';
import type { SearchOptions } from '../shared/protocol';

const options = (overrides: Partial<SearchOptions> = {}): SearchOptions => ({
  query: 'cat',
  matchCase: false,
  matchWholeWord: false,
  useRegex: false,
  ...overrides
});

const columns = (line: string, overrides: Partial<SearchOptions> = {}): number[] =>
  createLineMatcher(options(overrides))(line, 1).map((match) => match.column);

describe('createLineMatcher — 字面量模式', () => {
  it('忽略大小写时不区分大小写', () => {
    expect(columns('Cat cat CAT')).toEqual([0, 4, 8]);
  });

  it('区分大小写时只匹配完全一致的字面量', () => {
    expect(columns('Cat cat CAT', { matchCase: true })).toEqual([4]);
  });

  it('全字匹配不命中更长单词，但命中被标点包围的单词', () => {
    expect(columns('category', { matchWholeWord: true })).toEqual([]);
    expect(columns('a cat.', { matchWholeWord: true })).toEqual([2]);
  });

  it('把正则元字符当作普通文本处理', () => {
    expect(columns('a.b a-b', { query: 'a.b' })).toEqual([0]);
  });

  it('一行内多处匹配都返回，且带列号与长度', () => {
    const matches = createLineMatcher(options())(  'cat cat', 3);

    expect(matches).toEqual([
      { line: 3, column: 0, length: 3, preview: 'cat cat', previewTruncated: false },
      { line: 3, column: 4, length: 3, preview: 'cat cat', previewTruncated: false }
    ]);
  });
});

describe('createLineMatcher — 正则模式', () => {
  it('按正则匹配并保留捕获语义', () => {
    expect(columns('a1 b22 c333', { query: '\\d+', useRegex: true })).toEqual([1, 4, 8]);
  });

  it('正则模式下的全字匹配用 \\b 界定', () => {
    expect(columns('category cat', { query: 'cat', useRegex: true, matchWholeWord: true })).toEqual([9]);
  });

  it('正则模式的 | 不会被全字边界拆散', () => {
    expect(columns('cat dog category', { query: 'cat|dog', useRegex: true, matchWholeWord: true })).toEqual([0, 4]);
  });
});

describe('createLineMatcher — 错误与边界', () => {
  it('空 query 抛错', () => {
    expect(() => createLineMatcher(options({ query: '' }))).toThrow('搜索关键字不能为空');
  });

  it('非法正则抛错且信息可读', () => {
    expect(() => createLineMatcher(options({ query: '(', useRegex: true }))).toThrow(/^正则表达式无效：/);
  });

  it('零宽正则（a*、^）不死循环', () => {
    expect(columns('aaa', { query: 'a*', useRegex: true })).toEqual([0]);
    expect(columns('abc', { query: '^', useRegex: true })).toEqual([]);
    expect(columns('aXa', { query: 'a*', useRegex: true })).toEqual([0, 2]);
  });

  it('其余零宽构造也必须终止且不产出零长命中', () => {
    for (const query of ['(?:)', 'x*?', '\\b', '$', '\\B']) {
      const matches = createLineMatcher(options({ query, useRegex: true }))('ab cd', 1);

      expect(matches.filter((match) => match.length === 0)).toHaveLength(0);
      expect(matches).toEqual([]);
    }
  });

  it('preview 截断时 column/length 仍相对整行', () => {
    const line = `${'x'.repeat(250)}needle${'y'.repeat(100)}`;
    const [match] = createLineMatcher(options({ query: 'needle' }))(line, 1);

    expect(line).toHaveLength(356);
    expect(match.column).toBe(250);
    expect(match.length).toBe(6);
    expect(match.previewTruncated).toBe(true);
    expect(match.preview).toHaveLength(301);
  });

  it('preview 超过 300 字符时截断并加省略号', () => {
    const long = 'x'.repeat(400);
    const [match] = createLineMatcher(options({ query: 'x', useRegex: true }))(long, 1);

    expect(match.preview).toHaveLength(301);
    expect(match.preview.endsWith('…')).toBe(true);
    expect(match.previewTruncated).toBe(true);
  });
});
