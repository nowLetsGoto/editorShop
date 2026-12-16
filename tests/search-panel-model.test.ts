import { describe, expect, it } from 'vitest';
import { zhT } from '../preFix/i18n/translate';
import { canHighlight, describeOutcome } from '../preFix/workbench/search-panel-model';
import { createLineMatcher } from '../loadFix/services/search-matcher';
import type { SearchMatch, SearchOutcome } from '../shared/protocol';

const outcome = (overrides: Partial<SearchOutcome> = {}): SearchOutcome => ({
  files: [],
  scannedFiles: 0,
  truncated: false,
  cancelled: false,
  skipped: { binary: 0, unreadable: 0, tooLarge: 0 },
  ...overrides
});

const match = (overrides: Partial<SearchMatch> = {}): SearchMatch => ({
  line: 1,
  column: 0,
  length: 3,
  preview: 'needle',
  previewTruncated: false,
  ...overrides
});

describe('describeOutcome', () => {
  it('无结果时只报计数', () => {
    expect(describeOutcome(outcome(), zhT)).toBe('0 个文件中有 0 个结果');
  });

  it('有结果时汇总文件数与命中数', () => {
    const result = outcome({ files: [{ uri: '/a.txt', matches: [match(), match({ column: 8 })] }] });

    expect(describeOutcome(result, zhT)).toBe('1 个文件中有 2 个结果');
  });

  it('截断时明确提示', () => {
    expect(describeOutcome(outcome({ truncated: true }), zhT)).toBe('0 个文件中有 0 个结果；结果已截断（已达上限）');
  });

  it('取消时明确提示', () => {
    expect(describeOutcome(outcome({ cancelled: true }), zhT)).toBe('0 个文件中有 0 个结果；已取消');
  });

  it('跳过项非零时分类列出', () => {
    const result = outcome({ skipped: { binary: 1, tooLarge: 1, unreadable: 1 } });

    expect(describeOutcome(result, zhT)).toBe('0 个文件中有 0 个结果；已跳过 3 个文件（二进制 1 / 超限 1 / 不可读 1）');
  });

  it('多种后缀按截断、取消、跳过的顺序拼接', () => {
    const result = outcome({ truncated: true, cancelled: true, skipped: { binary: 2, tooLarge: 0, unreadable: 0 } });

    expect(describeOutcome(result, zhT)).toBe(
      '0 个文件中有 0 个结果；结果已截断（已达上限）；已取消；已跳过 2 个文件（二进制 2 / 超限 0 / 不可读 0）'
    );
  });
});

describe('canHighlight', () => {
  it('命中区间恰好贴到 preview 末尾时可高亮', () => {
    expect(canHighlight(match({ column: 5, length: 3 }), 8)).toBe(true);
  });

  it('命中区间超出 preview 长度时不可高亮', () => {
    expect(canHighlight(match({ column: 5, length: 3 }), 7)).toBe(false);
  });

  // 真实截断 preview = 300 个真实字符 + '…'，长度 301，可见长度只有 300。
  describe('preview 被截断时', () => {
    const previewLength = 301;
    const truncated = { previewTruncated: true, preview: `${'x'.repeat(300)}…` };

    it('命中末端正好落在可见字符数边界时可高亮', () => {
      expect(canHighlight(match({ ...truncated, column: 299, length: 1 }), previewLength)).toBe(true);
    });

    it('命中末端落在省略号上时不可高亮（QA 复现：300 个 x 之后搜 Z）', () => {
      expect(canHighlight(match({ ...truncated, column: 300, length: 1 }), previewLength)).toBe(false);
    });

    it('跨到省略号的多字符命中同样不可高亮', () => {
      expect(canHighlight(match({ ...truncated, column: 299, length: 2 }), previewLength)).toBe(false);
    });

    it('端到端：300 个 x 之后搜 Z 不会把省略号当成命中字符', () => {
      const line = `${'x'.repeat(300)}Z`;
      const [found] = createLineMatcher({ query: 'Z', matchCase: true, matchWholeWord: false, useRegex: false })(line, 1);

      expect(found.column).toBe(300);
      expect(found.length).toBe(1);
      expect(found.previewTruncated).toBe(true);
      expect(canHighlight(found, found.preview.length)).toBe(false);
    });
  });
});
