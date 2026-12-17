import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';
import { ResizableSplit } from './ResizableSplit';
import type { EditorLayoutState } from './editor-layout';

/**
 * 编辑组容器：按 layout.groups 的左右顺序渲染每一组，并提供组间可拖拽分隔条。
 * 具体组内的标签栏与内容由 renderGroup 注入，容器本身不关心打开的是文档、设置还是 diff。
 */
export function EditorGroups({ layout, renderGroup, onFocusGroup }: {
  layout: EditorLayoutState;
  renderGroup: (groupId: string) => ReactNode;
  onFocusGroup?: (groupId: string) => void;
}): JSX.Element {
  const t = useT();
  // 只有一个组时焦点归属没有歧义，不画活动组描边；否则整块主区域左右边缘会出现两条常驻蓝线。
  const showActiveOutline = layout.groups.length > 1;
  return (
    <ResizableSplit>
      {layout.groups.map((group) => {
        const active = group.id === layout.activeGroupId;
        return (
          <div
            key={group.id}
            role="group"
            aria-label={t('editor.groupLabel')}
            data-active-group={active ? 'true' : 'false'}
            {...stylex.props(styles.editorGroup, showActiveOutline && active && styles.editorGroupActive)}
            // 点击或聚焦组内任意区域都切换到该组，保存/查找等命令才会作用于它。
            onMouseDownCapture={() => onFocusGroup?.(group.id)}
            onFocusCapture={() => onFocusGroup?.(group.id)}
          >
            {renderGroup(group.id)}
          </div>
        );
      })}
    </ResizableSplit>
  );
}
