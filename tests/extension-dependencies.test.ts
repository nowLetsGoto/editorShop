import { describe, expect, it } from 'vitest';
import type { DeclarativeBundle } from '../shared/protocol';
import { activationOrder, dependencyIds, missingDependencies } from '../loadFix/extensions/dependencies';

const bundle = (id: string, dependencies: string[] = [], extensionPack: string[] = []): DeclarativeBundle => ({
  id,
  themes: [],
  snippets: [],
  languages: [],
  executable: true,
  activationEvents: [],
  commands: [],
  keybindings: [],
  menus: [],
  viewContainers: [],
  views: [],
  configuration: [],
  dependencies,
  extensionPack
});

describe('依赖合并', () => {
  it('dependencies 与 extensionPack 合并去重，自己不算依赖', () => {
    const ids = dependencyIds(bundle('a.a', ['b.b', 'a.a'], ['c.c', 'b.b']), 'a.a');

    expect(ids).toEqual(['b.b', 'c.c']);
  });

  it('没有清单时返回空数组', () => {
    expect(dependencyIds(undefined, 'a.a')).toEqual([]);
  });
});

describe('缺失依赖', () => {
  it('只返回没装的那些', () => {
    const missing = missingDependencies(bundle('a.a', ['b.b', 'c.c']), 'a.a', new Set(['b.b']));

    expect(missing).toEqual(['c.c']);
  });
});

describe('激活顺序', () => {
  const bundles = {
    'a.a': bundle('a.a', ['b.b']),
    'b.b': bundle('b.b', ['c.c']),
    'c.c': bundle('c.c')
  };

  it('依赖排在自己前面，链式依赖逐层展开', () => {
    expect(activationOrder('a.a', bundles).order).toEqual(['c.c', 'b.b', 'a.a']);
  });

  it('环不会死循环：A→B→A 只各出现一次', () => {
    const cyclic = {
      'a.a': bundle('a.a', ['b.b']),
      'b.b': bundle('b.b', ['a.a'])
    };

    const { order } = activationOrder('a.a', cyclic);
    expect(order).toEqual(['b.b', 'a.a']);
  });

  it('缺失的依赖记进 missing，且不包含自己', () => {
    const partial = { 'a.a': bundle('a.a', ['missing.ext']) };

    expect(activationOrder('a.a', partial)).toEqual({ order: ['a.a'], missing: ['missing.ext'] });
    expect(activationOrder('ghost.ext', partial).missing).toEqual([]);
  });
});
