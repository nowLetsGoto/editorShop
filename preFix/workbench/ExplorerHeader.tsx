import * as stylex from '@stylexjs/stylex';
import { useT } from '../i18n/I18nProvider';
import { styles } from '../styles/workbench.stylex';
import { IconCollapseFolders, IconNewFile, IconNewFolder, IconRefresh } from './icons';

/**
 * 资源管理器「文件」分区的标题栏。
 * 标题本身是折叠开关；四个动作图标只在展开态出现——
 * 收起后列表不可见，图标再留着只会让人不知道它们作用于谁。
 * 本组件只负责展示与回传意图，文件树的状态仍由 ExplorerPane 统一管理。
 */
export function ExplorerHeader({ open, onToggle, onNewFile, onNewFolder, onRefresh, onCollapse }: {
  open: boolean;
  onToggle: () => void;
  onNewFile: () => void;
  onNewFolder: () => void;
  onRefresh: () => void;
  onCollapse: () => void;
}): JSX.Element {
  const t = useT();

  return (
    <header {...stylex.props(styles.explorerHeader)}>
      <button
        type="button"
        aria-expanded={open}
        {...stylex.props(styles.explorerToggle)}
        onClick={onToggle}
      >
        <span {...stylex.props(styles.explorerChevron, !open && styles.explorerChevronCollapsed)}>▾</span>
        {t('explorer.filesSection')}
      </button>
      {open && (
        <div {...stylex.props(styles.explorerActions)}>
          <button
            type="button"
            title={t('explorer.newFile')}
            aria-label={t('explorer.newFile')}
            {...stylex.props(styles.explorerAction)}
            onClick={onNewFile}
          >
            <IconNewFile size={15} />
          </button>
          <button
            type="button"
            title={t('explorer.newFolder')}
            aria-label={t('explorer.newFolder')}
            {...stylex.props(styles.explorerAction)}
            onClick={onNewFolder}
          >
            <IconNewFolder size={15} />
          </button>
          <button
            type="button"
            title={t('common.refresh')}
            aria-label={t('common.refresh')}
            {...stylex.props(styles.explorerAction)}
            onClick={onRefresh}
          >
            <IconRefresh size={15} />
          </button>
          <button
            type="button"
            title={t('explorer.collapseFolders')}
            aria-label={t('explorer.collapseFolders')}
            {...stylex.props(styles.explorerAction)}
            onClick={onCollapse}
          >
            <IconCollapseFolders size={15} />
          </button>
        </div>
      )}
    </header>
  );
}
