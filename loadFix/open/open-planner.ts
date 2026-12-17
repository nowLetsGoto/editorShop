import type { GrantKind } from '../grants/grant-registry';

/** 已分类的待打开条目：文件走标签，目录成为一个窗口的工作区根。 */
export interface OpenEntry {
  uri: string;
  kind: GrantKind;
}

/** 窗口管理器对外暴露的窗口快照，规划器只读它做纯决策。 */
export interface WindowSnapshot {
  id: number;
  /** 没有工作区且没有任何待投递载荷的空窗口，才能被复用。 */
  isEmpty: boolean;
  workspaceUri?: string;
}

/**
 * 一个打开步骤：
 * - `focus`：该目录已在某个窗口打开，只聚焦不重复加载；
 * - `open`：把条目投递给指定窗口，或省略 windowId 表示新建窗口。
 */
export type OpenStep =
  | { action: 'focus'; windowId: number; entries?: undefined }
  | { action: 'open'; windowId?: number; entries: OpenEntry[] };

export interface PlanOptions {
  /** 触发本次打开的窗口（窗口内拖放）或当前聚焦窗口。 */
  focusedWindowId?: number;
}

/**
 * 纯函数窗口规划：把一批分类后的条目分配到已有窗口或新窗口。
 * 规则：
 * 1. 文件全部合并成一个批次落到当前聚焦窗口（没有就找第一个现有窗口，再没有就新建）；
 * 2. 每个目录各自一个窗口；空窗口最多复用一次（优先聚焦中的空窗口）；
 * 3. 已在某窗口打开的目录只聚焦已有窗口，避免重复窗口；
 * 4. 同一批里被先占用的空窗口不再被后续目录复用。
 */
export function planOpenRequests(
  entries: OpenEntry[],
  windows: WindowSnapshot[],
  options: PlanOptions = {}
): OpenStep[] {
  const steps: OpenStep[] = [];
  const allocated = new Set<number>();
  const focused = windows.find((window) => window.id === options.focusedWindowId);

  const files = entries.filter((entry) => entry.kind === 'file');
  if (files.length > 0) {
    const target = focused ?? windows[0];
    steps.push(target ? { action: 'open', windowId: target.id, entries: files } : { action: 'open', entries: files });
    // 文件落在空窗口里也会占用它，后续文件夹不能再把它当空窗口。
    if (target?.isEmpty) allocated.add(target.id);
  }

  const seen = new Set<string>();
  for (const entry of entries) {
    if (entry.kind !== 'directory' || seen.has(entry.uri)) continue;
    seen.add(entry.uri);

    const opened = windows.find((window) => window.workspaceUri === entry.uri);
    if (opened) {
      steps.push({ action: 'focus', windowId: opened.id });
      allocated.add(opened.id);
      continue;
    }

    const reusable = pickReusableWindow(windows, focused, allocated);
    if (reusable) {
      allocated.add(reusable.id);
      steps.push({ action: 'open', windowId: reusable.id, entries: [entry] });
    } else {
      steps.push({ action: 'open', entries: [entry] });
    }
  }

  return steps;
}

function pickReusableWindow(
  windows: WindowSnapshot[],
  focused: WindowSnapshot | undefined,
  allocated: Set<number>
): WindowSnapshot | undefined {
  if (focused?.isEmpty && !allocated.has(focused.id)) return focused;
  return windows.find((window) => window.isEmpty && !allocated.has(window.id));
}
