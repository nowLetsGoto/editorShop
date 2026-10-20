import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';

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
  return (
    <div {...stylex.props(styles.toolbar)}>
      <button type="button" {...stylex.props(styles.button)} onClick={onOpenFile}>打开文件</button>
      <button type="button" {...stylex.props(styles.button)} onClick={onOpenFolder}>打开文件夹</button>
      <button type="button" {...stylex.props(styles.button)} onClick={onSave}>保存</button>
      <button type="button" {...stylex.props(styles.button)} onClick={onSaveAs}>另存为</button>
      <button type="button" {...stylex.props(styles.button)} onClick={onFind}>查找替换</button>
    </div>
  );
}
