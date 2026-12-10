import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';

export function Toolbar({
  onOpenFile,
  onOpenFolder,
  onSave,
  onSaveAs,
  onFind
}: {
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onFind: () => void;
}): JSX.Element {
  const t = useT();
  return (
    <div {...stylex.props(styles.toolbar)}>
      <button type="button" {...stylex.props(styles.button)} onClick={onOpenFile}>{t('toolbar.openFile')}</button>
      <button type="button" {...stylex.props(styles.button)} onClick={onOpenFolder}>{t('toolbar.openFolder')}</button>
      <button type="button" {...stylex.props(styles.button)} onClick={onSave}>{t('common.save')}</button>
      <button type="button" {...stylex.props(styles.button)} onClick={onSaveAs}>{t('toolbar.saveAs')}</button>
      <button type="button" {...stylex.props(styles.button)} onClick={onFind}>{t('toolbar.findReplace')}</button>
    </div>
  );
}
