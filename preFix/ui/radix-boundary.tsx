import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';

export function AccessibleDialog({
  open,
  title,
  children,
  onOpenChange,
  wide = false
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onOpenChange: (open: boolean) => void;
  // 宽版：设置页这类需要左右两栏的内容用它，只覆盖尺寸。
  wide?: boolean;
}): JSX.Element {
  const t = useT();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay {...stylex.props(styles.dialogOverlay)} />
        <Dialog.Content {...stylex.props(styles.dialogContent, wide && styles.dialogContentWide)}>
          <Dialog.Title {...stylex.props(styles.dialogTitle)}>{title}</Dialog.Title>
          {children}
          <Dialog.Close asChild>
            <button type="button" {...stylex.props(styles.button)}>{t('common.close')}</button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
