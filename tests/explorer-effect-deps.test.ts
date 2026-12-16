import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * 守护「点文件后文件夹自动收起」这个 bug 不再复发。
 *
 * 成因：ExplorerPane 读根目录的 effect 曾把 onNotice 列为依赖。onNotice 由 App 内联箭头传入，
 * 每次渲染都是新引用；点文件会改 App 状态 → App 重渲染 → effect 重跑 →
 * `setExpanded(new Map())` 清空展开态 → 目录收起，且每次打开文件都多读一次根目录。
 *
 * 这类错误在编译期与运行时都不报错，只表现为手感诡异，因此用源码断言守住契约：
 * 该 effect 的依赖数组里只能出现「根目录是谁」，不能出现任何回调。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = readFileSync(path.resolve(HERE, '../preFix/workbench/ExplorerPane.tsx'), 'utf8');

describe('ExplorerPane 的根目录读取 effect', () => {
  // 取出 readDirectory 所在 effect 的依赖数组。
  const effect = SOURCE.match(/void editorAPI\.readDirectory\(\{ uri: rootUri, grantId \}\)[\s\S]*?\}, (\[[^\]]*\])\);/);

  it('依赖数组只包含根目录标识，不包含回调引用', () => {
    expect(effect).not.toBeNull();
    const dependencies = effect![1];

    expect(dependencies).toBe('[rootUri, grantId]');
    // 回调进依赖的典型写法；出现即为回归。
    for (const callback of ['onNotice', 'notify', 'onOpenFile']) {
      expect(dependencies).not.toContain(callback);
    }
  });

  it('回调通过 useLatest 提升，effect 内不得直接用 onNotice', () => {
    // effect 体内部只能读 ref.current，不能读 props 上的裸回调。
    expect(effect![0]).not.toMatch(/\bonNotice\(/);
    expect(effect![0]).toMatch(/notify\.current\(/);
  });
});
