import { AccessibleDialog } from '../ui/radix-boundary';
import { useT } from '../i18n/I18nProvider';

export function RecoveryDialog({ open, onOpenChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): JSX.Element {
  const t = useT();
  return (
    <AccessibleDialog open={open} title={t('dialog.recoveryTitle')} onOpenChange={onOpenChange}>
      <p>{t('dialog.recoveryBody')}</p>
    </AccessibleDialog>
  );
}
