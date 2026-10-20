import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { AccessibleDialog } from '../ui/radix-boundary';

// 纯展示确认框：不判断业务、不发请求，Escape 取消由 AccessibleDialog（Radix）承担。
export function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onCancel }: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}): JSX.Element {
  return (
    <AccessibleDialog open={open} title={title} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <p>{message}</p>
      <div {...stylex.props(styles.dialogActions)}>
        <button type="button" {...stylex.props(styles.button)} onClick={onCancel}>取消</button>
        <button type="button" {...stylex.props(styles.button)} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </AccessibleDialog>
  );
}
