import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react';
import * as stylex from '@stylexjs/stylex';
import type { GitCommitFile, GitGraphNode } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { useT } from '../i18n/I18nProvider';
import type { Translate } from '../i18n/translate';
import { styles } from '../styles/workbench.stylex';
import { commitTooltip, type CommitTooltip } from './git-graph-model';
import { graphColumnX, graphLinePath, GRAPH_COLUMN_WIDTH, layoutGraph } from './git-graph-layout';
import { fileName, statusLabel } from './git-panel-model';
import { FileTypeIcon } from './FileTypeIcon';

const ROW_HEIGHT = 24;
const GRAPH_PADDING = 6;
const MIN_GRAPH_HEIGHT = 120;
const MAX_GRAPH_HEIGHT = 480;
const DRAG_THRESHOLD = 3;
const TOOLTIP_WIDTH = 300;

export interface GitGraphRoot {
  uri: string;
  grantId: string;
}

/**
 * 提交图：左侧是分叉连线，右侧是提交信息。
 * 点一行展开该提交改过的文件，再点文件就在主区打开「变更前 / 变更后」双栏。
 */
export function GitGraphPanel({ root, busy, refreshKey, onOpenCommitFile }: {
  root?: GitGraphRoot;
  busy: boolean;
  /** 提交/暂存等操作后自增，用来重新拉取提交图。 */
  refreshKey: number;
  onOpenCommitFile: (hash: string, path: string) => void;
}): JSX.Element | null {
  const t = useT();
  const [nodes, setNodes] = useState<GitGraphNode[]>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const [files, setFiles] = useState<GitCommitFile[]>();
  const [filesError, setFilesError] = useState<string>();
  const [height, setHeight] = useState(240);
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState<string>();
  const [tip, setTip] = useState<{ node: GitGraphNode; top: number; left: number }>();
  const copyTimer = useRef<number | undefined>(undefined);
  const tipTimer = useRef<number | undefined>(undefined);
  const filesRequest = useRef(0);
  const resize = useResize(height, setHeight);

  useEffect(() => () => {
    if (copyTimer.current !== undefined) window.clearTimeout(copyTimer.current);
    if (tipTimer.current !== undefined) window.clearTimeout(tipTimer.current);
  }, []);

  useEffect(() => {
    if (!root) {
      setNodes(undefined);
      return;
    }
    const request = { rootUri: root.uri, grantId: root.grantId, limit: 100 };
    let current = true;
    setLoading(true);
    void editorAPI.gitGraph(request)
      .then((result) => {
        if (!current) return;
        setNodes(result.nodes);
        setError(undefined);
      })
      .catch((reason: unknown) => {
        if (!current) return;
        setNodes(undefined);
        // Error.message 是主进程动态数据；只有本地兜底文案需要翻译。
        setError(reason instanceof Error ? reason.message : t('gitGraph.logFailed'));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [root?.uri, root?.grantId, refreshKey, t]);

  const layout = useMemo(() => layoutGraph(nodes ?? []), [nodes]);
  const graphWidth = layout.columns * GRAPH_COLUMN_WIDTH + GRAPH_PADDING * 2;

  const copy = useCallback(async (node: GitGraphNode) => {
    try {
      await editorAPI.writeClipboardText({ text: node.hash });
      setCopied(node.hash);
      if (copyTimer.current !== undefined) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(undefined), 1500);
    } catch {
      // 复制失败不打断：完整 id 在悬停详情里也能手动选中。
    }
  }, []);

  const toggle = useCallback((node: GitGraphNode) => {
    const next = expanded === node.hash ? undefined : node.hash;
    setExpanded(next);
    setFiles(undefined);
    setFilesError(undefined);
    if (!next || !root) return;
    const request = filesRequest.current + 1;
    filesRequest.current = request;
    void editorAPI.gitCommitFiles({ rootUri: root.uri, grantId: root.grantId, hash: node.hash })
      .then((result) => {
        // 展开状态可能已经变了：只认最后一次请求。
        if (request !== filesRequest.current) return;
        setFiles(result.files);
      })
      .catch((reason: unknown) => {
        if (request !== filesRequest.current) return;
        setFilesError(reason instanceof Error ? reason.message : t('gitGraph.commitFilesFailed'));
      });
  }, [expanded, root, t]);

  // 悬停详情：延迟出现、离开延迟消失，鼠标能移进面板里选中复制。
  const showTip = (node: GitGraphNode, anchor: HTMLElement): void => {
    if (tipTimer.current !== undefined) window.clearTimeout(tipTimer.current);
    tipTimer.current = window.setTimeout(() => {
      const box = anchor.getBoundingClientRect();
      setTip({
        node,
        top: Math.min(box.bottom + 4, window.innerHeight - 200),
        left: Math.min(box.left, window.innerWidth - TOOLTIP_WIDTH - 8)
      });
    }, 220);
  };

  const keepTip = (): void => {
    if (tipTimer.current !== undefined) window.clearTimeout(tipTimer.current);
  };

  const hideTip = (): void => {
    if (tipTimer.current !== undefined) window.clearTimeout(tipTimer.current);
    tipTimer.current = window.setTimeout(() => setTip(undefined), 160);
  };

  if (!root) return null;

  return (
    <div {...stylex.props(styles.gitGraph)}>
      {/* 标题行本身也是拖拽把手：想拉开就看这里，不用去找底部那条细线。 */}
      <div
        {...stylex.props(styles.gitGraphHeader, resize.dragging && styles.gitGraphHeaderDragging)}
        onPointerDown={resize.onPointerDown}
        onPointerMove={resize.onPointerMove}
        onPointerUp={resize.onPointerUp}
        onPointerCancel={resize.onPointerUp}
      >
        <button
          type="button"
          aria-expanded={open}
          {...stylex.props(styles.gitSectionToggle)}
          onClick={() => {
            // 拖过高度就别再顺手折叠：那是两个意图。
            if (resize.consumeDrag()) return;
            setOpen((value) => !value);
          }}
        >
          <span aria-hidden="true" {...stylex.props(styles.gitChevron, !open && styles.gitChevronCollapsed)}>▾</span>
          <span {...stylex.props(styles.gitSectionLabel)}>{t('gitGraph.title')}</span>
        </button>
        <span {...stylex.props(styles.gitSectionCount)}>{nodes?.length ?? 0}</span>
      </div>

      {open && (
        <>
          {loading && <p {...stylex.props(styles.sidebarHint)}>{t('gitGraph.loading')}</p>}
          {error && <p {...stylex.props(styles.sidebarHint)}>{error}</p>}
          {!loading && !error && nodes?.length === 0 && (
            <p {...stylex.props(styles.sidebarHint)}>{t('gitGraph.empty')}</p>
          )}
          <div
            {...stylex.props(styles.gitGraphScroll)}
            style={{ height: `${height}px` }}
            role="tree"
            aria-label={t('gitGraph.title')}
          >
            {layout.rows.map((row) => (
              <GraphRow
                key={row.node.hash}
                t={t}
                row={row}
                graphWidth={graphWidth}
                busy={busy}
                expanded={expanded === row.node.hash}
                copied={copied === row.node.hash}
                files={expanded === row.node.hash ? files : undefined}
                filesError={expanded === row.node.hash ? filesError : undefined}
                onToggle={() => toggle(row.node)}
                onCopy={() => void copy(row.node)}
                onHover={showTip}
                onLeave={hideTip}
                onOpenFile={onOpenCommitFile}
              />
            ))}
          </div>
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label={t('gitGraph.resize')}
            aria-valuenow={height}
            aria-valuemin={MIN_GRAPH_HEIGHT}
            aria-valuemax={MAX_GRAPH_HEIGHT}
            tabIndex={0}
            {...stylex.props(styles.gitGraphResize, resize.dragging && styles.gitGraphResizeActive)}
            onPointerDown={resize.onPointerDown}
            onPointerMove={resize.onPointerMove}
            onPointerUp={resize.onPointerUp}
            onPointerCancel={resize.onPointerUp}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
              event.preventDefault();
              const step = event.key === 'ArrowUp' ? 24 : -24;
              setHeight((value) => clamp(value + step));
            }}
          />
        </>
      )}

      {tip && (
        <div
          role="tooltip"
          {...stylex.props(styles.gitGraphTip)}
          style={{ top: `${tip.top}px`, left: `${tip.left}px`, width: `${TOOLTIP_WIDTH}px` }}
          onMouseEnter={keepTip}
          onMouseLeave={hideTip}
        >
          <CommitTooltipView t={t} data={commitTooltip(t, tip.node)} />
        </div>
      )}
    </div>
  );
}

function clamp(value: number): number {
  return Math.min(Math.max(value, MIN_GRAPH_HEIGHT), MAX_GRAPH_HEIGHT);
}

// 标题行与底部细线共用一套拖拽逻辑：按下记起点、移动超过阈值才算拖拽、
// 松手后把「刚拖过」留给 click 处理器，避免拖完顺手把分组折叠掉。
function useResize(height: number, setHeight: (value: number) => void) {
  const gesture = useRef<{ startY: number; startHeight: number; moved: boolean } | undefined>(undefined);
  const dragged = useRef(false);
  const [dragging, setDragging] = useState(false);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>): void => {
    if (event.button !== 0) return;
    gesture.current = { startY: event.clientY, startHeight: height, moved: false };
    dragged.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = gesture.current;
    if (!current) return;
    const delta = event.clientY - current.startY;
    if (!current.moved) {
      if (Math.abs(delta) < DRAG_THRESHOLD) return;
      current.moved = true;
      setDragging(true);
    }
    setHeight(clamp(current.startHeight + delta));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>): void => {
    const moved = gesture.current?.moved ?? false;
    gesture.current = undefined;
    dragged.current = moved;
    setDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  const consumeDrag = (): boolean => {
    const moved = dragged.current;
    dragged.current = false;
    return moved;
  };

  return { dragging, onPointerDown, onPointerMove, onPointerUp, consumeDrag };
}

// 一行提交 = 左侧连线图 + 右侧信息。展开的文件列表挂在行内，
// 不另开面板：看一眼这个提交动了什么，就在原地看。
function GraphRow({ t, row, graphWidth, busy, expanded, copied, files, filesError, onToggle, onCopy, onHover, onLeave, onOpenFile }: {
  /** 文案翻译器逐层传入：子组件保持纯展示，不各自绑定 Context。 */
  t: Translate;
  row: { node: GitGraphNode; column: number; lines: { from: number; to: number; fromTop?: boolean }[] };
  graphWidth: number;
  busy: boolean;
  expanded: boolean;
  copied: boolean;
  files?: GitCommitFile[];
  filesError?: string;
  onToggle: () => void;
  onCopy: () => void;
  onHover: (node: GitGraphNode, anchor: HTMLElement) => void;
  onLeave: () => void;
  onOpenFile: (hash: string, path: string) => void;
}): JSX.Element {
  const { node } = row;

  return (
    <div role="treeitem" aria-level={1} aria-expanded={expanded} {...stylex.props(styles.gitGraphRow)}>
      <div
        {...stylex.props(styles.gitGraphRowMain)}
        onMouseEnter={(event) => onHover(node, event.currentTarget)}
        onMouseLeave={onLeave}
      >
        <svg width={graphWidth} height={ROW_HEIGHT} aria-hidden="true" {...stylex.props(styles.gitGraphSvg)}>
          {/* 整张图整体右移一个内边距：列坐标由 graphColumnX 统一换算，圆点与连线不会错开。 */}
          <g transform={`translate(${GRAPH_PADDING} 0)`}>
            {row.lines.map((line, index) => (
              <path
                key={index}
                d={graphLinePath(line, ROW_HEIGHT)}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            ))}
            <circle cx={graphColumnX(row.column)} cy={ROW_HEIGHT / 2} r="3.5" fill="currentColor" />
          </g>
        </svg>
        {/* 不加 title 属性：浏览器原生提示会和下面的详情浮层同时出现，变成两个提示。 */}
        <button
          type="button"
          aria-expanded={expanded}
          {...stylex.props(styles.gitGraphButton)}
          onClick={onToggle}
        >
          <span {...stylex.props(styles.gitGraphSubject)}>{node.subject || t('git.noCommitMessage')}</span>
          <span {...stylex.props(styles.gitGraphMeta)}>{node.shortHash}</span>
        </button>
        {node.refs.length > 0 && (
          <span {...stylex.props(styles.gitGraphRefs)}>{node.refs[0].replace('HEAD -> ', '')}</span>
        )}
        <button
          type="button"
          aria-label={t('gitGraph.copyCommitId', { hash: node.hash })}
          disabled={busy}
          {...stylex.props(styles.gitGraphCopy)}
          onClick={onCopy}
        >
          {copied ? t('common.copied') : t('gitGraph.copyId')}
        </button>
      </div>

      {expanded && (
        // 缩进到提交标题的左缘：展开内容不压在连线上，和标题文字严格对齐。
        <div style={{ marginInlineStart: `${graphWidth + 2}px` }}>
          <div {...stylex.props(styles.gitGraphFiles)}>
            {filesError && <p {...stylex.props(styles.gitGraphHint)}>{filesError}</p>}
            {!filesError && !files && <p {...stylex.props(styles.gitGraphHint)}>{t('gitGraph.readingFiles')}</p>}
            {files?.length === 0 && <p {...stylex.props(styles.gitGraphHint)}>{t('gitGraph.noFileChanges')}</p>}
            {files?.map((file) => (
              <button
                key={file.path}
                type="button"
                {...stylex.props(styles.gitGraphFile)}
                onClick={() => onOpenFile(node.hash, file.path)}
              >
                <span {...stylex.props(styles.gitFileIcon)}><FileTypeIcon query={{ path: file.path, kind: 'file' }} /></span>
                <span {...stylex.props(styles.gitFileText)}>
                  <span {...stylex.props(styles.gitFileName)}>{fileName(file.path)}</span>
                </span>
                <span {...stylex.props(styles.gitGraphFileKind)}>{statusLabel(t, file.kind)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// 详情面板：字段一行一条，提交 id 单独一行，方便整段选中复制。
function CommitTooltipView({ t, data }: { t: Translate; data: CommitTooltip }): JSX.Element {
  return (
    <div {...stylex.props(styles.gitGraphTipBody)}>
      {data.merge && (
        <div {...stylex.props(styles.gitGraphTipMerge)}>
          {t('gitGraph.merge', { from: data.merge.from })}
          {data.merge.to ? t('gitGraph.mergeArrow', { to: data.merge.to }) : ''}
        </div>
      )}
      <div {...stylex.props(styles.gitGraphTipMessage)}>{data.message}</div>
      <dl {...stylex.props(styles.gitGraphTipList)}>
        <dt>{t('gitGraph.author')}</dt><dd>{data.author}</dd>
        <dt>{t('gitGraph.date')}</dt><dd>{data.date}{data.relative ? t('gitGraph.relative', { relative: data.relative }) : ''}</dd>
        {data.refs.length > 0 && <><dt>{t('gitGraph.branch')}</dt><dd>{data.refs.join(' · ')}</dd></>}
        {data.parents.length > 1 && <><dt>{t('gitGraph.parents')}</dt><dd>{data.parents.join(' · ')}</dd></>}
      </dl>
      <div {...stylex.props(styles.gitGraphTipHash)}>{data.hash}</div>
    </div>
  );
}
