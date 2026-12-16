import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { AccessibleDialog } from '../ui/radix-boundary';
import { useT } from '../i18n/I18nProvider';

// 只负责收集新名字，不做校验、不发请求；Escape 取消由 AccessibleDialog（Radix）承担。
export function RenameDialog({ open, initialName, onSubmit, onCancel }: {
  open: boolean;
  initialName: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}): JSX.Element {
  const t = useT();
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setName(initialName);
  }, [open, initialName]);

  useEffect(() => {
    if (open) inputRef.current?.select();
  }, [open]);

  const submit = (): void => {
    // 名字没变就没有必要往返一次 IPC。
    if (name === initialName) onCancel();
    else onSubmit(name);
  };

  return (
    <AccessibleDialog open={open} title={t('dialog.renameTitle')} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <input
        ref={inputRef}
        value={name}
        aria-label={t('dialog.renameLabel')}
        {...stylex.props(styles.renameInput)}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          submit();
        }}
      />
      <div {...stylex.props(styles.dialogActions)}>
        <button type="button" {...stylex.props(styles.button)} onClick={onCancel}>{t('common.cancel')}</button>
        <button type="button" {...stylex.props(styles.button)} onClick={submit}>{t('common.confirm')}</button>
      </div>
    </AccessibleDialog>
  );
}
