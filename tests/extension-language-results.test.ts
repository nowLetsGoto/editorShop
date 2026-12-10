import { describe, expect, it } from 'vitest';
import {
  normalizeCodeLenses,
  normalizeCompletions,
  normalizeDecorationOptions,
  normalizeDecorationRanges,
  normalizeDefinitions,
  normalizeDiagnostics,
  normalizeHover,
  textOf
} from '../loadFix/extensions/language-results';

describe('语言结果归一化', () => {
  it('补全项取标题、说明与插入文本，丢弃没有标题的项', () => {
    const items = normalizeCompletions([
      { label: 'hello', kind: 2, detail: '函数', documentation: { value: '文档' }, insertText: 'hello()' },
      { label: { label: 'world' } },
      { detail: '没有标题' }
    ]);

    expect(items).toEqual([
      { label: 'hello', kind: 2, detail: '函数', documentation: '文档', insertText: 'hello()' },
      { label: 'world', kind: undefined, detail: undefined, documentation: undefined, insertText: undefined }
    ]);
  });

  it('悬停内容支持 MarkdownString 数组，并换算成 1 基范围', () => {
    const hover = normalizeHover({
      contents: [{ value: '第一段' }, '第二段'],
      range: { start: { line: 2, character: 4 }, end: { line: 2, character: 9 } }
    });

    expect(hover).toEqual({
      contents: '第一段\n\n第二段',
      range: { startLine: 3, startColumn: 5, endLine: 3, endColumn: 10 }
    });
  });

  it('跳转支持单个 Location 与数组，按起始位置收窄', () => {
    const location = {
      uri: { toString: () => 'file:///repo/a.ts' },
      range: { start: { line: 9, character: 2 }, end: { line: 9, character: 6 } }
    };

    expect(normalizeDefinitions(location)).toEqual([
      { uri: 'file:///repo/a.ts', line: 10, column: 3 }
    ]);
    expect(normalizeDefinitions([location, { uri: 'file:///b.ts' }])).toHaveLength(1);
    expect(normalizeDefinitions(undefined)).toEqual([]);
  });

  it('文本字段同时接受字符串与 { value }', () => {
    expect(textOf('文本')).toBe('文本');
    expect(textOf({ value: '文本' })).toBe('文本');
    expect(textOf(42)).toBeUndefined();
  });
});

describe('诊断与 CodeLens', () => {
  it('诊断按 1 基输出，严重级别映射成可读枚举', () => {
    const items = normalizeDiagnostics([
      {
        range: { start: { line: 0, character: 0 }, end: { line: 0, character: 3 } },
        message: '未定义的变量',
        severity: 0
      },
      {
        range: { start: { line: 1, character: 2 }, end: { line: 1, character: 4 } },
        message: '未使用',
        severity: 1
      },
      { range: {}, message: '缺少范围' }
    ]);

    expect(items).toEqual([
      { line: 1, column: 1, endLine: 1, endColumn: 4, message: '未定义的变量', severity: 'error' },
      { line: 2, column: 3, endLine: 2, endColumn: 5, message: '未使用', severity: 'warning' }
    ]);
  });

  it('CodeLens 只保留带命令与标题的项', () => {
    const lenses = normalizeCodeLenses({
      lenses: [
        {
          range: { start: { line: 2, character: 0 }, end: { line: 2, character: 4 } },
          command: { command: 'demo.run', title: '运行' }
        },
        { range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } }
      ]
    });

    expect(lenses).toEqual([
      { line: 3, column: 1, endLine: 3, endColumn: 5, command: 'demo.run', title: '运行' }
    ]);
    expect(normalizeCodeLenses(undefined)).toEqual([]);
  });
});

describe('装饰', () => {
  it('只保留已知字段，注入文本必须有 contentText', () => {
    const options = normalizeDecorationOptions({
      backgroundColor: '#ff000033',
      isWholeLine: true,
      after: { contentText: ' blame', color: '#999' },
      before: { color: '#999' },
      unknown: '丢弃'
    });

    expect(options).toEqual({
      backgroundColor: '#ff000033',
      color: undefined,
      border: undefined,
      borderColor: undefined,
      isWholeLine: true,
      overviewRulerColor: undefined,
      before: undefined,
      after: { contentText: ' blame', color: '#999', margin: undefined }
    });
  });

  it('范围换算成 1 基，非法项丢弃', () => {
    const ranges = normalizeDecorationRanges([
      { start: { line: 0, character: 0 }, end: { line: 0, character: 4 } },
      { start: { line: 1 } },
      null
    ]);

    expect(ranges).toEqual([{ line: 1, column: 1, endLine: 1, endColumn: 5 }]);
  });
});
