import { describe, expect, it } from 'vitest';
import {
  activateTab,
  activeGroup,
  allUris,
  closeTab,
  createInitialLayout,
  findGroupWithUri,
  focusGroup,
  focusUri,
  openUri,
  openUriInGroup,
  removeUris,
  replaceUri,
  splitGroup
} from '../preFix/workbench/editor-layout';

describe('editor-layout 布局状态机', () => {
  it('初始只有一个空编辑组', () => {
    const layout = createInitialLayout();
    expect(layout.groups).toEqual([{ id: 'group-1', tabs: [] }]);
    expect(layout.activeGroupId).toBe('group-1');
    expect(activeGroup(layout).activeUri).toBeUndefined();
  });

  it('普通打开新 uri 追加到活动组并激活；再次打开只聚焦已有标签不重复添加', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/a.ts');
    layout = openUri(layout, '/b.ts');
    expect(layout.groups[0].tabs).toEqual(['/a.ts', '/b.ts']);
    expect(layout.groups[0].activeUri).toBe('/b.ts');

    layout = openUri(layout, '/a.ts');
    expect(layout.groups[0].tabs).toEqual(['/a.ts', '/b.ts']);
    expect(layout.groups[0].activeUri).toBe('/a.ts');
  });

  it('后台打开不抢当前活动标签与活动组', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/a.ts');
    layout = openUri(layout, '/b.ts', { activate: false });
    expect(layout.groups[0].tabs).toEqual(['/a.ts', '/b.ts']);
    expect(layout.groups[0].activeUri).toBe('/a.ts');
  });

  it('拆分把当前活动标签复制到右侧新组，并允许同一文档在两个组各有一个视图', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/a.ts');
    const result = splitGroup(layout, 'group-1');
    layout = result.layout;

    expect(result.groupId).toBe('group-2');
    expect(layout.groups.map((group) => group.id)).toEqual(['group-1', 'group-2']);
    expect(layout.groups[1]).toEqual({ id: 'group-2', tabs: ['/a.ts'], activeUri: '/a.ts' });
    expect(layout.activeGroupId).toBe('group-2');
    expect(allUris(layout)).toEqual(['/a.ts', '/a.ts']);
  });

  it('空组拆分得到空组，可随后打开新文件', () => {
    const initial = createInitialLayout();
    const { layout, groupId } = splitGroup(initial, 'group-1');
    expect(layout.groups[1]).toEqual({ id: groupId, tabs: [], activeUri: undefined });
    const next = openUri(layout, '/only-right.ts');
    expect(findGroupWithUri(next, '/only-right.ts')?.id).toBe(groupId);
  });

  it('openUriInGroup 在同一组内去重、不同组间允许重复', () => {
    let layout = createInitialLayout();
    layout = openUriInGroup(layout, 'group-1', '/a.ts');
    layout = openUriInGroup(layout, 'group-1', '/a.ts');
    expect(layout.groups[0].tabs).toEqual(['/a.ts']);
  });

  it('关闭活动标签后活动标签落到原位置的下一个，越界取最后一个', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/a.ts');
    layout = openUri(layout, '/b.ts');
    layout = openUri(layout, '/c.ts');
    layout = activateTab(layout, 'group-1', '/b.ts');
    layout = closeTab(layout, 'group-1', '/b.ts');
    expect(layout.groups[0].tabs).toEqual(['/a.ts', '/c.ts']);
    expect(layout.groups[0].activeUri).toBe('/c.ts');

    layout = closeTab(layout, 'group-1', '/c.ts');
    expect(layout.groups[0].activeUri).toBe('/a.ts');
  });

  it('关闭非活动标签不改变活动标签', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/a.ts');
    layout = openUri(layout, '/b.ts');
    layout = closeTab(layout, 'group-1', '/a.ts');
    expect(layout.groups[0].activeUri).toBe('/b.ts');
  });

  it('关掉非最后组的最后一个标签会收起该组，焦点交给相邻组', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/a.ts');
    const { layout: split } = splitGroup(layout, 'group-1');
    layout = split;
    expect(layout.groups).toHaveLength(2);

    layout = closeTab(layout, 'group-2', '/a.ts');
    expect(layout.groups).toHaveLength(1);
    expect(layout.groups[0].id).toBe('group-1');
    expect(layout.activeGroupId).toBe('group-1');
  });

  it('最后一个组的最后一个标签关闭后保留空组', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/a.ts');
    layout = closeTab(layout, 'group-1', '/a.ts');
    expect(layout.groups).toEqual([{ id: 'group-1', tabs: [], activeUri: undefined }]);
    expect(layout.activeGroupId).toBe('group-1');
  });

  it('removeUris 从所有组批量移除并正确回退活动标签、收起空组', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/a.ts');
    layout = openUri(layout, '/b.ts');
    const { layout: split } = splitGroup(layout, 'group-1', '/a.ts');
    layout = split;
    layout = openUriInGroup(layout, 'group-2', '/x.ts');
    layout = activateTab(layout, 'group-2', '/a.ts');

    layout = removeUris(layout, (uri) => uri === '/a.ts' || uri === '/x.ts');
    expect(layout.groups).toHaveLength(1);
    expect(layout.groups[0].tabs).toEqual(['/b.ts']);
    expect(allUris(layout)).toEqual(['/b.ts']);
    expect(layout.groups[0].activeUri).toBe('/b.ts');
  });

  it('replaceUri 迁移所有组里的标签与活动标签', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/old.ts');
    const { layout: split } = splitGroup(layout, 'group-1');
    layout = split;
    layout = replaceUri(layout, '/old.ts', '/new.ts');
    expect(allUris(layout)).toEqual(['/new.ts', '/new.ts']);
    expect(layout.groups.every((group) => group.activeUri === '/new.ts')).toBe(true);
  });

  it('focusGroup / focusUri 切换活动组与活动标签', () => {
    let layout = createInitialLayout();
    layout = openUri(layout, '/a.ts');
    const { layout: split } = splitGroup(layout, 'group-1');
    layout = split;
    layout = focusGroup(layout, 'group-1');
    expect(layout.activeGroupId).toBe('group-1');
    layout = focusUri(layout, '/a.ts');
    expect(layout.groups.find((group) => group.id === layout.activeGroupId)?.activeUri).toBe('/a.ts');
  });
});
