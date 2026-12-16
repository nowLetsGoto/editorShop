import type { DirectoryEntry } from '../../shared/protocol';
import * as stylex from '@stylexjs/stylex';
import { useT } from '../i18n/I18nProvider';
import { styles } from '../styles/workbench.stylex';
import type { TreeRow } from './file-tree-rows';

export function FileTree({ rows, onToggle, onOpen, onContextMenu, cutUri }: {
  rows: TreeRow[];
  onToggle: (entry: DirectoryEntry) => void;
  onOpen: (entry: DirectoryEntry) => void;
  onContextMenu: (entry: DirectoryEntry, position: { x: number; y: number }) => void;
  cutUri?: string;
}): JSX.Element {
  const t = useT();
  const rowStyle = stylex.props(styles.treeButton);
  const cutStyle = stylex.props(styles.treeRowCut);

  return (
    <ul {...stylex.props(styles.tree)} aria-label={t('explorer.fileTree')}>
      {rows.map(({ entry, depth, expanded }) => (
        <li key={entry.uri}>
          <button
            type="button"
            className={entry.uri === cutUri ? `${rowStyle.className} ${cutStyle.className}` : rowStyle.className}
            // 缩进随 depth 变化，StyleX 静态表无法表达动态值，故用内联样式叠加。
            style={{ ...rowStyle.style, paddingLeft: 8 + depth * 12 }}
            onClick={() => (entry.type === 'directory' ? onToggle(entry) : onOpen(entry))}
            onContextMenu={(event) => {
              event.preventDefault();
              onContextMenu(entry, { x: event.clientX, y: event.clientY });
            }}
          >
            {entry.type === 'directory' ? (expanded ? '▾ ' : '▸ ') : '  '}
            {entry.name}
          </button>
        </li>
      ))}
    </ul>
  );
}
