import { describe, expect, it } from 'vitest';
import {
  availablePaneWidth,
  clampLeftWidth,
  DEFAULT_MIN_PANE_WIDTH,
  DIFF_DIVIDER_WIDTH,
  dragLeftWidth,
  effectiveMinPaneWidth,
  initialRatio,
  ratioForWidth
} from '../preFix/workbench/diff-pane-layout';

describe('DiffSplitPane layout geometry', () => {
  it('starts evenly and reserves the divider hit width', () => {
    expect(initialRatio()).toBe(0.5);
    expect(availablePaneWidth(1000)).toBe(1000 - DIFF_DIVIDER_WIDTH);
  });

  it('clamps desktop drags to the preferred minimum on either side', () => {
    const available = availablePaneWidth(900);
    expect(clampLeftWidth(-100, available)).toBe(DEFAULT_MIN_PANE_WIDTH);
    expect(clampLeftWidth(available + 100, available)).toBe(available - DEFAULT_MIN_PANE_WIDTH);
    expect(dragLeftWidth(400, -1000, available)).toBe(DEFAULT_MIN_PANE_WIDTH);
    expect(dragLeftWidth(400, 1000, available)).toBe(available - DEFAULT_MIN_PANE_WIDTH);
  });

  it('dynamically reduces minimum widths without collapsing either pane', () => {
    const available = availablePaneWidth(70);
    const minimum = effectiveMinPaneWidth(available);
    const left = clampLeftWidth(0, available);
    const right = available - left;
    expect(minimum).toBe(available / 2);
    expect(left).toBeGreaterThan(0);
    expect(right).toBeGreaterThan(0);

    const extremelyNarrowAvailable = availablePaneWidth(5);
    expect(clampLeftWidth(0, extremelyNarrowAvailable)).toBe(1);
    expect(extremelyNarrowAvailable - clampLeftWidth(0, extremelyNarrowAvailable)).toBe(1);
  });

  it('uses current pointer delta and keeps a valid ratio after resize', () => {
    const available = availablePaneWidth(800);
    const dragged = dragLeftWidth(available / 2, 72, available);
    expect(dragged).toBe(available / 2 + 72);
    expect(ratioForWidth(dragged, available)).toBeCloseTo(dragged / available);
    expect(ratioForWidth(10, available)).toBeCloseTo(DEFAULT_MIN_PANE_WIDTH / available);
  });
});
