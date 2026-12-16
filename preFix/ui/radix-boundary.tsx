import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';

export function AccessibleDialog({
  open,
  title,
  description,
  footer,
  children,
  onOpenChange
}: {
  open: boolean;
  title: string;
  /** 可选说明：Radix 会把它接到 aria-describedby，读屏能读到弹窗是干什么的。 */
  description?: string;
  /**
   * 自定义底部操作区：表单类弹窗需要「取消 / 提交」两个按钮，
   * 由调用方决定顺序与语义，边界组件不猜。不传时保留原来的单个「关闭」按钮。
   */
  footer?: ReactNode;
  children: ReactNode;
  onOpenChange: (open: boolean) => void;
}): JSX.Element {
  const t = useT();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay {...stylex.props(styles.dialogOverlay)} />
        <Dialog.Content {...stylex.props(styles.dialogContent)}>
          <Dialog.Title {...stylex.props(styles.dialogTitle)}>{title}</Dialog.Title>
          {description && (
            <Dialog.Description {...stylex.props(styles.dialogDescription)}>{description}</Dialog.Description>
          )}
          {children}
          {footer ?? (
            <Dialog.Close asChild>
              <button type="button" {...stylex.props(styles.button)}>{t('common.close')}</button>
            </Dialog.Close>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
