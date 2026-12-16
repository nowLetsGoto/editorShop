import { useEffect, useRef, useState, type MouseEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { GitChange, GitCommitSummary, GitStatus } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { useT } from '../i18n/I18nProvider';
import { tCount, type Translate } from '../i18n/translate';
import { styles } from '../styles/workbench.stylex';
import { IconDiscard, IconGotoChange, IconMinus, IconPlus, IconRefresh, IconSourceControl } from './icons';
import { GitGraphPanel } from './GitGraphPanel';
import { FileTypeIcon } from './FileTypeIcon';
import { ContextMenu } from './ContextMenu';
import {
  canDiscardChange,
  dirName,
  discardablePaths,
  fileName,
  formatRelativeTime,
  gitIdentityCommands,
  identityText,
  splitChanges,
  statusLabel,
  statusLetter
} from './git-panel-model';

interface GitPanelProps {
  rootUri?: string;
  status?: GitStatus;
  error?: string;
  loading: boolean;
  /** 有写操作在跑：期间禁用所有会改仓库的按钮，避免抢 index.lock。 */
  busy: boolean;
  /** 当前编辑器里打开的文件（仓库相对路径），用于展示文件历史。 */
  activePath?: string;
  history: GitCommitSummary[];
  historyLoading: boolean;
  blameInline: boolean;
  /** 提交前是否先暂存全部改动。 */
  stageAllOnCommit: boolean;
  onToggleStageAll: (value: boolean) => void;
  onRefresh: () => void;
  onOpenDiff: (path: string, staged: boolean) => void;
  onStage: (paths: string[]) => void;
  onUnstage: (paths: string[]) => void;
  /** 撤回单个文件的工作区改动（回到 HEAD）。由 App 弹确认框后再执行。 */
  onDiscard: (path: string) => void;
  /** 撤回整组改动：只把可撤回的文件（在 HEAD 里有版本）传过去。 */
  onDiscardAll: (paths: string[]) => void;
  onCommit: (message: string) => Promise<boolean>;
  onOpenCommit: (hash: string) => void;
  onOpenTerminal: () => void;
  onToggleBlame: (value: boolean) => void;
  /** 在 Finder 中定位某个改动文件（路径相对仓库根）。 */
  onReveal: (path: string) => void;
  /** 提交图里点开某个提交的文件：在主区打开只读的「变更前 / 变更后」双栏。 */
  onOpenCommitFile: (hash: string, path: string) => void;
  /** 提交/暂存等写操作后自增，提交图据此重新拉取。 */
  refreshKey: number;
  /** 仓库根（含读授权）：提交图自己发 IPC，不再由上层代劳。 */
  root?: { uri: string; grantId: string };
}

// 侧栏的源代码管理。流程按「写信息 → 提交」设计：
// 提交是唯一的主操作，「暂存所有更改」只是它的修饰项；需要精细控制时才用分组与逐文件的 +/−。
// 所有 git 调用都在主进程，这里只负责展示与把用户动作转成回调。
export function GitPanel({
  rootUri, status, error, loading, busy, activePath, history, historyLoading,
  blameInline, stageAllOnCommit, onToggleStageAll, onRefresh, onOpenDiff,
  onStage, onUnstage, onDiscard, onDiscardAll, onCommit, onOpenCommit, onOpenTerminal, onToggleBlame, onReveal,
  onOpenCommitFile, refreshKey, root
}: GitPanelProps): JSX.Element {
  const t = useT();
  const [message, setMessage] = useState('');
  const [committing, setCommitting] = useState(false);
  const [copied, setCopied] = useState<string>();
  // 右键菜单：只记录位置与被点的相对路径，动作复用已有回调。
  const [menu, setMenu] = useState<{ x: number; y: number; path: string }>();
  const copyTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    if (copyTimer.current !== undefined) window.clearTimeout(copyTimer.current);
  }, []);

  // 复制命令：让用户不用手抄那两个 git config，粘到终端里改个名字就能执行。
  const copy = async (text: string): Promise<void> => {
    try {
      await editorAPI.writeClipboardText({ text });
      setCopied(text);
      if (copyTimer.current !== undefined) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(undefined), 1500);
    } catch {
      // 复制失败不打断：命令本身仍然可见，也可以手动选中。
    }
  };

  if (!rootUri) {
    return <section {...stylex.props(styles.gitPanel)}><p {...stylex.props(styles.sidebarHint)}>{t('app.openFolderFirst')}</p></section>;
  }

  if (error) {
    return (
      <section {...stylex.props(styles.gitPanel)} aria-label={t('git.title')}>
        <header {...stylex.props(styles.gitHeader)}>
          <strong>{t('git.title')}</strong>
          <button type="button" aria-label={t('git.refreshAria')} title={t('git.refresh')} {...stylex.props(styles.gitIconButton)} onClick={onRefresh}>
            <IconRefresh size={16} />
          </button>
        </header>
        <p {...stylex.props(styles.sidebarHint)}>{error}</p>
        <button type="button" {...stylex.props(styles.gitLinkButton)} onClick={onRefresh}>{t('common.retry')}</button>
      </section>
    );
  }

  if (!status) {
    return (
      <section {...stylex.props(styles.gitPanel)} aria-label={t('git.title')}>
        <header {...stylex.props(styles.gitHeader)}><strong>{t('git.title')}</strong></header>
        <p {...stylex.props(styles.sidebarHint)}>{loading ? t('git.loading') : t('git.noStatus')}</p>
      </section>
    );
  }

  if (!status.isRepo) {
    return (
      <section {...stylex.props(styles.gitPanel)} aria-label={t('git.title')}>
        <header {...stylex.props(styles.gitHeader)}>
          <strong>{t('git.title')}</strong>
          <button type="button" aria-label={t('git.refreshAria')} title={t('git.refresh')} {...stylex.props(styles.gitIconButton)} onClick={onRefresh}>
            <IconRefresh size={16} />
          </button>
        </header>
        <p {...stylex.props(styles.sidebarHint)}>{t('git.notRepo')}</p>
        <p {...stylex.props(styles.sidebarHint)}>
          {t('git.initHintPrefix')} <code {...stylex.props(styles.gitCommandInline)}>git init</code> {t('git.initHintSuffix')}
        </p>
        <button type="button" {...stylex.props(styles.gitLinkButton)} onClick={onOpenTerminal}>{t('common.openInTerminal')}</button>
      </section>
    );
  }

  const { staged, unstaged } = splitChanges(status);
  const missingIdentity = !status.identity.name || !status.identity.email;
  const pending = unstaged.length;
  // 「这次提交会包含多少文件」：勾选暂存全部时，工作区里的改动也算进来。
  const willCommit = staged.length + (stageAllOnCommit ? pending : 0);
  const working = busy || committing;
  const canCommit = !working && message.trim().length > 0 && willCommit > 0;

  const submit = async (): Promise<void> => {
    if (!canCommit) return;
    setCommitting(true);
    try {
      if (await onCommit(message)) setMessage('');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <section {...stylex.props(styles.gitPanel)} aria-label={t('git.title')}>
      <header {...stylex.props(styles.gitHeader)}>
        <strong>{t('git.title')}</strong>
        <button
          type="button"
          aria-label={t('git.refreshAria')}
          title={t('git.refresh')}
          disabled={loading}
          {...stylex.props(styles.gitIconButton)}
          onClick={onRefresh}
        >
          <IconRefresh size={16} />
        </button>
      </header>

      <div {...stylex.props(styles.gitBranchRow)}>
        <span {...stylex.props(styles.gitBranchIcon)}><IconSourceControl size={16} /></span>
        <span
          {...stylex.props(styles.gitBranchName)}
          title={status.upstream ? t('git.tracking', { upstream: status.upstream }) : t('git.noUpstream')}
        >
          {status.branch ?? t('git.detached')}
        </span>
        {status.ahead > 0 && <span {...stylex.props(styles.gitBranchDelta)}>↑{status.ahead}</span>}
        {status.behind > 0 && <span {...stylex.props(styles.gitBranchDelta)}>↓{status.behind}</span>}
      </div>

      {/* 身份常驻显示：用户随时能看到提交会用谁的名义，缺配置时下面再展开可复制的命令。 */}
      <div {...stylex.props(styles.gitIdentityRow)}>
        <span>{t('git.identity')}</span>
        <span {...stylex.props(styles.gitIdentityValue)} title={identityText(t, status.identity)}>
          {identityText(t, status.identity)}
        </span>
        <button type="button" {...stylex.props(styles.gitLinkButton)} onClick={onOpenTerminal}>{t('git.configureInTerminal')}</button>
      </div>

      {missingIdentity && (
        <div {...stylex.props(styles.gitIdentityCard)}>
          <strong {...stylex.props(styles.gitIdentityTitle)}>{t('git.identityMissing')}</strong>
          <p {...stylex.props(styles.gitIdentityText)}>{t('git.identityHint')}</p>
          {gitIdentityCommands(t).map((command) => (
            <div key={command} {...stylex.props(styles.gitCommandRow)}>
              <code {...stylex.props(styles.gitCommand, styles.gitCommandText)}>{command}</code>
              <button type="button" {...stylex.props(styles.gitCopyButton)} onClick={() => void copy(command)}>
                {copied === command ? t('common.copied') : t('common.copy')}
              </button>
            </div>
          ))}
          <button type="button" {...stylex.props(styles.gitLinkButton)} onClick={onOpenTerminal}>{t('git.openFolderInTerminal')}</button>
        </div>
      )}

      <div {...stylex.props(styles.gitCommitBox)}>
        <textarea
          rows={3}
          value={message}
          placeholder={t('git.commitMessagePlaceholder')}
          aria-label={t('git.commitMessageAria')}
          {...stylex.props(styles.gitCommitInput)}
          onChange={(event) => setMessage(event.currentTarget.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <button
          type="button"
          disabled={!canCommit}
          {...stylex.props(styles.gitCommitButton)}
          onClick={() => void submit()}
        >
          {working ? t('git.committing') : t('git.commit')}
        </button>
        <div {...stylex.props(styles.gitCommitRow)}>
          <label {...stylex.props(styles.gitToggle)}>
            <input
              type="checkbox"
              checked={stageAllOnCommit}
              disabled={working}
              onChange={(event) => onToggleStageAll(event.currentTarget.checked)}
            />
            {t('git.stageAll')}
          </label>
          <span {...stylex.props(styles.gitCommitHint)}>
            {willCommit > 0 ? tCount(t, 'git.commitCount', willCommit) : t('git.noChangesToCommit')}
          </span>
        </div>
      </div>

      {/* 两组常驻：即使为空也保留标题与 0 计数。清空状态由计数与按钮的禁用态表达，
          不再另加一行提示——那行会和两个 0 重复说同一件事。 */}
      <GitSection
        t={t}
        title={t('git.stagedChanges')}
        changes={staged}
        actionLabel={t('git.unstage')}
        actionIcon="minus"
        busy={working}
        onOpenDiff={onOpenDiff}
        onDiscard={onDiscard}
        onContextMenu={(event, path) => setMenu({ x: event.clientX, y: event.clientY, path })}
        onAction={(path) => onUnstage([path])}
        onActionAll={() => onUnstage(staged.map((change) => change.path))}
      />
      <GitSection
        t={t}
        title={t('git.changes')}
        changes={unstaged}
        actionLabel={t('git.stage')}
        actionIcon="plus"
        busy={working}
        onOpenDiff={onOpenDiff}
        onDiscard={onDiscard}
        onDiscardAll={onDiscardAll}
        onContextMenu={(event, path) => setMenu({ x: event.clientX, y: event.clientY, path })}
        onAction={(path) => onStage([path])}
        onActionAll={() => onStage(unstaged.map((change) => change.path))}
      />

      {status.truncated && <p {...stylex.props(styles.sidebarHint)}>{t('git.truncated')}</p>}

      {/* 提交图放在「更改」下面：文件分组回答「现在改了什么」，提交图回答「这些改动怎么来的」。 */}
      <GitGraphPanel root={root} busy={working} refreshKey={refreshKey} onOpenCommitFile={onOpenCommitFile} />

      {activePath && (
        <div {...stylex.props(styles.gitHistory)}>
          <div {...stylex.props(styles.gitSectionTitle)}>{t('git.fileHistory', { name: fileName(activePath) })}</div>
          {historyLoading && <p {...stylex.props(styles.sidebarHint)}>{t('git.readingHistory')}</p>}
          {!historyLoading && history.length === 0 && (
            <p {...stylex.props(styles.sidebarHint)}>{t('git.noHistory')}</p>
          )}
          {history.map((commit) => (
            <button
              key={commit.hash}
              type="button"
              title={`${commit.hash}\n${commit.subject}`}
              {...stylex.props(styles.gitHistoryRow)}
              onClick={() => onOpenCommit(commit.hash)}
            >
              <span {...stylex.props(styles.gitHistorySubject)}>{commit.subject || t('git.noCommitMessage')}</span>
              <span {...stylex.props(styles.gitHistoryMeta)}>
                {commit.author} · {formatRelativeTime(t, commit.time)} · {commit.shortHash}
              </span>
            </button>
          ))}
        </div>
      )}

      <footer {...stylex.props(styles.gitFooter)}>
        <label {...stylex.props(styles.gitToggle)}>
          <input
            type="checkbox"
            checked={blameInline}
            onChange={(event) => onToggleBlame(event.currentTarget.checked)}
          />
          {t('git.inlineBlame')}
        </label>
        <button type="button" {...stylex.props(styles.gitLinkButton)} onClick={onOpenTerminal}>{t('common.terminal')}</button>
      </footer>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            { id: 'copy-relative-path', label: t('common.copyRelativePath'), onSelect: () => void copy(menu.path) },
            { id: 'reveal-in-finder', label: t('common.revealInFinder'), onSelect: () => onReveal(menu.path) }
          ]}
          onClose={() => setMenu(undefined)}
        />
      )}
    </section>
  );
}

// 一组变更文件。分组级操作与逐文件操作共用一个动作词（「暂存」/「取消暂存」），
// 全量按钮只是在前面加「全部」，不再单独维护一套文案。
// 分组头部的操作全部用图标：侧栏很窄，文字按钮会把标题挤成两行；
// 计数嵌进暂存/取消暂存按钮里（与 Trae 一致），空组时退回成纯计数徽标。
function GitSection({ t, title, changes, actionLabel, actionIcon, busy, onOpenDiff, onAction, onActionAll, onDiscard, onDiscardAll, onContextMenu }: {
  /** 纯展示文案在组件内部继续派生，t 一层层传下去而不是各自 useT，便于单测直接渲染子组件。 */
  t: Translate;
  title: string;
  changes: GitChange[];
  actionLabel: string;
  // 用 SVG 而不是「+」「−」文本字形：文本的基线随字号漂移，跟行高对不齐，
  // 小尺寸下也比同画布的描边图标细弱。
  actionIcon: 'plus' | 'minus';
  busy: boolean;
  onOpenDiff: (path: string, staged: boolean) => void;
  onAction: (path: string) => void;
  onActionAll: () => void;
  onDiscard: (path: string) => void;
  /** 只有「更改」组需要：暂存的改动没有可回退的 HEAD 版本。 */
  onDiscardAll?: (paths: string[]) => void;
  onContextMenu: (event: MouseEvent<HTMLElement>, path: string) => void;
}): JSX.Element {
  // 折叠状态由分组自己持有：只影响自己的行，上层不需要知道，也不必跨会话保存。
  const [open, setOpen] = useState(true);
  const discardable = discardablePaths(changes);
  const actionTitle = t('git.groupAction', { action: actionLabel, count: changes.length });

  return (
    <div {...stylex.props(styles.gitSection)}>
      <div {...stylex.props(styles.gitSectionHeader)}>
        <button
          type="button"
          aria-expanded={open}
          {...stylex.props(styles.gitSectionToggle)}
          onClick={() => setOpen((value) => !value)}
        >
          <span aria-hidden="true" {...stylex.props(styles.gitChevron, !open && styles.gitChevronCollapsed)}>▾</span>
          <span {...stylex.props(styles.gitSectionLabel)}>{title}</span>
        </button>
        {changes.length > 0 && (
          <>
            {onDiscardAll && discardable.length > 0 && (
              <button
                type="button"
                disabled={busy}
                aria-label={tCount(t, 'git.groupDiscard', discardable.length)}
                title={t('git.groupDiscardAll')}
                {...stylex.props(styles.gitIconButton)}
                onClick={() => onDiscardAll(discardable)}
              >
                <IconDiscard />
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              aria-label={actionTitle}
              title={actionTitle}
              {...stylex.props(styles.gitSectionAction)}
              onClick={onActionAll}
            >
              {actionIcon === 'plus'
                ? <IconPlus size={14} inset={2.4} />
                : <IconMinus size={14} inset={2.4} />}
              <span {...stylex.props(styles.gitSectionBadge)}>{changes.length}</span>
            </button>
          </>
        )}
        {changes.length === 0 && <span {...stylex.props(styles.gitSectionCount)}>0</span>}
      </div>
      {open && changes.map((change) => (
        <GitFileRow
          key={`${change.staged ? 's' : 'w'}:${change.path}`}
          t={t}
          change={change}
          actionLabel={actionLabel}
          actionIcon={actionIcon}
          busy={busy}
          onOpenDiff={onOpenDiff}
          onAction={onAction}
          onDiscard={onDiscard}
          onContextMenu={onContextMenu}
        />
      ))}
    </div>
  );
}

// 单行 = 类型图标 + 文件名 + 目录 + 悬停动作 + 状态字母。
// 动作按钮常驻挂载、用 visibility 隐藏：卸载会让悬停时行宽变化，鼠标下的按钮跑掉，
// 首次点击就丢了（终端列表踩过同一个坑）。
function GitFileRow({ t, change, actionLabel, actionIcon, busy, onOpenDiff, onAction, onDiscard, onContextMenu }: {
  /** t 从分组传入：这一层只拼模板，文案来源保持单一。 */
  t: Translate;
  change: GitChange;
  actionLabel: string;
  actionIcon: 'plus' | 'minus';
  busy: boolean;
  onOpenDiff: (path: string, staged: boolean) => void;
  onAction: (path: string) => void;
  onDiscard: (path: string) => void;
  onContextMenu: (event: MouseEvent<HTMLElement>, path: string) => void;
}): JSX.Element {
  const [hovered, setHovered] = useState(false);
  const directory = dirName(change.path);
  // 未跟踪 / 新加入索引的文件在 HEAD 里没有版本，撤回无从谈起：按钮直接不渲染，
  // 而不是让用户点了再看 git 报错。
  const canDiscard = canDiscardChange(change);
  const hidden = !hovered && styles.gitFileActionHidden;

  return (
    <div
      {...stylex.props(styles.gitFileRow, hovered && styles.gitFileRowHover)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu(event, change.path);
      }}
    >
      <button
        type="button"
        title={`${statusLabel(t, change.kind)} · ${change.path}`}
        {...stylex.props(styles.gitFileButton)}
        onClick={() => onOpenDiff(change.path, change.staged)}
      >
        <span {...stylex.props(styles.gitFileIcon)}><FileTypeIcon query={{ path: change.path, kind: 'file' }} /></span>
        {/* 名字与目录包一层：这层被 flex 约束在剩余宽度内，名字才敢用 flexShrink:0
            去争「目录先让位」，否则超长名字会直接溢出到右侧状态字母上。 */}
        <span {...stylex.props(styles.gitFileText)}>
          <span {...stylex.props(styles.gitFileName)}>{fileName(change.path)}</span>
          {directory && (
            <span {...stylex.props(styles.gitFileDir, hovered && styles.gitFileDirHidden)}>{directory}</span>
          )}
        </span>
      </button>

      <span {...stylex.props(styles.gitFileActions, hidden)}>
        <button
          type="button"
          aria-label={t('git.openChangeAt', { path: change.path })}
          title={t('git.openChange')}
          aria-hidden={!hovered}
          tabIndex={hovered ? 0 : -1}
          disabled={!hovered}
          {...stylex.props(styles.gitFileAction)}
          onClick={() => onOpenDiff(change.path, change.staged)}
        >
          <IconGotoChange />
        </button>
        {canDiscard && (
          <button
            type="button"
            aria-label={t('git.discardChangeAt', { path: change.path })}
            title={t('git.discardChange')}
            aria-hidden={!hovered}
            tabIndex={hovered ? 0 : -1}
            disabled={!hovered || busy}
            {...stylex.props(styles.gitFileAction)}
            onClick={() => onDiscard(change.path)}
          >
            <IconDiscard />
          </button>
        )}
        <button
          type="button"
          aria-label={`${actionLabel} ${change.path}`}
          title={actionLabel}
          aria-hidden={!hovered}
          tabIndex={hovered ? 0 : -1}
          disabled={!hovered || busy}
          {...stylex.props(styles.gitFileAction)}
          onClick={() => onAction(change.path)}
        >
          {/* inset 2.4 把十字/横杠的墨迹撑到约 12.6，与左侧文件图标（约 14.2）
              以及定位/撤回图标（12.6–12.9）落在同一体量区间；默认的 3 只给终端面板用。 */}
          {actionIcon === 'plus'
            ? <IconPlus size={16} inset={2.4} />
            : <IconMinus size={16} inset={2.4} />}
        </button>
      </span>

      <span {...stylex.props(styles.gitFileLetter)} title={statusLabel(t, change.kind)}>
        {statusLetter(change.kind)}
      </span>
    </div>
  );
}
