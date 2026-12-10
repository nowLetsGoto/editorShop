import { describe, expect, it } from 'vitest';
import { buildEditorMenu } from '../preFix/workbench/editor-context-menu';

describe('编辑器右键菜单', () => {
  it('扩展动作追加在最后，并用分隔线隔开', () => {
    const items = buildEditorMenu(() => undefined, true, [{ id: 'ext:demo', label: '查看 blame' }]);

    expect(items.at(-1)?.label).toBe('查看 blame');
    expect(items.at(-2)?.separator).toBe(true);
  });

  it('没有扩展动作时不产生多余分隔线', () => {
    const items = buildEditorMenu(() => undefined, true);

    expect(items.some((item) => item.id === 'separator-extensions')).toBe(false);
  });
});
