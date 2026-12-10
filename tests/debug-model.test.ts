import { describe, expect, it } from 'vitest';
import {
  firstThreadId,
  nextBreakpoints,
  pathToUri,
  toDebugFrames,
  toDebugScopes,
  toDebugVariables,
  uriToPath
} from '../preFix/workbench/debug-model';

describe('断点增删', () => {
  it('没有则加上，并保持升序', () => {
    expect(nextBreakpoints([], 5)).toEqual([5]);
    expect(nextBreakpoints([12, 3], 7)).toEqual([3, 7, 12]);
  });

  it('已有则删掉', () => {
    expect(nextBreakpoints([3, 7, 12], 7)).toEqual([3, 12]);
    expect(nextBreakpoints([3], 3)).toEqual([]);
  });

  it('重复行号不会重复记录', () => {
    expect(nextBreakpoints([4, 4, 4], 9)).toEqual([4, 9]);
    expect(nextBreakpoints([4, 4], 4)).toEqual([]);
  });

  it('非法行号被忽略，不污染已有列表', () => {
    expect(nextBreakpoints([2], 0)).toEqual([2]);
    expect(nextBreakpoints([2], 1.5)).toEqual([2]);
    expect(nextBreakpoints([2, 0, -1], 6)).toEqual([2, 6]);
  });
});

describe('路径与 file:// 标识互转', () => {
  it('普通路径逐段转义后加 scheme', () => {
    expect(pathToUri('/Users/me/repo/a.ts')).toBe('file:///Users/me/repo/a.ts');
    expect(pathToUri('/Users/me/my repo/a.ts')).toBe('file:///Users/me/my%20repo/a.ts');
  });

  it('已是 file:// 标识时原样返回', () => {
    expect(pathToUri('file:///Users/me/a.ts')).toBe('file:///Users/me/a.ts');
  });

  it('uriToPath 还原路径，非 file 标识原样返回', () => {
    expect(uriToPath('file:///Users/me/my%20repo/a.ts')).toBe('/Users/me/my repo/a.ts');
    expect(uriToPath('/Users/me/a.ts')).toBe('/Users/me/a.ts');
    expect(uriToPath('diff://original/a.ts')).toBe('diff://original/a.ts');
  });

  it('两个方向可以来回转换', () => {
    const path = '/Users/me/项目 示例/src/a b.ts';
    expect(uriToPath(pathToUri(path))).toBe(path);
  });

  it('含 # % ? & + 的路径也能来回转换（断点键不会串到别的文件）', () => {
    for (const path of ['/tmp/a#1/50%.ts', '/tmp/x?y/z.ts', '/tmp/a&b/c+d.ts']) {
      expect(uriToPath(pathToUri(path))).toBe(path);
    }
  });

  it('非法转义序列退回原文，不让调试链路崩掉', () => {
    expect(uriToPath('file:///tmp/%ZZ.ts')).toBe('/tmp/%ZZ.ts');
  });
});

describe('调用栈解析', () => {
  it('取出 id / 名称 / 位置', () => {
    expect(toDebugFrames({
      stackFrames: [
        { id: 1000, name: 'main', source: { path: '/repo/a.ts' }, line: 12, column: 5 },
        { id: 1001, name: 'helper', source: { path: 'file:///repo/b.ts' }, line: 3 }
      ]
    })).toEqual([
      { id: 1000, name: 'main', sourcePath: '/repo/a.ts', line: 12, column: 5 },
      { id: 1001, name: 'helper', sourcePath: 'file:///repo/b.ts', line: 3, column: 1 }
    ]);
  });

  it('缺字段的帧被过滤掉', () => {
    expect(toDebugFrames({
      stackFrames: [
        { name: '没有 id', source: { path: '/repo/a.ts' }, line: 1 },
        { id: 2, name: '没有源文件', line: 1 },
        { id: 3, source: { path: '/repo/a.ts' }, line: 2 },
        null,
        'not a frame'
      ]
    })).toEqual([{ id: 3, name: '（匿名帧）', sourcePath: '/repo/a.ts', line: 2, column: 1 }]);
  });

  it('非数组或结构不对时返回空列表', () => {
    expect(toDebugFrames(undefined)).toEqual([]);
    expect(toDebugFrames({ stackFrames: 'oops' })).toEqual([]);
    expect(toDebugFrames({})).toEqual([]);
  });
});

describe('变量解析', () => {
  it('保留 name / value / type / variablesReference', () => {
    expect(toDebugVariables({
      variables: [
        { name: 'count', value: '3', type: 'number', variablesReference: 0 },
        { name: 'user', value: '{…}', variablesReference: 12 }
      ]
    })).toEqual([
      { name: 'count', value: '3', type: 'number', variablesReference: 0 },
      { name: 'user', value: '{…}', type: undefined, variablesReference: 12 }
    ]);
  });

  it('缺字段时给中性默认值，没有名字的项被丢弃', () => {
    expect(toDebugVariables({ variables: [{ name: 'a' }, { value: '1' }, null] })).toEqual([
      { name: 'a', value: '', type: undefined, variablesReference: 0 }
    ]);
  });

  it('非数组时返回空列表', () => {
    expect(toDebugVariables(null)).toEqual([]);
    expect(toDebugVariables({ variables: {} })).toEqual([]);
  });
});

describe('作用域与线程解析', () => {
  it('解析 scopes 并保留 variablesReference', () => {
    expect(toDebugScopes({
      scopes: [
        { name: '局部', variablesReference: 5, expensive: false },
        { name: '全局', variablesReference: 0 }
      ]
    })).toEqual([
      { name: '局部', variablesReference: 5, variables: [] },
      { name: '全局', variablesReference: 0, variables: [] }
    ]);
    expect(toDebugScopes(undefined)).toEqual([]);
  });

  it('取第一个线程号，没有则返回 undefined', () => {
    expect(firstThreadId({ threads: [{ id: 1, name: 'main' }] })).toBeUndefined();
    expect(firstThreadId({ threads: [{ threadId: 4, name: 'main' }] })).toBe(4);
    expect(firstThreadId({})).toBeUndefined();
  });
});
