import { useEffect, useRef } from 'react';

/**
 * 把回调「提升」成稳定引用，供 effect 订阅时使用。
 *
 * 解决的是同一类问题：上游传内联箭头（`onNotice={(m) => setNotice(resolve(m, t))}`），
 * 每次渲染都是新引用。若把它写进 effect 依赖，任何一次重渲染都会重跑 effect ——
 * 读目录、重置展开态、重订阅事件都会被连带触发。
 *
 * 契约：返回的 ref 在 effect 执行前后都指向「最近一次渲染的回调」，
 * 因此订阅侧可以安全地只订阅一次，同时永远调不到旧闭包。
 *
 * 注意效果发生在 render 之后（不在渲染期写 ref），在 React 并发渲染下不会被丢弃的
 * 那次渲染污染。
 */
export function useLatest<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}
