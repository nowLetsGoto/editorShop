import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';

export type MonogramTone = 0 | 1 | 2;

/**
 * 活动栏里的插件标识：小号首字母块。
 * 已安装记录里没有图标地址、市场图标也不保证随时可下载，首字母永远可用且稳定。
 */
export function ExtensionMonogram({ name, tone }: {
  name: string;
  tone: MonogramTone;
}): JSX.Element {
  const toneStyle = tone === 1
    ? styles.activityMonogramOrange
    : tone === 2 ? styles.activityMonogramPurple : styles.activityMonogramBlue;

  return (
    <span aria-hidden="true" {...stylex.props(styles.activityMonogram, toneStyle)}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** 由扩展 id 决定块颜色：同一插件每次渲染颜色一致，不同插件尽量错开。 */
export function monogramTone(id: string): MonogramTone {
  let hash = 0;
  for (const char of id) hash = (hash + char.charCodeAt(0)) % 3;
  return hash as MonogramTone;
}
