import { describe, expect, it, vi } from 'vitest';
import { attachScrollLink, createScrollLink, type ScrollableEditor } from '../preFix/workbench/scroll-sync';

// 假编辑器：同步派发 onDidScrollChange、像 Monaco 一样夹住滚动范围。
function fakeEditor(scrollHeight: number, height: number): ScrollableEditor & { scrollTo(value: number): void; scrollTop: number } {
  let listener: (() => void) | undefined;
  const state = { top: 0 };
  const max = Math.max(scrollHeight - height, 0);
  const apply = (value: number): void => {
    state.top = Math.min(Math.max(value, 0), max);
    editor.scrollTop = state.top;
    listener?.();
  };
  const editor = {
    scrollTop: 0,
    onDidScrollChange(callback: () => void) {
      listener = callback;
      return { dispose: () => { listener = undefined; } };
    },
    getScrollTop: () => state.top,
    getScrollHeight: () => scrollHeight,
    getLayoutInfo: () => ({ height }),
    setScrollTop: apply,
    scrollTo: apply
  };
  return editor;
}

describe('attachScrollLink', () => {
  it('两侧等高时按同一偏移跟随，不做比例换算', () => {
    const link = createScrollLink();
    const left = fakeEditor(2000, 400);
    const right = fakeEditor(2000, 400);
    attachScrollLink(left, link);
    attachScrollLink(right, link);

    left.scrollTo(300);

    expect(right.scrollTop).toBe(300);
  });

  it('高度真的不同时才按内容比例换算', () => {
    const link = createScrollLink();
    const left = fakeEditor(1000, 400);
    const right = fakeEditor(2000, 400);
    attachScrollLink(left, link);
    attachScrollLink(right, link);

    left.scrollTo(300);

    // 1000px 内容的 30% → 2000px 内容的 30%。
    expect(right.scrollTop).toBe(600);
  });

  it('跟随产生的滚动不会再广播回去（否则两侧来回反弹）', () => {
    const link = createScrollLink();
    const left = fakeEditor(1000, 400);
    const right = fakeEditor(1000, 400);
    const publish = vi.spyOn(link, 'publish');
    attachScrollLink(left, link);
    attachScrollLink(right, link);

    left.scrollTo(300);

    expect(publish).toHaveBeenCalledTimes(1);
    expect(left.scrollTop).toBe(300);
  });

  it('跟随之后立刻继续滚仍然会广播，不会丢步', () => {
    const link = createScrollLink();
    const left = fakeEditor(2000, 400);
    const right = fakeEditor(2000, 400);
    const publish = vi.spyOn(link, 'publish');
    attachScrollLink(left, link);
    attachScrollLink(right, link);

    // 连续两步之间没有等待：第二步必须照样传到对侧，并停在同一位置。
    left.scrollTo(300);
    left.scrollTo(350);

    expect(right.scrollTop).toBe(350);
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it('内容不足一屏的一侧不跟随，也不报错', () => {
    const link = createScrollLink();
    const left = fakeEditor(1000, 400);
    const right = fakeEditor(300, 400);
    attachScrollLink(left, link);
    attachScrollLink(right, link);

    left.scrollTo(600);

    expect(right.scrollTop).toBe(0);
  });

  it('对侧滚到超出本侧上限时夹到本侧底部，不回传把对侧拽走', () => {
    const link = createScrollLink();
    const left = fakeEditor(2000, 400);
    const right = fakeEditor(1000, 400);
    attachScrollLink(left, link);
    attachScrollLink(right, link);

    left.scrollTo(1600);

    // 右侧上限 600：夹到底，但不能反过来把左侧拉回 600。
    expect(right.scrollTop).toBe(600);
    expect(left.scrollTop).toBe(1600);
  });

  it('dispose 之后不再联动', () => {
    const link = createScrollLink();
    const left = fakeEditor(1000, 400);
    const right = fakeEditor(1000, 400);
    attachScrollLink(left, link);
    const attached = attachScrollLink(right, link);

    attached.dispose();
    left.scrollTo(300);

    expect(right.scrollTop).toBe(0);
  });
});
