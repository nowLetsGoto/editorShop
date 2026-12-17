import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';

const MIN_RATIO = 0.12;
const KEY_STEP = 0.03;

interface DragState {
  pointerId: number;
  index: number;
  startX: number;
  startRatios: number[];
  availableWidth: number;
}

/**
 * 水平可拖拽分栏：把 N 个子项按权重比例横向排列，中间放可拖拽分隔条。
 * 与业务解耦——编辑组左右分屏与 diff 双栏都能复用同一套指针/键盘拖拽逻辑。
 */
export function ResizableSplit({ children }: { children: ReactNode[] }): JSX.Element {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | undefined>(undefined);
  const [ratios, setRatios] = useState<number[]>(() => equalRatios(children.length));

  // 子项数量变化（新增/收起编辑组）时退回均分；拖动后比例数量与子项保持一致。
  const normalized = ratios.length === children.length ? ratios : equalRatios(children.length);

  const availableWidth = (): number => rootRef.current?.getBoundingClientRect().width ?? 0;

  const applyDrag = (index: number, deltaRatio: number, base: number[]): void => {
    setRatios(() => resizePair(base, index, deltaRatio));
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>, index: number): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragRef.current = {
      pointerId: event.pointerId,
      index,
      startX: event.clientX,
      startRatios: [...normalized],
      availableWidth: Math.max(1, availableWidth())
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      dragRef.current = undefined;
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaRatio = (event.clientX - drag.startX) / drag.availableWidth;
    applyDrag(drag.index, deltaRatio, drag.startRatios);
  };

  const finishDrag = (pointerId: number): void => {
    if (dragRef.current?.pointerId === pointerId) dragRef.current = undefined;
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, index: number): void => {
    let delta = 0;
    if (event.key === 'ArrowLeft') delta = -KEY_STEP;
    if (event.key === 'ArrowRight') delta = KEY_STEP;
    if (delta === 0) return;
    event.preventDefault();
    applyDrag(index, delta, [...normalized]);
  };

  return (
    <div ref={rootRef} {...stylex.props(styles.editorSplitRoot)}>
      {children.map((child, index) => (
        <SplitSlot
          key={index}
          ratio={normalized[index] ?? 1}
          showDivider={index < children.length - 1}
          dividerIndex={index}
          label={t('editor.splitDivider')}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(event) => finishDrag(event.pointerId)}
          onPointerCancel={(event) => finishDrag(event.pointerId)}
          onKeyDown={handleKeyDown}
        >
          {child}
        </SplitSlot>
      ))}
    </div>
  );
}

function SplitSlot({ ratio, showDivider, dividerIndex, label, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown, children }: {
  ratio: number;
  showDivider: boolean;
  dividerIndex: number;
  label: string;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>, index: number) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>, index: number) => void;
  children: ReactNode;
}): JSX.Element {
  const percent = Math.round(ratio * 100);
  return (
    <>
      <div {...stylex.props(styles.editorSplitPane)} style={{ flexGrow: ratio, flexBasis: 0 }}>
        {children}
      </div>
      {showDivider && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={label}
          aria-valuemin={Math.round(MIN_RATIO * 100)}
          aria-valuemax={Math.round((1 - MIN_RATIO) * 100)}
          aria-valuenow={percent}
          tabIndex={0}
          {...stylex.props(styles.editorSplitDivider)}
          onPointerDown={(event) => onPointerDown(event, dividerIndex)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onLostPointerCapture={onPointerCancel}
          onKeyDown={(event) => onKeyDown(event, dividerIndex)}
        />
      )}
    </>
  );
}

function equalRatios(count: number): number[] {
  if (count <= 0) return [];
  return Array.from({ length: count }, () => 1 / count);
}

/**
 * 调整第 index 与 index + 1 个分栏的比例之和保持恒定：
 * 拖动只影响相邻两条分隔条之间的两个组，其余组不受影响，两侧都不低于 MIN_RATIO。
 */
export function resizePair(base: number[], index: number, delta: number): number[] {
  const next = [...base];
  const pairTotal = (base[index] ?? 0) + (base[index + 1] ?? 0);
  const lower = Math.min(MIN_RATIO, pairTotal / 2);
  const upper = Math.max(pairTotal - MIN_RATIO, pairTotal / 2);
  const left = Math.min(Math.max((base[index] ?? 0) + delta, lower), upper);
  next[index] = left;
  next[index + 1] = pairTotal - left;
  return next;
}
