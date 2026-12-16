import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { AccessibleDialog } from '../ui/radix-boundary';
import { useT } from '../i18n/I18nProvider';

// 纯展示确认框：不判断业务、不发请求，Escape 取消由 AccessibleDialog（Radix）承担。
export function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onCancel }: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}): JSX.Element {
  const t = useT();
  return (
    <AccessibleDialog
      open={open}
      title={title}
      onOpenChange={(next) => { if (!next) onCancel(); }}
      // 用 footer 承载动作区：走默认尾部会再渲染一个「关闭」，与这里的取消/确认重复。
      footer={(
        <div {...stylex.props(styles.dialogActions)}>
          <button type="button" {...stylex.props(styles.button)} onClick={onCancel}>{t('common.cancel')}</button>
          <button type="button" {...stylex.props(styles.button)} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      )}
    >
      <p {...stylex.props(styles.dialogMessage)}>{message}</p>
    </AccessibleDialog>
  );
}
