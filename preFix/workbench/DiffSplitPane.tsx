import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';
import {
  availablePaneWidth,
  clampLeftWidth,
  DEFAULT_MIN_PANE_WIDTH,
  DIFF_DIVIDER_WIDTH,
  DIFF_RESIZE_STEP,
  dragLeftWidth,
  effectiveMinPaneWidth,
  initialRatio,
  ratioForWidth
} from './diff-pane-layout';

interface PointerDrag {
  pointerId: number;
  startX: number;
  startLeftWidth: number;
}

export function DiffSplitPane({ left, right }: {
  left: React.ReactNode;
  right: React.ReactNode;
}): JSX.Element {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<PointerDrag | undefined>(undefined);
  const [containerWidth, setContainerWidth] = useState(0);
  const [ratio, setRatio] = useState(initialRatio);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setContainerWidth(entry.contentRect.width);
    });
    observer.observe(root);
    setContainerWidth(root.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);

  const available = availablePaneWidth(containerWidth);
  const minWidth = effectiveMinPaneWidth(available, DEFAULT_MIN_PANE_WIDTH);
  const leftWidth = clampLeftWidth(available * ratio, available, DEFAULT_MIN_PANE_WIDTH);
  const rightWidth = available - leftWidth;
  const measuredTracks = useMemo(
    () => `${leftWidth}px ${DIFF_DIVIDER_WIDTH}px ${rightWidth}px`,
    [leftWidth, rightWidth]
  );

  const finishDrag = (pointerId?: number): void => {
    const drag = dragRef.current;
    if (!drag || (pointerId !== undefined && drag.pointerId !== pointerId)) return;
    dragRef.current = undefined;
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    const root = rootRef.current;
    if (!root) return;
    event.preventDefault();
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startLeftWidth: leftWidth };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      finishDrag(event.pointerId);
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    const root = rootRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !root) return;
    const latestAvailable = availablePaneWidth(root.getBoundingClientRect().width);
    const nextWidth = dragLeftWidth(drag.startLeftWidth, event.clientX - drag.startX, latestAvailable);
    setRatio(ratioForWidth(nextWidth, latestAvailable));
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    finishDrag(event.pointerId);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const currentAvailable = availablePaneWidth(rootRef.current?.getBoundingClientRect().width ?? containerWidth);
    let requested: number | undefined;
    if (event.key === 'ArrowLeft') requested = leftWidth - DIFF_RESIZE_STEP;
    if (event.key === 'ArrowRight') requested = leftWidth + DIFF_RESIZE_STEP;
    if (event.key === 'Home') requested = minWidth;
    if (event.key === 'End') requested = currentAvailable - minWidth;
    if (requested === undefined) return;
    event.preventDefault();
    const nextWidth = clampLeftWidth(requested, currentAvailable);
    setRatio(ratioForWidth(nextWidth, currentAvailable));
  };

  const currentMin = effectiveMinPaneWidth(available);
  const currentMax = available - currentMin;
  const ariaNow = Number(leftWidth.toFixed(1));
  const ariaMin = Number(currentMin.toFixed(1));
  const ariaMax = Number(currentMax.toFixed(1));
  const ariaRatio = Math.round((leftWidth / available) * 100);

  return (
    <div
      ref={rootRef}
      {...stylex.props(styles.diffSplitRoot)}
      style={{ gridTemplateColumns: containerWidth > 0 ? measuredTracks : `minmax(1px, 1fr) ${DIFF_DIVIDER_WIDTH}px minmax(1px, 1fr)` }}
    >
      <div {...stylex.props(styles.diffGroup)}>{left}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('diff.splitResize')}
        aria-valuemin={ariaMin}
        aria-valuemax={ariaMax}
        aria-valuenow={Math.min(Math.max(ariaNow, ariaMin), ariaMax)}
        aria-valuetext={t('diff.leftRatio', { ratio: ariaRatio })}
        tabIndex={0}
        {...stylex.props(styles.diffDivider)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={(event) => finishDrag(event.pointerId)}
        onLostPointerCapture={(event) => finishDrag(event.pointerId)}
        onKeyDown={handleKeyDown}
      />
      <div {...stylex.props(styles.diffGroup)}>{right}</div>
    </div>
  );
}
