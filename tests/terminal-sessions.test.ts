import { describe, expect, it } from 'vitest';
import { nextAfterClose } from '../preFix/workbench/terminal-sessions';

describe('nextAfterClose', () => {
  it('关掉当前终端时接替它右边那个', () => {
    expect(nextAfterClose(['a', 'b', 'c'], ['a'], 'a', 'a')).toEqual({
      activeId: 'b',
      panes: ['b']
    });
  });

  it('关掉最后一个时取左边剩下的最后一个', () => {
    expect(nextAfterClose(['a', 'b', 'c'], ['c'], 'c', 'c')).toEqual({
      activeId: 'b',
      panes: ['b']
    });
  });

  it('关掉非当前终端时当前终端保持不变', () => {
    expect(nextAfterClose(['a', 'b', 'c'], ['b'], 'b', 'a')).toEqual({
      activeId: 'b',
      panes: ['b']
    });
  });

  it('分屏时关掉另一格只撤掉该格', () => {
    expect(nextAfterClose(['a', 'b', 'c'], ['b', 'c'], 'b', 'c')).toEqual({
      activeId: 'b',
      panes: ['b']
    });
  });

  it('分屏时关掉当前格，焦点交给另一格', () => {
    expect(nextAfterClose(['a', 'b'], ['a', 'b'], 'a', 'a')).toEqual({
      activeId: 'b',
      panes: ['b']
    });
  });

  it('关掉唯一一个终端后不留可见格', () => {
    expect(nextAfterClose(['a'], ['a'], 'a', 'a')).toEqual({
      activeId: undefined,
      panes: []
    });
  });
});
