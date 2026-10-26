import type * as monacoTypes from 'monaco-editor/esm/vs/editor/editor.api.js';
import type { DiffGap } from '../workbench/diff-gap';

export interface DiffGapZones {
  apply(gaps: readonly DiffGap[]): void;
  dispose(): void;
}

/**
 * 用 view zone 在缺行的一侧插入等高的斜线块。
 * view zone 是真的占掉这段高度，而不是画在现有行上：两侧总高因此对齐，
 * 滚动联动时同一处改动落在同一水平位置，才看得出「这边少了几行」。
 */
export function createDiffGapZones(editor: monacoTypes.editor.IStandaloneCodeEditor): DiffGapZones {
  let ids: string[] = [];

  const removeZones = (accessor: monacoTypes.editor.IViewZoneChangeAccessor): void => {
    for (const id of ids) accessor.removeZone(id);
    ids = [];
  };

  return {
    apply(gaps) {
      // 编辑器销毁后 changeViewZones 是空操作，不必额外判活。
      editor.changeViewZones((accessor) => {
        removeZones(accessor);
        ids = gaps.map((gap) => accessor.addZone({
          afterLineNumber: gap.afterLine,
          heightInLines: gap.lines,
          domNode: hatchNode()
        }));
      });
    },
    dispose() {
      if (ids.length === 0) return;
      editor.changeViewZones(removeZones);
    }
  };
}

// 内容与底色都交给 CSS：Monaco 只负责把这块高度和位置摆好。
function hatchNode(): HTMLElement {
  const node = document.createElement('div');
  node.className = 'diff-gap-fill';
  return node;
}
