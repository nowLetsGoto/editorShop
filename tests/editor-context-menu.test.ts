import { describe, expect, it, vi } from 'vitest';
import { buildEditorMenu } from '../preFix/workbench/editor-context-menu';

function labels(items: ReturnType<typeof buildEditorMenu>): string[] {
  return items.filter((item) => !item.separator).map((item) => item.label ?? '');
}

describe('buildEditorMenu', () => {
  it('按主流编辑器的顺序给出剪切/复制/粘贴', () => {
    const items = buildEditorMenu(() => undefined, true);

    expect(labels(items).slice(0, 3)).toEqual(['剪切', '复制', '粘贴']);
  });

  it('没有选中内容时剪切与复制不可用，粘贴仍可用', () => {
    const items = buildEditorMenu(() => undefined, false);
    const byLabel = (label: string) => items.find((item) => item.label === label);

    expect(byLabel('剪切')?.disabled).toBe(true);
    expect(byLabel('复制')?.disabled).toBe(true);
    expect(byLabel('粘贴')?.disabled).toBeFalsy();
  });

  it('有选中内容时剪切与复制可用', () => {
    const items = buildEditorMenu(() => undefined, true);
    const byLabel = (label: string) => items.find((item) => item.label === label);

    expect(byLabel('剪切')?.disabled).toBe(false);
    expect(byLabel('复制')?.disabled).toBe(false);
  });

  it('每个菜单项把对应的 Monaco 动作 id 转发出去', () => {
    const run = vi.fn();
    const items = buildEditorMenu(run, true);

    items.find((item) => item.label === '剪切')?.onSelect?.();
    items.find((item) => item.label === '粘贴')?.onSelect?.();
    items.find((item) => item.label === '撤销')?.onSelect?.();

    expect(run.mock.calls.map(([command]) => command)).toEqual([
      'editor.action.clipboardCutAction',
      'editor.action.clipboardPasteAction',
      'undo'
    ]);
  });

  it('用分隔线分组，且每项都有稳定 id 与快捷键提示', () => {
    const items = buildEditorMenu(() => undefined, true);
    const commandItems = items.filter((item) => !item.separator);

    expect(items.some((item) => item.separator)).toBe(true);
    expect(new Set(commandItems.map((item) => item.id)).size).toBe(commandItems.length);
    expect(commandItems.every((item) => (item.shortcut ?? '').length > 0)).toBe(true);
  });

  it('替换项转发 Monaco 的查找替换动作', () => {
    const run = vi.fn();
    const items = buildEditorMenu(run, true);

    items.find((item) => item.label === '替换')?.onSelect?.();

    expect(run).toHaveBeenCalledWith('editor.action.startFindReplaceAction');
  });

  it('查找与替换相邻，且替换排在查找之后', () => {
    const names = labels(buildEditorMenu(() => undefined, true));

    expect(names.indexOf('替换')).toBe(names.indexOf('查找') + 1);
  });
});
