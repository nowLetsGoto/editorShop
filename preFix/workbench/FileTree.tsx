import type { DirectoryEntry } from '../../shared/protocol';
import * as stylex from '@stylexjs/stylex';
import { useT } from '../i18n/I18nProvider';
import { styles } from '../styles/workbench.stylex';
import type { TreeRow } from './file-tree-rows';
import { FileTypeIcon } from './FileTypeIcon';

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
      {rows.map(({ entry, depth, expanded }) => {
        const isDirectory = entry.type === 'directory';
        return (
          <li key={entry.uri}>
            <button
              type="button"
              className={entry.uri === cutUri ? `${rowStyle.className} ${cutStyle.className}` : rowStyle.className}
              // 缩进随 depth 变化，StyleX 静态表无法表达动态值，故用内联样式叠加。
              style={{ ...rowStyle.style, paddingLeft: 6 + depth * 12 }}
              onClick={() => (isDirectory ? onToggle(entry) : onOpen(entry))}
              onContextMenu={(event) => {
                event.preventDefault();
                onContextMenu(entry, { x: event.clientX, y: event.clientY });
              }}
            >
              {/* 箭头占固定宽度：让它与文件名的左边界在每一层都对齐，
                  否则展开/收起切换时整行文字会左右跳动。 */}
              <span {...stylex.props(styles.treeArrow)}>{isDirectory ? (expanded ? '▾' : '▸') : ''}</span>
              <FileTypeIcon query={{ path: entry.uri, kind: isDirectory ? 'folder' : 'file', expanded: isDirectory ? expanded : undefined }} />
              <span {...stylex.props(styles.treeLabel)}>{entry.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
