import { Fragment } from 'react';
import type { DirectoryEntry } from '../../shared/protocol';
import * as stylex from '@stylexjs/stylex';
import { useT } from '../i18n/I18nProvider';
import { styles } from '../styles/workbench.stylex';
import type { DraftRowPlacement, TreeRow } from './file-tree-rows';
import { FileTypeIcon } from './FileTypeIcon';
import { InlineNameInput } from './InlineNameInput';
import type { NameValidation } from './entry-name-validation';

/**
 * 行内输入框左侧缩进：与同层文件图标左边缘对齐。
 * 6 = 行左内边距，10 = 箭头固定宽度，5 = flex gap（三者与 treeButton / treeArrow 保持一致）。
 */
const DRAFT_ICON_OFFSET = 6 + 10 + 5;

/** 行内新建输入行的数据：插在哪由 placement 决定，提交/取消回调交给上层。 */
export interface TreeDraft {
  placement: DraftRowPlacement;
  label: string;
  /** 失败重试时带入原名称；首次新建为空。 */
  initialName?: string;
  /** 实时校验，错误会阻止提交并显示在输入框下。 */
  validate?: (name: string) => NameValidation | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

export function FileTree({ rows, onToggle, onOpen, onContextMenu, cutUri, selectedUri, draft }: {
  rows: TreeRow[];
  onToggle: (entry: DirectoryEntry) => void;
  onOpen: (entry: DirectoryEntry) => void;
  onContextMenu: (entry: DirectoryEntry, position: { x: number; y: number }) => void;
  cutUri?: string;
  /** 当前定位到的条目：高亮展示，新建条目等动作以它为基准。 */
  selectedUri?: string;
  /** 正在新建条目时，在目标目录的子级位置渲染的行内输入框。 */
  draft?: TreeDraft;
}): JSX.Element {
  const t = useT();
  const draftRow = draft && (
    <li>
      <div
        {...stylex.props(styles.treeDraftRow)}
        style={{ paddingLeft: DRAFT_ICON_OFFSET + draft.placement.depth * 12 }}
      >
        <InlineNameInput
          label={draft.label}
          initialName={draft.initialName}
          validate={draft.validate}
          onSubmit={draft.onSubmit}
          onCancel={draft.onCancel}
        />
      </div>
    </li>
  );

  return (
    <ul {...stylex.props(styles.tree)} aria-label={t('explorer.fileTree')}>
      {rows.map(({ entry, depth, expanded }, index) => {
        const isDirectory = entry.type === 'directory';
        const rowStyle = stylex.props(
          styles.treeButton,
          entry.uri === selectedUri && styles.treeRowSelected,
          entry.uri === cutUri && styles.treeRowCut
        );
        return (
          <Fragment key={entry.uri}>
            {draft && draft.placement.index === index && draftRow}
            <li>
              <button
                type="button"
                className={rowStyle.className}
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
          </Fragment>
        );
      })}
      {draft && draft.placement.index === rows.length && draftRow}
    </ul>
  );
}
