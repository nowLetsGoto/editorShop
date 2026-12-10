import { afterEach, describe, expect, it, vi } from 'vitest';
import { createId } from '../preFix/core/id';

afterEach(() => vi.unstubAllGlobals());

describe('createId', () => {
  it('返回非空且两次不同', () => {
    const first = createId();
    const second = createId();
    expect(first.length).toBeGreaterThan(0);
    expect(first).not.toBe(second);
  });

  it('crypto.randomUUID 缺失时退回时间戳 + 随机串', () => {
    vi.stubGlobal('crypto', undefined);
    const id = createId();
    expect(id.length).toBeGreaterThan(0);
    expect(id).not.toContain('undefined');
  });
});
