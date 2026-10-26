import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';

export interface ActivityItem {
  id: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  // 数字徽标（源代码管理用它显示未提交文件数）；0 或 undefined 不渲染。
  badge?: number;
  // 传入被点的按钮：设置入口要靠它的位置把弹出面板锚在按钮旁边。
  onSelect: (element: HTMLButtonElement) => void;
}

// 只负责竖向渲染并转发点击，不认识「收起/搜索/文件/设置」这些语义。
// footerItems 贴在最底部（中间用弹性占位撑开），设置入口就是靠它落到左下角。
export function ActivityBar({ items, footerItems = [] }: {
  items: ActivityItem[];
  footerItems?: ActivityItem[];
}): JSX.Element {
  const renderItem = (item: ActivityItem): JSX.Element => (
    <button
      key={item.id}
      type="button"
      aria-pressed={item.active}
      aria-label={item.badge ? `${item.label}（${item.badge} 项改动）` : item.label}
      title={item.label}
      {...stylex.props(styles.activityButton, item.active && styles.activityButtonActive)}
      onClick={(event) => item.onSelect(event.currentTarget)}
    >
      {item.icon}
      {/* 徽标纯视觉提示，语义已并入 aria-label，避免读屏重复播报。 */}
      {item.badge ? (
        <span aria-hidden="true" {...stylex.props(styles.activityBadge)}>
          {item.badge > 99 ? '99+' : item.badge}
        </span>
      ) : null}
    </button>
  );

  return (
    <nav aria-label="活动栏" {...stylex.props(styles.activityBar)}>
      {items.map(renderItem)}
      {footerItems.length > 0 && <div {...stylex.props(styles.activityBarSpacer)} />}
      {footerItems.map(renderItem)}
    </nav>
  );
}
