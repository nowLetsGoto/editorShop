import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import * as stylex from '@stylexjs/stylex';
import '@xterm/xterm/css/xterm.css';
import type { ShellProfile } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { styles } from '../styles/workbench.stylex';
import { tokens } from '../styles/tokens.stylex';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { nextAfterClose } from './terminal-sessions';
import type { DebugSessionState } from './debug-model';
import { IconClose, IconMinus, IconPlus, IconSplit, IconTerminal, IconTrash } from './icons';

export interface TerminalRequest {
  cwd: string;
  nonce: number;
}

type PanelView = 'problems' | 'output' | 'debug' | 'debugConsole' | 'terminal';
interface TerminalSession { id: string; title: string; profile: ShellProfile; }

const MIN_HEIGHT = 60;
const DEFAULT_HEIGHT = 320;
const MAX_HEIGHT_RATIO = 0.7;
const STEP = 24;
const SIDEBAR_MIN = 140;
const SIDEBAR_MAX = 420;

const PANEL_VIEWS: Array<{ id: PanelView; label: string }> = [
  { id: 'problems', label: '问题' },
  { id: 'output', label: '输出' },
  { id: 'debug', label: '调试' },
  { id: 'debugConsole', label: '调试控制台' },
  { id: 'terminal', label: '终端' }
];

const PROFILES: Array<{ id: ShellProfile; label: string }> = [
  { id: 'bash', label: 'bash' },
  { id: 'zsh', label: 'zsh' }
];

// 这几个视图在本编辑器里还没有数据源，如实给出空态，不摆假内容。
// 「调试」页有自己的内容（调用栈/变量），不走这套空态文案。
const EMPTY_TEXT: Record<Exclude<PanelView, 'terminal' | 'debug'>, string> = {
  problems: '当前没有检测到问题。',
  output: '暂无输出。',
  debugConsole: '调试控制台尚未接入。'
};

function profileLabel(profile: ShellProfile): string {
  if (profile === 'bash') return 'bash';
  if (profile === 'zsh') return 'zsh';
  return 'zsh';
}

// xterm 画在 canvas 上，解析不了 CSS 变量；这里把 token 变量取成实际颜色，避免再写一份硬编码色值。
function cssColor(value: string): string {
  const match = /^var\((--[\w-]+)\)$/.exec(value.trim());
  if (!match) return value;
  const resolved = getComputedStyle(document.documentElement).getPropertyValue(match[1]).trim();
  return resolved || value;
}

function terminalTheme(): { background: string; foreground: string; cursor: string; selectionBackground: string } {
  return {
    background: cssColor(tokens.background),
    foreground: cssColor(tokens.text),
    cursor: cssColor(tokens.text),
    selectionBackground: cssColor(tokens.accent)
  };
}

function maxHeight(): number {
  return Math.round(window.innerHeight * MAX_HEIGHT_RATIO);
}

function clampSidebarWidth(value: number): number {
  return Math.max(SIDEBAR_MIN, Math.min(Math.round(value), SIDEBAR_MAX));
}

function clampHeight(value: number): number {
  return Math.max(MIN_HEIGHT, Math.min(Math.round(value), maxHeight()));
}

// 一个 PTY 会话绑定一个 xterm 实例：只负责「显示 + 转发输入」。
function TerminalView({ id, fontSize, visible, onExit }: {
  id: string;
  fontSize: number;
  visible: boolean;
  onExit: () => void;
}): JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<FitAddon | undefined>(undefined);
  const termRef = useRef<Terminal | undefined>(undefined);
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const term = new Terminal({
      fontSize,
      cursorBlink: true,
      scrollback: 5000,
      theme: terminalTheme()
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    fit.fit();
    fitRef.current = fit;
    termRef.current = term;

    const offData = editorAPI.onTerminalData(id, (chunk) => term.write(chunk));
    const offExit = editorAPI.onTerminalExit(id, () => onExitRef.current());
    const dataSub = term.onData((data) => { void editorAPI.writeTerminal({ id, data }); });
    const resizeSub = term.onResize(({ cols, rows }) => { void editorAPI.resizeTerminal({ id, cols, rows }); });
    const observer = new ResizeObserver(() => fitNow(fit));
    observer.observe(host);

    return () => {
      observer.disconnect();
      dataSub.dispose();
      resizeSub.dispose();
      offData();
      offExit();
      term.dispose();
      fitRef.current = undefined;
      termRef.current = undefined;
    };
  }, [id]);

  // 字号变化只改选项再重排，不重建终端（重建会丢滚动历史）。
  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.fontSize = fontSize;
    fitNow(fitRef.current);
  }, [fontSize]);

  // ResizeObserver 已负责容器从隐藏到可见及尺寸变化时的 fit；切换会话不再重复 fit。
  // 只把键盘焦点交给当前终端，避免同步重排阻塞列表点击的视觉反馈。
  useEffect(() => {
    if (visible) termRef.current?.focus();
  }, [visible]);

  // 隐藏而不是卸载：卸载会销毁 xterm 实例，切回来就只剩空白（历史全丢）。
  return <div ref={hostRef} {...stylex.props(styles.terminalView)} style={{ display: visible ? 'block' : 'none' }} />;
}

function fitNow(fit: FitAddon | undefined): void {
  // 容器被隐藏或尺寸为 0 时 fit 会抛错，属于正常情况。
  try {
    fit?.fit();
  } catch {
    // 忽略：下一次可见时还会再 fit。
  }
}

// 单行只管理自身悬停状态；动作按钮常驻占位，防止 hover 时布局位移抢走首次点击。
function TerminalSessionRow({ session, active, onSelect, onSplit, onClose }: {
  session: TerminalSession;
  active: boolean;
  onSelect: (id: string) => void;
  onSplit: (session: TerminalSession) => void;
  onClose: (id: string) => void;
}): JSX.Element {
  const [hovered, setHovered] = useState(false);
  const actionStyle = !hovered && styles.terminalSidebarActionHidden;

  return (
    <div
      role="group"
      aria-label={`${session.title} 终端`}
      {...stylex.props(styles.terminalSidebarItem, active && styles.terminalSidebarItemActive)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => onSelect(session.id)}
    >
      <span {...stylex.props(styles.terminalSidebarIcon)}><IconTerminal size={16} /></span>
      <button
        type="button"
        aria-current={active}
        {...stylex.props(styles.terminalSidebarLabel)}
      >
        {session.title}
      </button>
      <button
        type="button"
        aria-label={`拆分 ${session.title}`}
        title="拆分终端"
        aria-hidden={!hovered}
        tabIndex={hovered ? 0 : -1}
        disabled={!hovered}
        {...stylex.props(styles.terminalSidebarAction, actionStyle)}
        onClick={(event) => {
          event.stopPropagation();
          onSplit(session);
        }}
      >
                      <IconSplit />
                    </button>
      <button
        type="button"
        aria-label={`关闭 ${session.title}`}
        title="关闭终端"
        aria-hidden={!hovered}
        tabIndex={hovered ? 0 : -1}
        disabled={!hovered}
        {...stylex.props(styles.terminalSidebarAction, styles.terminalSidebarActionGap, actionStyle)}
        onClick={(event) => {
          event.stopPropagation();
          onClose(session.id);
        }}
      >
                      <IconTrash />
                    </button>
    </div>
  );
}

// 面板里的「调试」页：暂停时显示调用栈与变量，其余状态给一句如实的说明。
function DebugBody({ debug, onSelectFrame }: {
  debug: DebugSessionState | undefined;
  onSelectFrame?: (frameId: number) => void;
}): JSX.Element {
  if (!debug?.session) return <p {...stylex.props(styles.panelEmpty)}>当前没有调试会话。</p>;
  if (debug.status !== 'stopped') return <p {...stylex.props(styles.panelEmpty)}>调试会话运行中…</p>;

  return (
    <div {...stylex.props(styles.debugBody)}>
      <p {...stylex.props(styles.debugSectionTitle)}>调用栈</p>
      {debug.frames.length === 0 ? (
        <p {...stylex.props(styles.panelEmpty)}>没有可用的调用栈。</p>
      ) : (
        <div {...stylex.props(styles.debugFrames)}>
          {debug.frames.map((frame) => {
            const selected = frame.id === debug.selectedFrameId;
            return (
              <button
                key={frame.id}
                type="button"
                aria-current={selected}
                {...stylex.props(styles.debugFrame, selected && styles.debugFrameActive)}
                onClick={() => onSelectFrame?.(frame.id)}
              >
                <span {...stylex.props(styles.debugFrameName)}>{frame.name}</span>
                <span {...stylex.props(styles.debugFrameSource)}>{`${baseName(frame.sourcePath)}:${frame.line}`}</span>
              </button>
            );
          })}
        </div>
      )}

      <p {...stylex.props(styles.debugSectionTitle)}>变量</p>
      {debug.scopes.length === 0 ? (
        <p {...stylex.props(styles.panelEmpty)}>没有可用的变量。</p>
      ) : (
        debug.scopes.map((scope) => (
          <div key={`${scope.name}:${scope.variablesReference}`} {...stylex.props(styles.debugScope)}>
            <p {...stylex.props(styles.debugScopeName)}>{scope.name}</p>
            {scope.variables.length === 0 ? (
              <p {...stylex.props(styles.panelEmpty)}>（无）</p>
            ) : (
              scope.variables.map((variable) => (
                <div key={`${variable.name}:${variable.variablesReference}`} {...stylex.props(styles.debugVariable)}>
                  <span {...stylex.props(styles.debugVariableName)}>{variable.name}</span>
                  <span {...stylex.props(styles.debugVariableValue)}>{variable.value.length > 0 ? variable.value : '—'}</span>
                </div>
              ))
            )}
          </div>
        ))
      )}
    </div>
  );
}

function baseName(path: string): string {
  const index = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return index < 0 ? path : path.slice(index + 1);
}

// 底部面板：视图切换（问题/输出/调试/调试控制台/终端）+ 终端会话列表 + 可拖拽上边框。
export function TerminalPanel({ root, request, adopt, debugLines = [], debug, fontSize, onClose, onNotice, onDebugFrame }: {
  root: { uri: string; grantId: string } | undefined;
  request?: TerminalRequest;
  /** 扩展创建的终端：id 已由主进程建好，这里只登记标签并聚焦。 */
  adopt?: { id: string; name: string; action: 'create' | 'show'; nonce: number };
  /** 调试控制台的输出行（来自调试适配器的 output 事件）。 */
  debugLines?: string[];
  /** 调试会话状态：有会话或暂停时「调试」页才有内容。 */
  debug?: DebugSessionState;
  fontSize: number;
  onClose: () => void;
  onNotice: (message: string) => void;
  /** 点选某一帧：上层据此切换作用域与源码位置。 */
  onDebugFrame?: (frameId: number) => void;
}): JSX.Element | null {
  const [view, setView] = useState<PanelView>('terminal');
  // 面板可以主动收起（关掉时不销毁终端进程，只是不显示）。
  const [closed, setClosed] = useState(false);
  const [sessions, setSessions] = useState<TerminalSession[]>([]);
  const [activeId, setActiveId] = useState<string>();
  // panes 是当前可见的终端：1 个是普通视图，2 个是拆分视图。
  const [panes, setPanes] = useState<string[]>([]);
  const [height, setHeight] = useState(DEFAULT_HEIGHT);
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const [selectedProfile, setSelectedProfile] = useState<ShellProfile>('zsh');
  const [sidebarWidth, setSidebarWidth] = useState(200);
  // 列表宽度拖拽：手柄在列表左侧，往右拖 = 列表变窄。
  const sidebarDrag = useRef<{ x: number; width: number; current: number } | null>(null);
  const requestNonce = useRef(0);
  // 扩展终端只登记一次；关闭标签时移出，允许扩展重新创建。
  const adoptedIds = useRef(new Set<string>());
  // 拖拽期间用 ref 记最新值，避免 pointerup 读到尚未提交的 state。
  const drag = useRef<{ y: number; height: number; current: number } | null>(null);

  const dispose = (id: string): void => { void editorAPI.disposeTerminal(id); };

  // 异步建终端期间若用户又切换/关闭/切页，较早的创建结果不能反过来抢走当前选择。
  const selectionIntent = useRef(0);
  const activeIdRef = useRef<string | undefined>(undefined);

  // splitFrom 指定「在哪个终端旁边拆分」；不传就是新建一个独立终端。
  const create = async (profile: ShellProfile, cwd: string, splitFrom?: string): Promise<void> => {
    if (!root) return;
    const intent = ++selectionIntent.current;
    try {
      // 初始尺寸给一个合理默认值，xterm 挂载后会用 fit 的真实尺寸覆盖。
      const { id } = await editorAPI.createTerminal({
        grantId: root.grantId,
        cwd,
        cols: 80,
        rows: 24,
        profile
      });
      setSessions((current) => {
        const sameProfile = current.filter((session) => session.profile === profile).length;
        const title = sameProfile === 0 ? profileLabel(profile) : `${profileLabel(profile)} ${sameProfile + 1}`;
        return [...current, { id, title, profile }];
      });

      // 仍是最后一次用户意图时才激活；期间若用户点了别的终端/面板页签，尊重新操作。
      if (intent !== selectionIntent.current) return;
      activeIdRef.current = id;
      setActiveId(id);
      setPanes(splitFrom ? [splitFrom, id] : [id]);
      setView('terminal');
      setClosed(false);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : '无法创建终端');
    }
  };

  const select = (id: string): void => {
    selectionIntent.current += 1;
    activeIdRef.current = id;
    setActiveId(id);
    setPanes([id]);
  };

  const closeSession = (id: string): void => {
    selectionIntent.current += 1;
    dispose(id);

    adoptedIds.current.delete(id);
    const next = nextAfterClose(sessions.map((session) => session.id), panes, activeIdRef.current, id);
    setSessions(sessions.filter((session) => session.id !== id));
    setPanes(next.panes);
    activeIdRef.current = next.activeId;
    setActiveId(next.activeId);
  };

  const closePanel = (): void => {
    selectionIntent.current += 1;
    for (const session of sessions) dispose(session.id);
    setSessions([]);
    setPanes([]);
    activeIdRef.current = undefined;
    setActiveId(undefined);
    setClosed(true);
    onClose();
  };

  // 没有终端时调试输出是唯一内容，默认落在「调试控制台」，而不是一片空终端。
  // 暂停中不切走：「调试」页（调用栈/变量）此刻比输出更重要。
  useEffect(() => {
    if (sessions.length > 0 || debugLines.length === 0) return;
    if (debug?.status === 'stopped') return;
    setView('debugConsole');
  }, [sessions.length, debugLines.length, debug?.status]);

  // 状态变为「已暂停」时把面板重新打开：这是用户此刻唯一关心的地方。
  useEffect(() => {
    if (debug?.status === 'stopped') setClosed(false);
  }, [debug?.status]);

  // 页签只在没有终端时切过去，已有终端时不抢用户当前的选择。
  useEffect(() => {
    if (debug?.status !== 'stopped' || sessions.length > 0) return;
    setView('debug');
  }, [debug?.status, sessions.length]);

  // 新会话（含会话结束后的下一次）也要把面板重新打开，否则「启动调试」看起来毫无反应。
  useEffect(() => {
    if (debug?.session) setClosed(false);
  }, [debug?.session?.id]);

  // 调试工具栏的「面板」按钮：把面板重新打开并落到「调试」页（暂停中误关后靠它回来）。
  useEffect(() => {
    const onShow = (): void => {
      setClosed(false);
      setView('debug');
    };
    window.addEventListener('debug.showPanel', onShow);
    return () => window.removeEventListener('debug.showPanel', onShow);
  }, []);

  const changeView = (nextView: PanelView): void => {
    selectionIntent.current += 1;
    setView(nextView);
  };

  // 扩展终端：create 时补一个标签，show 时只切过去；同一 id 不重复登记。
  useEffect(() => {
    if (!adopt) return;
    if (!adoptedIds.current.has(adopt.id)) {
      adoptedIds.current.add(adopt.id);
      setSessions((current) => [...current, { id: adopt.id, title: adopt.name || '扩展终端', profile: 'default' }]);
    }
    selectionIntent.current += 1;
    activeIdRef.current = adopt.id;
    setActiveId(adopt.id);
    setPanes([adopt.id]);
    setView('terminal');
    setClosed(false);
  }, [adopt?.nonce]);

  // 外部请求（右键「在集成终端中打开」）通过 nonce 触发一次新建.
  useEffect(() => {
    if (!request || request.nonce === requestNonce.current) return;
    requestNonce.current = request.nonce;
    void create('default', request.cwd);
    // create 依赖 sessions/root，不能进依赖数组，否则会重复建终端。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.nonce]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    drag.current = { y: event.clientY, height, current: height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const origin = drag.current;
    if (!origin) return;
    // 向上拖是变高：鼠标 Y 减小 → 高度增加。
    const next = clampHeight(origin.height - (event.clientY - origin.y));
    origin.current = next;
    setHeight(next);
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>): void => {
    const origin = drag.current;
    if (!origin) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    // 拖到最矮即视为收起：不留一条缝。
    if (origin.current <= MIN_HEIGHT) closePanel();
  };

  const onSidebarPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    sidebarDrag.current = { x: event.clientX, width: sidebarWidth, current: sidebarWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onSidebarPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const origin = sidebarDrag.current;
    if (!origin) return;
    const next = clampSidebarWidth(origin.width - (event.clientX - origin.x));
    origin.current = next;
    setSidebarWidth(next);
  };

  const onSidebarPointerEnd = (event: PointerEvent<HTMLDivElement>): void => {
    if (!sidebarDrag.current) return;
    sidebarDrag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowUp') setHeight((current) => clampHeight(current + STEP));
    else if (event.key === 'ArrowDown') setHeight((current) => clampHeight(current - STEP));
    else return;
    event.preventDefault();
  };

  // 面板原本只跟着终端走；调试输出/调试会话没有终端也要能看见，否则第一次调试像是没反应。
  if (closed) return null;
  if (sessions.length === 0 && debugLines.length === 0 && !debug?.session) return null;

  const cwd = root?.uri ?? '';
  const activeProfile = sessions.find((session) => session.id === activeId)?.profile ?? 'default';
  // 下拉只放「新建」相关配置：新建/拆分动作 + 终端类型（选中的打勾）。
  // 已打开的终端列表在面板右侧，不塞进下拉。
  const menuItems: ContextMenuItem[] = [
    { id: 'new', label: '新建终端', onSelect: () => void create(selectedProfile, cwd) },
    { id: 'split', label: '拆分终端', onSelect: () => void create(activeProfile, cwd, activeId) },
    { id: 'sep-profiles', separator: true },
    ...PROFILES.map((profile) => ({
      id: profile.id,
      label: profile.id === selectedProfile ? `✓ ${profile.label}` : profile.label,
      onSelect: () => setSelectedProfile(profile.id)
    }))
  ];

  return (
    <section {...stylex.props(styles.terminalPanel)} style={{ height }} aria-label="面板">
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="调整面板高度"
        aria-valuenow={height}
        aria-valuemin={MIN_HEIGHT}
        aria-valuemax={maxHeight()}
        tabIndex={0}
        {...stylex.props(styles.terminalResizeHandle)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onKeyDown}
      />

      <div {...stylex.props(styles.panelHeader)}>
        <div role="tablist" aria-label="面板视图" {...stylex.props(styles.panelTabs)}>
          {PANEL_VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={view === item.id}
              {...stylex.props(styles.panelTab, view === item.id && styles.panelTabActive)}
              onClick={() => changeView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 新建 / 更多只属于终端页；关闭面板对每个页签都成立，所以放在条件外面。 */}
        <div {...stylex.props(styles.panelActions)}>
          {view === 'terminal' && (
            <>
              <button
                type="button"
                aria-label="新建终端"
                title="新建终端"
                {...stylex.props(styles.panelAction)}
                onClick={() => void create(selectedProfile, cwd)}
              >
                <IconPlus size={14} />
              </button>
              <button
                type="button"
                aria-label="更多终端操作"
                title="更多终端操作"
                aria-haspopup="menu"
                {...stylex.props(styles.panelAction)}
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setMenu({ x: rect.left, y: rect.bottom });
                }}
              >
                <IconMinus size={14} />
              </button>
            </>
          )}
          <button
            type="button"
            aria-label="关闭面板"
            title="关闭面板"
            {...stylex.props(styles.panelAction)}
            onClick={closePanel}
          >
            <IconClose />
          </button>
        </div>
      </div>

      {/* 终端常驻挂载、只按需隐藏：一旦卸载，xterm 实例与已输出的历史都会丢，
          切回来就只剩一片空白（PTY 还活着，但输出早已错过了）。 */}
      <div
        {...stylex.props(styles.terminalBody)}
        style={{ display: view === 'terminal' ? 'flex' : 'none' }}
      >
        <div {...stylex.props(styles.terminalPanes)}>
          {/* 所有会话都常驻挂载，只把非当前项隐藏：卸载会销毁 xterm 实例，历史就没了。 */}
          {sessions.map((session) => {
            const shown = view === 'terminal' && panes.includes(session.id);
            return (
              <TerminalView
                key={session.id}
                id={session.id}
                fontSize={fontSize}
                visible={shown}
                onExit={() => closeSession(session.id)}
              />
            );
          })}
        </div>

        {/* 已打开的终端列表贴在面板右侧。显隐只由「有没有终端」与「当前是不是终端视图」决定：
            只要建过终端就一直显示，直到终端全部关掉、或切到问题/输出/调试控制台（整体随 terminalBody 隐藏）。 */}
        {sessions.length > 0 && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="调整终端列表宽度"
              aria-valuenow={sidebarWidth}
              aria-valuemin={SIDEBAR_MIN}
              aria-valuemax={SIDEBAR_MAX}
              tabIndex={0}
              {...stylex.props(styles.terminalSidebarHandle)}
              onPointerDown={onSidebarPointerDown}
              onPointerMove={onSidebarPointerMove}
              onPointerUp={onSidebarPointerEnd}
              onPointerCancel={onSidebarPointerEnd}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                // 左方向键把分隔线往左推 = 列表变宽。
                setSidebarWidth((current) => clampSidebarWidth(current + (event.key === 'ArrowLeft' ? 16 : -16)));
              }}
            />
            <div
              {...stylex.props(styles.terminalSidebar)}
              style={{ width: sidebarWidth }}
              aria-label="终端列表"
            >
            {sessions.map((session) => (
              <TerminalSessionRow
                key={session.id}
                session={session}
                active={session.id === activeId}
                onSelect={select}
                onSplit={(target) => void create(target.profile, cwd, target.id)}
                onClose={closeSession}
              />
            ))}
            </div>
          </>
        )}
      </div>

      {view === 'debug' && <DebugBody debug={debug} onSelectFrame={onDebugFrame} />}
      {view === 'debugConsole' && debugLines.length > 0 && (
        <pre {...stylex.props(styles.panelOutput)}>{debugLines.join('')}</pre>
      )}
      {view !== 'terminal' && view !== 'debug' && !(view === 'debugConsole' && debugLines.length > 0) && (
        <p {...stylex.props(styles.panelEmpty)}>{EMPTY_TEXT[view]}</p>
      )}

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(undefined)} />
      )}
    </section>
  );
}
