import { describe, expect, it } from 'vitest';
import { planOpenRequests, type OpenEntry, type WindowSnapshot } from '../loadFix/open/open-planner';

const file = (uri: string): OpenEntry => ({ uri, kind: 'file' });
const folder = (uri: string): OpenEntry => ({ uri, kind: 'directory' });
const window = (id: number, patch: Partial<WindowSnapshot> = {}): WindowSnapshot => ({
  id,
  isEmpty: true,
  ...patch
});

describe('OpenPlanner 窗口规划', () => {
  it('多个文件合并成一个批次落到聚焦窗口，且不会重复占用空窗口', () => {
    const steps = planOpenRequests(
      [file('/a.ts'), file('/b.ts')],
      [window(1, { workspaceUri: '/proj' }), window(2, { isEmpty: false, workspaceUri: '/other' })],
      { focusedWindowId: 1 }
    );
    expect(steps).toEqual([
      { action: 'open', windowId: 1, entries: [file('/a.ts'), file('/b.ts')] }
    ]);
  });

  it('多个文件夹各自占用一个窗口：空窗口最多复用一次，其余新建窗口', () => {
    const steps = planOpenRequests(
      [folder('/p1'), folder('/p2'), folder('/p3')],
      [window(1)],
      { focusedWindowId: 1 }
    );
    expect(steps).toEqual([
      { action: 'open', windowId: 1, entries: [folder('/p1')] },
      { action: 'open', entries: [folder('/p2')] },
      { action: 'open', entries: [folder('/p3')] }
    ]);
  });

  it('没有空窗口时每个文件夹都新建窗口', () => {
    const steps = planOpenRequests(
      [folder('/p1'), folder('/p2')],
      [window(1, { isEmpty: false, workspaceUri: '/current' })],
      { focusedWindowId: 1 }
    );
    expect(steps).toEqual([
      { action: 'open', entries: [folder('/p1')] },
      { action: 'open', entries: [folder('/p2')] }
    ]);
  });

  it('目录已在某个窗口打开时只聚焦该窗口，不重复加载', () => {
    const steps = planOpenRequests(
      [folder('/p1')],
      [window(1, { isEmpty: false, workspaceUri: '/p1' }), window(2)],
      { focusedWindowId: 2 }
    );
    expect(steps).toEqual([{ action: 'focus', windowId: 1 }]);
  });

  it('文件与文件夹混合：文件进聚焦窗口，文件夹另开窗口', () => {
    const steps = planOpenRequests(
      [file('/a.ts'), folder('/p1'), folder('/p2')],
      [window(1, { isEmpty: false, workspaceUri: '/current' })],
      { focusedWindowId: 1 }
    );
    expect(steps).toEqual([
      { action: 'open', windowId: 1, entries: [file('/a.ts')] },
      { action: 'open', entries: [folder('/p1')] },
      { action: 'open', entries: [folder('/p2')] }
    ]);
  });

  it('空窗口先被文件占用后，同批文件夹不能再复用它', () => {
    const steps = planOpenRequests(
      [file('/a.ts'), folder('/p1')],
      [window(1), window(2)],
      { focusedWindowId: 1 }
    );
    expect(steps).toEqual([
      { action: 'open', windowId: 1, entries: [file('/a.ts')] },
      { action: 'open', windowId: 2, entries: [folder('/p1')] }
    ]);
  });

  it('同一批里重复目录只处理一次', () => {
    const steps = planOpenRequests([folder('/p1'), folder('/p1')], [window(1)], { focusedWindowId: 1 });
    expect(steps).toEqual([{ action: 'open', windowId: 1, entries: [folder('/p1')] }]);
  });
});
