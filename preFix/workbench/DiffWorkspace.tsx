import { useEffect, useMemo, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { DocumentController } from '../core/document-controller';
import type { GitLineRange, Preferences } from '../../shared/protocol';
import { styles } from '../styles/workbench.stylex';
import { DiffOverviewRuler, type OverviewJump } from './DiffOverviewRuler';
import { DiffSidePane, type DiffSide } from './DiffSidePane';
import { DiffSplitPane } from './DiffSplitPane';
import type { BlameProvider } from './EditorPane';
import { EditorPane } from './EditorPane';
import { sideLabel, snapshotForSide, type DiffSession } from './diff-session';
import { diffGaps, type DiffGap } from './diff-gap';
import { countLines } from './diff-overview-model';
import { useT } from '../i18n/I18nProvider';
import { createScrollLink } from './scroll-sync';

export type DiffWorkspaceStatus = 'loading' | 'ready' | 'error';

const NO_GAPS: DiffGap[] = [];

export function DiffWorkspace({
  session,
  status,
  path,
  title,
  error,
  document,
  preferences,
  blame,
  onClose,
  onEditorBlur
}: {
  session?: DiffSession;
  status: DiffWorkspaceStatus;
  path: string;
  title: string;
  error?: string;
  document?: DocumentController;
  preferences: Preferences;
  blame?: BlameProvider;
  onClose: () => void;
  /** 右侧可编辑编辑器失焦：交给上层自动保存。 */
  onEditorBlur?: (document: DocumentController) => void;
}): JSX.Element {
  const t = useT();
  // 左右共用一个滚动链路：滚哪边，另一边都跟着走，改动点才看得清。
  const scrollLink = useMemo(() => createScrollLink(), []);
  // 概览标尺点出来的跳转目标。nonce 让「同一处改动连点两次」也算一次新请求，
  // 否则 revealLine 没变，两个 pane 的 effect 都不会重跑，视图就不会重新居中。
  // key 记下产生它的那次会话，换文件后旧目标直接作废（见下方 activeJump）。
  const [jump, setJump] = useState<{ key: string; original: number; modified: number; nonce: number }>();
  const ready = status === 'ready' && session !== undefined;
  const displayStatus: DiffWorkspaceStatus = status === 'ready' && !session ? 'loading' : status;
  const currentTitle = ready ? session.title : title;
  const currentPath = ready ? session.path : path;
  const original = ready ? snapshotForSide(session.diff, 'original') : { text: '', ranges: [] as GitLineRange[] };
  const modified = ready ? snapshotForSide(session.diff, 'modified') : { text: '', ranges: [] as GitLineRange[] };
  const originalNotice = ready && session.diff.binary
    ? t('diff.binaryNoDiff')
    : ready && session.diff.truncated ? t('diff.truncated') : undefined;
  // 占位按 hunk 推导，且必须记住数组身份：每次渲染都新建一份会让编辑器重复重排 view zone。
  const hunks = ready ? session.diff.hunks : undefined;
  const originalGaps = useMemo(() => (hunks ? diffGaps(hunks, 'original') : NO_GAPS), [hunks]);
  const modifiedGaps = useMemo(() => (hunks ? diffGaps(hunks, 'modified') : NO_GAPS), [hunks]);
  // 会话身份：换文件/换暂存状态/换提交都算另一次差异，标尺留下的跳转目标必须清掉，
  // 否则新文件会先滚到上一个文件的行号上。
  const sessionKey = ready ? `${session.path}|${session.staged ? 'staged' : 'worktree'}|${session.commitHash ?? ''}` : '';
  useEffect(() => {
    setJump(undefined);
  }, [sessionKey]);
  // 子组件的 effect 先于这里的 effect 执行：换会话的首帧就可能拿着上一个文件的行号滚一次。
  // 所以渲染时再按 key 比对一次，跳转目标只在产生它的那次会话里有效。
  const activeJump = jump && jump.key === sessionKey ? jump : undefined;
  // 两侧各自滚到第一处改动：hunk 的 start 在「这一侧没有行」时就是缺行位置的前一行。
  // 点过概览标尺之后以跳转目标为准，此时 revealLine 由 jump 驱动。
  const originalRevealLine = activeJump?.original ?? hunks?.[0]?.original.start;
  const modifiedRevealLine = activeJump?.modified ?? hunks?.[0]?.modified.start;
  const leftLabel = ready ? sideLabel(session, 'original', t) : t('diff.before');
  const rightLabel = ready ? sideLabel(session, 'modified', t) : t('diff.after');
  const rightHasDocument = ready && !session.staged && session.editable && document !== undefined;
  const rightUnavailable = ready && !session.staged && (!session.editable || !document);
  // nonce 只递增、不参与定位：连点同一块时 revealLine 没变，靠它把两侧的 effect 重新触发一次。
  const handleOverviewJump = (target: OverviewJump): void => {
    setJump((prev) => ({ key: sessionKey, ...target, nonce: (prev?.nonce ?? 0) + 1 }));
  };
  // 概览标尺只在真有文本差异时出现：二进制、空 hunk 都没有可点的块。
  // 行数按 Monaco 语义算（末尾换行多一行），否则越靠文件末尾的块偏得越多。
  const overview = ready && session && hunks && hunks.length > 0 && !session.diff.binary
    ? <DiffOverviewRuler
        hunks={hunks}
        originalLines={countLines(session.diff.original)}
        modifiedLines={countLines(session.diff.modified)}
        onJump={handleOverviewJump}
      />
    : undefined;

  const renderStatus = (side: DiffSide): JSX.Element | undefined => {
    if (displayStatus === 'loading') {
      return <p role="status" {...stylex.props(styles.diffStatusMessage)}>{t('diff.reading', { title: currentTitle })}</p>;
    }
    if (displayStatus === 'error') {
      return <p role="alert" {...stylex.props(styles.diffStatusMessage)}>{t('diff.readError', { title: currentTitle, error: error ?? t('common.unknownError') })}</p>;
    }
    if (ready && side === 'original' && (session.changeKind === 'added' || session.changeKind === 'untracked')) {
      return <p role="status" {...stylex.props(styles.diffStatusMessage)}>{t('diff.newFile')}</p>;
    }
    if (ready && side === 'modified' && session.changeKind === 'deleted') {
      return <p role="status" {...stylex.props(styles.diffStatusMessage)}>{t(session.staged ? 'diff.stagedDeleted' : 'diff.fileDeleted')}{t('diff.worktreeMissing')}</p>;
    }
    if (rightUnavailable && side === 'modified') {
      return <p role="status" {...stylex.props(styles.diffStatusMessage)}>{t('diff.worktreeNotEditable')}</p>;
    }
    if (ready && session.diff.binary) {
      return <p role="status" {...stylex.props(styles.diffStatusMessage)}>{t('diff.binaryNoContent')}</p>;
    }
    return undefined;
  };

  const renderSnapshotPane = (side: DiffSide): JSX.Element => {
    const snapshot = side === 'original' ? original : modified;
    // 右侧快照的行内 blame：暂存差异查索引，历史提交查那个提交本身；左侧永远是「改动前」，不查。
    const blameSide = ready && side === 'modified' && blame !== undefined;
    const snapshotBlame = blameSide ? blame : undefined;
    const blameSource = session?.commitHash ? 'commit' : 'index';
    return (
      <div {...stylex.props(styles.diffGroupContent)}>
        <div {...stylex.props(styles.diffGroupBody)}>
          <div {...stylex.props(styles.diffPaneSlot)}>
            <DiffSidePane
              uri={currentPath || currentTitle}
              text={ready && (side === 'original' || session.staged) ? snapshot.text : ''}
              ranges={ready ? snapshot.ranges : []}
              gaps={side === 'original' ? originalGaps : modifiedGaps}
              revealLine={side === 'original' ? originalRevealLine : modifiedRevealLine}
              revealNonce={activeJump?.nonce}
              side={side}
              fontSize={preferences.fontSize}
              notice={side === 'original' ? originalNotice : undefined}
              blame={snapshotBlame}
              blameSource={blameSource}
              blameRevision={session?.commitHash}
              scrollLink={scrollLink}
            />
          </div>
          {/* 标尺只挂「改动后」这一侧：它同时驱动左右两边滚动，左边再放一条只是重复。
              它是并排的一列而不是浮层，代码不会被遮住，编辑器滚动条自然落在它的左侧。 */}
          {side === 'modified' && overview}
        </div>
        {renderStatus(side)}
      </div>
    );
  };

  const renderGroup = (side: DiffSide): JSX.Element => {
    const label = side === 'original' ? leftLabel : rightLabel;
    const isEditableRight = side === 'modified' && rightHasDocument;
    return (
      <section aria-label={t('diff.editorGroup', { label })} {...stylex.props(styles.diffEditorGroup)}>
        <div {...stylex.props(styles.diffGroupHeader)}>
          <div role="tablist" aria-label={t('diff.tabList', { label })} {...stylex.props(styles.diffGroupTabs)}>
            <button
              type="button"
              role="tab"
              aria-selected="true"
              aria-label={t('diff.tabLabel', { label, title: currentTitle })}
              title={currentPath}
              {...stylex.props(styles.diffGroupTab)}
            >
              <span {...stylex.props(styles.diffGroupTabLabel)}>{label} · {currentTitle}</span>
            </button>
          </div>
          <span {...stylex.props(styles.diffModeLabel)}>{t(isEditableRight ? 'common.editable' : 'common.readOnly')}</span>
          <button
            type="button"
            aria-label={t('diff.closeGroup', { label })}
            title={t('diff.closeWorkspace')}
            {...stylex.props(styles.diffGroupClose)}
            onClick={onClose}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {side === 'modified' && isEditableRight ? (
          <div {...stylex.props(styles.diffGroupContent)}>
            <div {...stylex.props(styles.diffGroupBody)}>
              <div {...stylex.props(styles.diffPaneSlot)}>
                <EditorPane
                  document={document}
                  groupId="diff"
                  preferences={preferences}
                  blame={blame}
                  diffRanges={ready ? session.diff.modifiedRanges : undefined}
                  diffGaps={modifiedGaps}
                  revealLine={modifiedRevealLine}
                  revealNonce={activeJump?.nonce}
                  fillAvailableSpace
                  scrollLink={scrollLink}
                  onBlur={onEditorBlur}
                />
              </div>
              {overview}
            </div>
            {ready && session.diff.binary && renderStatus(side)}
          </div>
        ) : renderSnapshotPane(side)}
      </section>
    );
  };

  return (
    <div aria-label={t('diff.workspaceAria')} {...stylex.props(styles.diffWorkspace)}>
      <DiffSplitPane left={renderGroup('original')} right={renderGroup('modified')} />
    </div>
  );
}
