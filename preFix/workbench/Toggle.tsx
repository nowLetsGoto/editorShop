import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';

/**
 * 胶囊开关：替代原生 checkbox，观感与设置页卡片一致。
 *
 * 用 button + role="switch" 而不是自绘 checkbox：读屏语义与键盘可达性由原生 button 保证；
 * 可访问名由外部 <label htmlFor> 关联（button 属于 labelable 元素，点标题文字也能切换）。
 */
export function Toggle({ id, checked, onChange }: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}): JSX.Element {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      {...stylex.props(styles.toggle, checked && styles.toggleOn)}
      onClick={() => onChange(!checked)}
    >
      <span aria-hidden="true" {...stylex.props(styles.toggleThumb, checked && styles.toggleThumbOn)} />
    </button>
  );
}
