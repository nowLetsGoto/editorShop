export interface ScrollState {
  /** 内容偏移（px）。 */
  top: number;
  /** 内容总高（px）：两侧等高时按同一偏移对齐，只有高度真的不同才按比例换算。 */
  height: number;
}

export interface ScrollLink {
  /** 本侧滚动时广播滚到了哪里。 */
  publish(state: ScrollState): void;
  /** 订阅对侧位置；返回取消订阅。 */
  subscribe(listener: (state: ScrollState) => void): () => void;
}

/** 两侧共享的一条滚动链路：谁滚了就把「滚到哪儿」告诉对面。 */
export function createScrollLink(): ScrollLink {
  const listeners = new Set<(state: ScrollState) => void>();
  return {
    publish(state: ScrollState): void {
      for (const listener of listeners) listener(state);
    },
    subscribe(listener: (state: ScrollState) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

/** 编辑器上参与同步的最小接口：只依赖 Monaco 已有的方法，便于替换与测试。 */
export interface ScrollableEditor {
  onDidScrollChange(listener: () => void): { dispose(): void };
  getScrollTop(): number;
  getScrollHeight(): number;
  getLayoutInfo(): { height: number };
  setScrollTop(value: number): void;
}

/**
 * 把编辑器接到共享链路上：本地滚动广播位置，收到对侧位置时跟到同一处。
 *
 * 两侧补过占位后内容等高，所以「同一偏移」就是「同一行」，不必按比例换算——
 * 比例要经过「视口高、取整」两道换算，每帧的误差会累积成肉眼可见的落后。
 *
 * 回声用位置比对识别，而不是时间窗：程序化滚动刚落到的位置与目标一致就丢掉那一个事件，
 * 之后用户再滚（位置不同）立刻广播。用时间窗会把用户在这段时间里的滚动一起吞掉，
 * 最后一步就永远补不回来——表现为「对侧总是慢一拍，偶尔还差一截不追」。
 */
export function attachScrollLink(editor: ScrollableEditor, link: ScrollLink): { dispose(): void } {
  let expected: number | undefined;

  const subscription = editor.onDidScrollChange(() => {
    const top = editor.getScrollTop();
    if (expected !== undefined) {
      const echo = Math.abs(top - expected) <= 1;
      expected = undefined;
      if (echo) return;
    }
    link.publish({ top, height: editor.getScrollHeight() });
  });

  const unsubscribe = link.subscribe((state) => {
    const height = editor.getScrollHeight();
    const max = height - editor.getLayoutInfo().height;
    // 内容不足一屏：这一侧没有可滚的余量，跟了也只会被夹回 0。
    if (max <= 0) return;
    const mapped = Math.abs(height - state.height) <= 1
      ? state.top
      : Math.round(state.top * height / Math.max(state.height, 1));
    // 先自己夹到合法范围：交给 Monaco 夹会让实际位置与 expected 不一致，回声就认不出来了。
    const target = Math.min(Math.max(mapped, 0), max);
    if (editor.getScrollTop() === target) return;
    expected = target;
    editor.setScrollTop(target);
  });

  return {
    dispose(): void {
      subscription.dispose();
      unsubscribe();
    }
  };
}
