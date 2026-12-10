import { AccessibleDialog } from '../ui/radix-boundary';
import { useT } from '../i18n/I18nProvider';

export function ConflictDialog({ open, onOpenChange, onReload }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReload: () => void;
}): JSX.Element {
  const t = useT();
  return (
    <AccessibleDialog open={open} title={t('dialog.conflictTitle')} onOpenChange={onOpenChange}>
      <p>{t('dialog.conflictBody')}</p>
      <button type="button" onClick={onReload}>{t('dialog.reloadFromDisk')}</button>
    </AccessibleDialog>
  );
}
