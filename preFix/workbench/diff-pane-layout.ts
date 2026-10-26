export const DIFF_DIVIDER_WIDTH = 8;
export const DEFAULT_MIN_PANE_WIDTH = 280;
export const DIFF_RESIZE_STEP = 16;

/** The divider consumes its own track, leaving this width for the two panes. */
export function availablePaneWidth(containerWidth: number, dividerWidth = DIFF_DIVIDER_WIDTH): number {
  return Math.max(2, containerWidth - dividerWidth);
}

/** Start new workspaces evenly, without favoring either snapshot. */
export function initialRatio(): number {
  return 0.5;
}

/** Shrink the preferred minimum dynamically when the container is narrow. */
export function effectiveMinPaneWidth(available: number, minPane = DEFAULT_MIN_PANE_WIDTH): number {
  const safeAvailable = Math.max(2, available);
  return Math.min(Math.max(1, minPane), safeAvailable / 2);
}

/** Clamp a requested left width while preserving a visible width on both sides. */
export function clampLeftWidth(requested: number, available: number, minPane = DEFAULT_MIN_PANE_WIDTH): number {
  const safeAvailable = Math.max(2, available);
  const effectiveMin = effectiveMinPaneWidth(safeAvailable, minPane);
  return Math.min(Math.max(requested, effectiveMin), safeAvailable - effectiveMin);
}

/** Apply horizontal pointer movement and clamp using the latest container width. */
export function dragLeftWidth(start: number, deltaX: number, available: number, minPane = DEFAULT_MIN_PANE_WIDTH): number {
  return clampLeftWidth(start + deltaX, available, minPane);
}

/** Convert a clamped width to a ratio suitable for preserving layout on resize. */
export function ratioForWidth(left: number, available: number, minPane = DEFAULT_MIN_PANE_WIDTH): number {
  const safeAvailable = Math.max(2, available);
  return clampLeftWidth(left, safeAvailable, minPane) / safeAvailable;
}
