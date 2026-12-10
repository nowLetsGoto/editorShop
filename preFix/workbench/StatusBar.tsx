import type { DocumentController } from '../core/document-controller';
import type { ExtensionStatusItem, GitStatus } from '../../shared/protocol';
import { changeCount } from './git-panel-model';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';
import { tCount, type Translate } from '../i18n/translate';

// 状态栏只读展示：不在这里发 IPC、不改状态，点击只是把请求转给上层。
// 扩展写入的项也走同一套渲染，避免再长出一条并行的状态栏。
export function StatusBar({ document, git, onOpenGit, extensionItems = [], onRunExtensionCommand, onOpenCommands }: {
  document: DocumentController | undefined;
  git: GitStatus | undefined;
  onOpenGit: () => void;
  extensionItems?: ExtensionStatusItem[];
  onRunExtensionCommand?: (command: string) => void;
  onOpenCommands?: () => void;
}): JSX.Element {
  const t: Translate = useT();
  const changes = changeCount(git);
  // 非仓库时不显示分支区，避免状态栏出现一行「无仓库」的噪音。
  const showGit = git?.isRepo === true;
  const items = [...extensionItems].sort((left, right) => right.priority - left.priority);

  return (
    <div {...stylex.props(styles.status)}>
      <span>{document?.uri ?? t('statusBar.noDocument')}</span>
      <span>{document?.meta.encoding ?? 'utf8'}</span>
      <span>{document?.meta.eol ?? 'LF'}</span>
      <span>{document?.dirty ? t('statusBar.unsaved') : t('statusBar.saved')}</span>
      {items.map((item) => (
        item.command && onRunExtensionCommand ? (
          <button
            key={item.id}
            type="button"
            title={item.tooltip ?? item.command}
            {...stylex.props(styles.statusGit)}
            onClick={() => onRunExtensionCommand(item.command as string)}
          >
            <span>{item.text}</span>
          </button>
        ) : (
          <span key={item.id} title={item.tooltip}>{item.text}</span>
        )
      ))}
      {onOpenCommands && (
        <button type="button" title={t('statusBar.commandPalette')} {...stylex.props(styles.statusCommands)} onClick={onOpenCommands}>
          {t('statusBar.commandPalette')}
        </button>
      )}
      {showGit && (
        <button
          type="button"
          {...stylex.props(styles.statusGit)}
          title={t('statusBar.openSourceControl')}
          onClick={onOpenGit}
        >
          <span>{git.branch ?? t('statusBar.detachedHead')}</span>
          {git.ahead > 0 && <span title={tCount(t, 'statusBar.ahead', git.ahead)}>{`↑${git.ahead}`}</span>}
          {git.behind > 0 && <span title={tCount(t, 'statusBar.behind', git.behind)}>{`↓${git.behind}`}</span>}
          <span title={tCount(t, 'statusBar.changes', changes)}>{tCount(t, 'statusBar.changeCount', changes)}</span>
        </button>
      )}
    </div>
  );
}
