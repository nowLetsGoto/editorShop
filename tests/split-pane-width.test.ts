import { describe, expect, it } from 'vitest';
import { clampWidth } from '../preFix/workbench/split-pane-width';

describe('clampWidth', () => {
  it('低于下限时返回下限', () => {
    expect(clampWidth(100, 160, 560)).toBe(160);
  });

  it('高于上限时返回上限', () => {
    expect(clampWidth(900, 160, 560)).toBe(560);
  });

  it('区间内原样返回', () => {
    expect(clampWidth(300, 160, 560)).toBe(300);
  });

  it('恰好等于上下限时原样返回', () => {
    expect(clampWidth(160, 160, 560)).toBe(160);
    expect(clampWidth(560, 160, 560)).toBe(560);
  });
});
