import { describe, expect, it } from 'vitest';
import { evaluateWhen, platformContext } from '../preFix/extensions/when-clause';

describe('when 子句', () => {
  it('空表达式视为可见', () => {
    expect(evaluateWhen(undefined, {})).toBe(true);
    expect(evaluateWhen('   ', {})).toBe(true);
  });

  it('支持 true / false 与裸键', () => {
    expect(evaluateWhen('true', {})).toBe(true);
    expect(evaluateWhen('false', {})).toBe(false);
    expect(evaluateWhen('enabled', { enabled: true })).toBe(true);
    expect(evaluateWhen('enabled', {})).toBe(false);
  });

  it('支持 == / !=，值可以是字符串或上下文键', () => {
    expect(evaluateWhen("editorLangId == 'typescript'", { editorLangId: 'typescript' })).toBe(true);
    expect(evaluateWhen('editorLangId == typescript', { editorLangId: 'typescript' })).toBe(true);
    expect(evaluateWhen('view != demo.panel', { view: 'demo.panel' })).toBe(false);
    expect(evaluateWhen('view != demo.panel', { view: 'other' })).toBe(true);
  });

  it('支持 ! / && / || 与括号', () => {
    expect(evaluateWhen('!enabled', {})).toBe(true);
    expect(evaluateWhen('a && b', { a: true, b: false })).toBe(false);
    expect(evaluateWhen('a || b', { a: false, b: true })).toBe(true);
    expect(evaluateWhen('(a || b) && c', { a: false, b: true, c: false })).toBe(false);
    expect(evaluateWhen('(a || b) && c', { a: false, b: true, c: true })).toBe(true);
  });

  it('未知键按未定义处理，不抛错', () => {
    expect(evaluateWhen('missingKey == something', {})).toBe(false);
    expect(evaluateWhen('missingKey', {})).toBe(false);
  });

  it('in / not in 按逗号列表匹配', () => {
    const context = { editorLangId: 'typescript' };

    expect(evaluateWhen('editorLangId in typescript,javascript', context)).toBe(true);
    expect(evaluateWhen('editorLangId in javascript,python', context)).toBe(false);
    expect(evaluateWhen('editorLangId not in javascript,python', context)).toBe(true);
    expect(evaluateWhen('editorLangId not in typescript', context)).toBe(false);
    // 列表后面还能接其它条件
    expect(evaluateWhen('editorLangId in typescript && isMac', { ...context, isMac: true })).toBe(true);
  });

  it('=~ 用正则匹配，写错的正则视为不匹配', () => {
    expect(evaluateWhen('resourceExtname =~ ^\\.tsx?$', { resourceExtname: '.ts' })).toBe(true);
    expect(evaluateWhen('resourceExtname =~ ^\\.tsx?$', { resourceExtname: '.md' })).toBe(false);
    expect(evaluateWhen('resourceExtname =~ [', { resourceExtname: '.ts' })).toBe(false);
    // 值不是字符串时也不抛错
    expect(evaluateWhen('count =~ \\d', { count: 3 })).toBe(false);
  });

  it('数值比较只在两边都是数字时成立', () => {
    expect(evaluateWhen('count > 2', { count: 3 })).toBe(true);
    expect(evaluateWhen('count >= 3', { count: 3 })).toBe(true);
    expect(evaluateWhen('count < 3', { count: 3 })).toBe(false);
    expect(evaluateWhen('count <= 2', { count: 'abc' })).toBe(false);
  });
});

describe('平台上下文', () => {
  it('给出四个平台标志且互斥', () => {
    const context = platformContext();

    expect(typeof context.isMac).toBe('boolean');
    expect(typeof context.isWindows).toBe('boolean');
    expect(context.isWeb).toBe(false);
    expect([context.isMac, context.isWindows, context.isLinux].filter(Boolean).length).toBeLessThanOrEqual(1);
  });
});
