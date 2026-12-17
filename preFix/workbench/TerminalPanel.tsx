import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import * as stylex from '@stylexjs/stylex';
import '@xterm/xterm/css/xterm.css';
import type { ShellProfile } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';
import type { Translate } from '../i18n/translate';
import { tokens } from '../styles/tokens.stylex';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { nextAfterClose } from './terminal-sessions';
import { IconClose, IconMinus, IconPlus, IconSplit, IconTerminal, IconTrash } from './icons';

export interface TerminalRequest {
  cwd: string;
  nonce: number;
}

interface TerminalSession { id: string; title: string; profile: ShellProfile; }

const MIN_HEIGHT = 60;
const DEFAULT_HEIGHT = 320;
const MAX_HEIGHT_RATIO = 0.7;
const STEP = 24;
const SIDEBAR_MIN = 140;
const SIDEBAR_MAX = 420;

const PROFILES: Array<{ id: ShellProfile; label: string }> = [
  { id: 'bash', label: 'bash' },
  { id: 'zsh', label: 'zsh' }
];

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
      // 每个终端会话都常驻保留滚动缓冲；上限收紧到 2000 行，避免大输出命令长期推高渲染进程内存。
      scrollback: 2000,
      theme: terminalTheme()
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    fitRef.current = fit;
    termRef.current = term;

    const offData = editorAPI.onTerminalData(id, (chunk) => term.write(chunk));
    const offExit = editorAPI.onTerminalExit(id, () => onExitRef.current());
    const dataSub = term.onData((data) => { void editorAPI.writeTerminal({ id, data }); });
    const resizeSub = term.onResize(({ cols, rows }) => { void editorAPI.resizeTerminal({ id, cols, rows }); });
    const observer = new ResizeObserver(() => fitNow(fit));
    observer.observe(host);
    // 必须在 onResize 监听之后再做首次 fit：fit 会按容器实际尺寸改写 cols/rows，
    // 若监听还没注册，这次尺寸变化不会回传 PTY，shell 会继续按初始 80×24 计算换行与重绘。
    fit.fit();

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
function TerminalSessionRow({ session, active, onSelect, onSplit, onClose, t }: {
  session: TerminalSession;
  active: boolean;
  onSelect: (id: string) => void;
  onSplit: (session: TerminalSession) => void;
  onClose: (id: string) => void;
  t: Translate;
}): JSX.Element {
  const [hovered, setHovered] = useState(false);
  const actionStyle = !hovered && styles.terminalSidebarActionHidden;

  return (
    <div
      role="group"
      aria-label={t('terminal.sessionAria', { title: session.title })}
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
        aria-label={t('terminal.splitAria', { title: session.title })}
        title={t('terminal.split')}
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
        aria-label={t('terminal.closeAria', { title: session.title })}
        title={t('terminal.close')}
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

// 底部面板：终端会话列表 + 可拖拽上边框。
export function TerminalPanel({ root, request, fontSize, onClose, onNotice }: {
  root: { uri: string; grantId: string } | undefined;
  request?: TerminalRequest;
  fontSize: number;
  onClose: () => void;
  onNotice: (message: string) => void;
}): JSX.Element | null {
  const t = useT();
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

      // 仍是最后一次用户意图时才激活；期间若用户点了别的终端，尊重新操作。
      if (intent !== selectionIntent.current) return;
      activeIdRef.current = id;
      setActiveId(id);
      setPanes(splitFrom ? [splitFrom, id] : [id]);
      setClosed(false);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : t('terminal.createFailed'));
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

  if (closed) return null;
  if (sessions.length === 0) return null;

  const cwd = root?.uri ?? '';
  const activeProfile = sessions.find((session) => session.id === activeId)?.profile ?? 'default';
  // 下拉只放「新建」相关配置：新建/拆分动作 + 终端类型（选中的打勾）。
  // 已打开的终端列表在面板右侧，不塞进下拉。
  const menuItems: ContextMenuItem[] = [
    { id: 'new', label: t('terminal.new'), onSelect: () => void create(selectedProfile, cwd) },
    { id: 'split', label: t('terminal.split'), onSelect: () => void create(activeProfile, cwd, activeId) },
    { id: 'sep-profiles', separator: true },
    ...PROFILES.map((profile) => ({
      id: profile.id,
      label: profile.id === selectedProfile ? `✓ ${profile.label}` : profile.label,
      onSelect: () => setSelectedProfile(profile.id)
    }))
  ];

  return (
    <section {...stylex.props(styles.terminalPanel)} style={{ height }} aria-label={t('common.panel')}>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('panel.resizeHeight')}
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
        <div {...stylex.props(styles.panelActions)}>
          <button
            type="button"
            aria-label={t('terminal.new')}
            title={t('terminal.new')}
            {...stylex.props(styles.panelAction)}
            onClick={() => void create(selectedProfile, cwd)}
          >
            <IconPlus size={14} />
          </button>
          <button
            type="button"
            aria-label={t('terminal.moreActions')}
            title={t('terminal.moreActions')}
            aria-haspopup="menu"
            {...stylex.props(styles.panelAction)}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setMenu({ x: rect.left, y: rect.bottom });
            }}
          >
            <IconMinus size={14} />
          </button>
          <button
            type="button"
            aria-label={t('common.closePanel')}
            title={t('common.closePanel')}
            {...stylex.props(styles.panelAction)}
            onClick={closePanel}
          >
            <IconClose />
          </button>
        </div>
      </div>

      {/* 终端常驻挂载、只按需隐藏：一旦卸载，xterm 实例与已输出的历史都会丢，
          切回来就只剩一片空白（PTY 还活着，但输出早已错过了）。 */}
      <div {...stylex.props(styles.terminalBody)}>
        <div {...stylex.props(styles.terminalPanes)}>
          {/* 所有会话都常驻挂载，只把非当前项隐藏：卸载会销毁 xterm 实例，历史就没了。 */}
          {sessions.map((session) => (
            <TerminalView
              key={session.id}
              id={session.id}
              fontSize={fontSize}
              visible={panes.includes(session.id)}
              onExit={() => closeSession(session.id)}
            />
          ))}
        </div>

        {/* 已打开的终端列表贴在面板右侧。 */}
        {sessions.length > 0 && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={t('panel.terminalListWidth')}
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
              aria-label={t('panel.terminalList')}
            >
              {sessions.map((session) => (
                <TerminalSessionRow
                  key={session.id}
                  session={session}
                  active={session.id === activeId}
                  onSelect={select}
                  onSplit={(target) => void create(target.profile, cwd, target.id)}
                  onClose={closeSession}
                  t={t}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(undefined)} />
      )}
    </section>
  );
}
