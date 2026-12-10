import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { clampWidth } from './split-pane-width';
import { useT } from '../i18n/I18nProvider';

const MIN_WIDTH = 0;
const MAX_WIDTH = 560;
const DEFAULT_WIDTH = 260;
const STEP = 16;
const DIVIDER_WIDTH = 6; // 分隔条的命中区宽度，非视觉线宽（可见细线来自 sidebar 的 1px 边框）

export function SplitPane({ left, right, initialWidth = DEFAULT_WIDTH, collapsed = false, onCollapsedChange }: {
  left: ReactNode;
  right: ReactNode;
  initialWidth?: number;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}): JSX.Element {
  const t = useT();
  const [width, setWidth] = useState(() => clampWidth(collapsed ? 0 : initialWidth, MIN_WIDTH, MAX_WIDTH));
  const drag = useRef<{ pointerX: number; startWidth: number; width: number } | null>(null);
  const paneStyle = stylex.props(styles.splitPane);

  // 活动栏显式收起/展开时同步宽度；pointerdown 不切换 collapsed，拖动宽度完全由指针偏移控制。
  useEffect(() => {
    if (drag.current) return;
    if (collapsed && width !== 0) setWidth(0);
    else if (!collapsed && width === 0) setWidth(DEFAULT_WIDTH);
  }, [collapsed]);

  const resize = (next: number): void => setWidth(clampWidth(next, MIN_WIDTH, MAX_WIDTH));
  const nudge = (delta: number): void => setWidth((current) => clampWidth(current + delta, MIN_WIDTH, MAX_WIDTH));

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    const startWidth = collapsed ? 0 : width;
    drag.current = { pointerX: event.clientX, startWidth, width: startWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const origin = drag.current;
    if (!origin) return;
    const nextWidth = calculateDraggedWidth(origin.startWidth, origin.pointerX, event.clientX);
    origin.width = nextWidth;
    resize(nextWidth);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>): void => {
    const currentDrag = drag.current;
    if (!currentDrag) return;
    drag.current = null;
    setWidth(currentDrag.width);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    onCollapsedChange?.(isCollapsedWidth(currentDrag.width));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowLeft') nudge(-STEP);
    else if (event.key === 'ArrowRight') nudge(STEP);
    else return;
    event.preventDefault();
  };

  return (
    <div
      className={paneStyle.className}
      style={{
        ...paneStyle.style,
        // 列宽始终取自 width：收起态 width 为 0，从 0 起拖时 pointermove 直接驱动这一列增长。
        gridTemplateColumns: `${width}px ${DIVIDER_WIDTH}px minmax(0, 1fr)`
      }}
    >
      <div {...stylex.props(collapsed ? styles.splitPaneLeftCollapsed : styles.splitPaneLeft)}>
        {left}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('workbench.sidebarResize')}
        aria-valuenow={width}
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        tabIndex={0}
        {...stylex.props(styles.divider, collapsed && styles.dividerCollapsed)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      />
      {right}
    </div>
  );
}

export function calculateDraggedWidth(startWidth: number, startX: number, pointerX: number): number {
  return clampWidth(startWidth + pointerX - startX, MIN_WIDTH, MAX_WIDTH);
}

export function isCollapsedWidth(width: number): boolean {
  return width === 0;
}
