import { useLayoutEffect, useRef, type ChangeEvent, type KeyboardEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';

// 只负责「随内容与宽度自适应的多行文本框」，不含任何搜索业务。
export function AutoGrowTextarea({ value, onChange, placeholder, ariaLabel }: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
}): JSX.Element {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    if (ref.current) resizeToContent(ref.current);
  }, [value]);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    // 侧边栏可被拖宽拖窄，宽度变了换行数就变，只在 value 变化时重算高度会不对。
    const observer = new ResizeObserver(() => resizeToContent(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      {...stylex.props(styles.searchInput)}
      onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onChange(event.target.value)}
      onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => {
        // 匹配是逐行进行的，查询里的换行符永远匹配不到内容；回车只做视觉换行，不进入查询。
        if (event.key === 'Enter') event.preventDefault();
      }}
    />
  );
}

function resizeToContent(element: HTMLTextAreaElement): void {
  // 先归零再读 scrollHeight，否则内容变短时高度会停在历史最大值。
  element.style.height = 'auto';
  element.style.height = `${element.scrollHeight}px`;
}
