import { describe, expect, it } from 'vitest';
import { affectsConfiguration } from '../loadFix/extensions/config-affects';

describe('配置变更事件的范围匹配', () => {
  it('section 为空表示「什么都可能变」', () => {
    expect(affectsConfiguration(['demo.enabled'], undefined)).toBe(true);
    expect(affectsConfiguration([], undefined)).toBe(true);
  });

  it('按命名空间前缀匹配，不做裸字符串前缀', () => {
    expect(affectsConfiguration(['demo.enabled'], 'demo')).toBe(true);
    // demox.y 不是 demo 命名空间下的键，裸前缀匹配会误判成命中。
    expect(affectsConfiguration(['demox.y'], 'demo')).toBe(false);
  });

  it('多级 section 按完整段匹配', () => {
    expect(affectsConfiguration(['demo.ui.theme'], 'demo.ui')).toBe(true);
    expect(affectsConfiguration(['demo.ui.theme'], 'demo')).toBe(true);
    // 反过来不成立：子 section 不该被父键的变更命中。
    expect(affectsConfiguration(['demo.enabled'], 'demo.ui')).toBe(false);
  });

  it('键与 section 完全相同也算命中', () => {
    expect(affectsConfiguration(['demo.ui'], 'demo.ui')).toBe(true);
  });

  it('没有任何键变化时返回 false', () => {
    expect(affectsConfiguration([], 'demo')).toBe(false);
  });
});
