/**
 * 编辑组布局的纯状态模型：所有打开/激活/拆分/关闭操作都在这里完成，
 * 不依赖 React、DOM 或 Monaco，便于单测覆盖所有边界。
 *
 * 结构保持平坦：groups 按从左到右排列（本编辑器只支持左右分屏），
 * 每个组独立维护自己的标签列表与活动标签，activeGroupId 指向当前聚焦的组。
 */
export interface EditorGroupState {
  id: string;
  /** 组内标签的 uri 顺序；特殊页签（settings://、diff://）同样用 uri 表示。 */
  tabs: string[];
  activeUri?: string;
}

export interface EditorLayoutState {
  groups: EditorGroupState[];
  activeGroupId: string;
}

const FIRST_GROUP_ID = 'group-1';

/** 初始布局：单个空编辑组。 */
export function createInitialLayout(): EditorLayoutState {
  return {
    groups: [{ id: FIRST_GROUP_ID, tabs: [] }],
    activeGroupId: FIRST_GROUP_ID
  };
}

/** 当前聚焦的编辑组；状态始终至少有一个组，故返回值可直接使用。 */
export function activeGroup(layout: EditorLayoutState): EditorGroupState {
  return layout.groups.find((group) => group.id === layout.activeGroupId) ?? layout.groups[0];
}

/** 所有组里出现过的 uri（用于判断文档是否仍被任何组引用）。 */
export function allUris(layout: EditorLayoutState): string[] {
  return layout.groups.flatMap((group) => group.tabs);
}

/** 找到第一个包含指定 uri 的编辑组。 */
export function findGroupWithUri(layout: EditorLayoutState, uri: string): EditorGroupState | undefined {
  return layout.groups.find((group) => group.tabs.includes(uri));
}

/**
 * 普通打开：uri 已在任意组打开时聚焦已有标签（不重复建标签）；
 * 否则追加到指定组（默认当前活动组）末尾。
 */
export function openUri(
  layout: EditorLayoutState,
  uri: string,
  options: { groupId?: string; activate?: boolean } = {}
): EditorLayoutState {
  const existing = findGroupWithUri(layout, uri);
  if (existing) {
    return options.activate === false
      ? layout
      : activateTab(layout, existing.id, uri);
  }
  const targetId = options.groupId ?? layout.activeGroupId;
  if (!layout.groups.some((group) => group.id === targetId)) return layout;
  return addTabToGroup(layout, targetId, uri, options.activate !== false);
}

/**
 * 在指定组中打开（允许同一文档在不同组各开一个视图，但同组内不重复）。
 * 分屏复制当前文档、或把文件打开到特定组时使用。
 */
export function openUriInGroup(
  layout: EditorLayoutState,
  groupId: string,
  uri: string,
  options: { activate?: boolean } = {}
): EditorLayoutState {
  if (!layout.groups.some((group) => group.id === groupId)) return layout;
  return addTabToGroup(layout, groupId, uri, options.activate !== false);
}

function addTabToGroup(
  layout: EditorLayoutState,
  groupId: string,
  uri: string,
  activate: boolean
): EditorLayoutState {
  return {
    ...layout,
    activeGroupId: activate ? groupId : layout.activeGroupId,
    groups: layout.groups.map((group) => {
      if (group.id !== groupId) return group;
      const tabs = group.tabs.includes(uri) ? group.tabs : [...group.tabs, uri];
      // 后台打开且组里已有活动标签时不抢焦点；空组没有活动标签时才顺带选中它。
      const activeUri = activate || group.activeUri === undefined ? uri : group.activeUri;
      return { ...group, tabs, activeUri };
    })
  };
}

/** 激活某个组里的某个标签，并把焦点切到该组。 */
export function activateTab(
  layout: EditorLayoutState,
  groupId: string,
  uri: string,
  focusGroup = true
): EditorLayoutState {
  const group = layout.groups.find((candidate) => candidate.id === groupId);
  if (!group || !group.tabs.includes(uri)) return layout;
  return {
    ...layout,
    activeGroupId: focusGroup ? groupId : layout.activeGroupId,
    groups: layout.groups.map((candidate) =>
      candidate.id === groupId ? { ...candidate, activeUri: uri } : candidate
    )
  };
}

/** 聚焦指定组（保留该组自己的活动标签）。 */
export function focusGroup(layout: EditorLayoutState, groupId: string): EditorLayoutState {
  if (layout.activeGroupId === groupId) return layout;
  if (!layout.groups.some((group) => group.id === groupId)) return layout;
  return { ...layout, activeGroupId: groupId };
}

/**
 * 从指定组关闭一个标签：
 * - 若关闭的是活动标签，活动标签落到原位置的下一个，越界取最后一个；
 * - 关掉组内最后一个标签时收起该组（仅剩一个组时保留空组，留作新文件的落点）；
 * - 若被收起的组正是活动组，焦点交给相邻的左/右侧组。
 */
export function closeTab(layout: EditorLayoutState, groupId: string, uri: string): EditorLayoutState {
  const groupIndex = layout.groups.findIndex((group) => group.id === groupId);
  if (groupIndex < 0) return layout;
  const group = layout.groups[groupIndex];
  const tabIndex = group.tabs.indexOf(uri);
  if (tabIndex < 0) return layout;

  const remaining = group.tabs.filter((tab) => tab !== uri);
  const revised: EditorGroupState = {
    ...group,
    tabs: remaining,
    activeUri: group.activeUri === uri
      ? remaining[Math.min(tabIndex, remaining.length - 1)]
      : group.activeUri
  };

  if (remaining.length === 0 && layout.groups.length > 1) {
    const groups = layout.groups.filter((candidate) => candidate.id !== groupId);
    const nextActiveGroupId = layout.activeGroupId === groupId
      ? (groups[Math.min(groupIndex, groups.length - 1)] ?? groups[0]).id
      : layout.activeGroupId;
    return { groups, activeGroupId: nextActiveGroupId };
  }

  return {
    ...layout,
    groups: layout.groups.map((candidate, index) => (index === groupIndex ? revised : candidate))
  };
}

/** 批量移除满足条件的 uri（删除文件、关闭文档、结束 diff 会话等场景共用）。 */
export function removeUris(layout: EditorLayoutState, predicate: (uri: string) => boolean): EditorLayoutState {
  let changed = false;
  const mapped = layout.groups.map((group) => {
    const kept: string[] = [];
    let activeUri = group.activeUri;
    group.tabs.forEach((uri, index) => {
      if (!predicate(uri)) {
        kept.push(uri);
        return;
      }
      changed = true;
      if (uri === group.activeUri) {
        // 找到被关闭活动标签之后的第一个保留项；没有就退回前面剩下的最后一个。
        activeUri = group.tabs.slice(index + 1).find((candidate) => !predicate(candidate))
          ?? kept[kept.length - 1];
      }
    });
    return { ...group, tabs: kept, activeUri: kept.includes(activeUri ?? '') ? activeUri : kept[kept.length - 1] };
  });
  if (!changed) return layout;

  // 收起已空的多余组；始终保留至少一个组作为容器。
  const nonEmpty = mapped.filter((group) => group.tabs.length > 0);
  const groups = nonEmpty.length > 0 ? nonEmpty : [mapped[0]];
  const activeGroupId = groups.some((group) => group.id === layout.activeGroupId)
    ? layout.activeGroupId
    : groups[0].id;
  return { groups, activeGroupId };
}

/** 重命名/另存为：把所有组里的旧 uri 迁到新 uri（同组内自动去重）。 */
export function replaceUri(layout: EditorLayoutState, from: string, to: string): EditorLayoutState {
  if (from === to) return layout;
  return {
    ...layout,
    groups: layout.groups.map((group) => {
      if (!group.tabs.includes(from)) {
        return group.activeUri === from ? { ...group, activeUri: to } : group;
      }
      const migrated = group.tabs.map((uri) => (uri === from ? to : uri));
      return {
        ...group,
        tabs: [...new Set(migrated)],
        activeUri: group.activeUri === from ? to : group.activeUri
      };
    })
  };
}

/** 把某个已存在的 uri 设为活动标签并聚焦其所在组；uri 不存在时保持原布局。 */
export function focusUri(layout: EditorLayoutState, uri: string): EditorLayoutState {
  const group = findGroupWithUri(layout, uri);
  return group ? activateTab(layout, group.id, uri) : layout;
}

/**
 * 在 fromGroupId 右侧拆出一个新组：
 * - 默认把当前活动标签复制到新组（同一文档两侧共享模型，编辑实时同步）；
 * - 也可显式传入 uri；from 组没有活动标签时得到空组。
 * 返回新布局与新组 id，便于调用方立即对新组操作。
 */
export function splitGroup(
  layout: EditorLayoutState,
  fromGroupId: string,
  uri?: string
): { layout: EditorLayoutState; groupId: string } {
  const fromIndex = layout.groups.findIndex((group) => group.id === fromGroupId);
  if (fromIndex < 0) return { layout, groupId: layout.activeGroupId };

  const from = layout.groups[fromIndex];
  const targetUri = uri ?? from.activeUri;
  const groupId = nextGroupId(layout);
  const created: EditorGroupState = {
    id: groupId,
    tabs: targetUri ? [targetUri] : [],
    activeUri: targetUri
  };
  const groups = [...layout.groups];
  groups.splice(fromIndex + 1, 0, created);
  return { layout: { groups, activeGroupId: groupId }, groupId };
}

function nextGroupId(layout: EditorLayoutState): string {
  const max = layout.groups.reduce((highest, group) => {
    const match = /^group-(\d+)$/.exec(group.id);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `group-${max + 1}`;
}
