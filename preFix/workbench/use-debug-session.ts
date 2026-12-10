import { useCallback, useEffect, useRef, useState } from 'react';
import { editorAPI } from '../api/editor-api';
import {
  firstThreadId,
  nextBreakpoints,
  pathToUri,
  toDebugFrames,
  toDebugScopes,
  toDebugVariables,
  uriToPath,
  type DebugScope,
  type DebugSessionState
} from './debug-model';

// 调试会话的渲染层状态机：订阅适配器事件、按需拉调用栈与变量、把用户动作翻译成 DAP 请求。
// 只在这里发 IPC，UI 组件全部收 props。

const MAX_LOG_LINES = 500;
const STACK_FRAME_LIMIT = 20;
const EMPTY_LINES: string[] = [];
const EMPTY_BREAKPOINTS: readonly number[] = [];
const IDLE_STATE: DebugSessionState = { status: 'idle', frames: [], scopes: [] };

export interface DebugSessionApi {
  state: DebugSessionState;
  /** 调试控制台输出（含本 hook 自己补的提示行）。 */
  lines: string[];
  /** 断点表：键是 pathToUri 归一化后的文件标识，值是升序行号。 */
  breakpoints: Record<string, number[]>;
  toggleBreakpoint: (uri: string, line: number) => void;
  resume: () => void;
  stepOver: () => void;
  stepIn: () => void;
  stepOut: () => void;
  pause: () => void;
  stop: () => void;
  selectFrame: (frameId: number) => void;
  clearLines: () => void;
}

export function useDebugSession({ onReveal }: {
  /** 跳转到某一帧的源码位置；路径是适配器给的原始形式（可能是 file:// 标识）。 */
  onReveal: (path: string, line: number, column: number) => void;
}): DebugSessionApi {
  const [state, setState] = useState<DebugSessionState>(IDLE_STATE);
  const [lines, setLines] = useState<string[]>(EMPTY_LINES);
  const [breakpoints, setBreakpoints] = useState<Record<string, number[]>>({});

  // 事件回调与异步返回都发生在闭包之外：用 ref 保证读到的始终是最新的一份。
  const stateRef = useRef(state);
  stateRef.current = state;
  const breakpointsRef = useRef(breakpoints);
  breakpointsRef.current = breakpoints;
  const onRevealRef = useRef(onReveal);
  onRevealRef.current = onReveal;
  // 会话与选中帧另有同步 ref：started→stopped 可能落在同一 tick，
  // 这时 setState 还没渲染，只看 state 会把这次暂停整条丢掉。
  const sessionRef = useRef<DebugSessionState['session']>(undefined);
  const selectedFrameRef = useRef<DebugSessionState['selectedFrameId']>(undefined);
  // 第几次暂停：慢返回的旧 stackTrace/scopes 不能盖掉新一次暂停的调用栈。
  const stopSeqRef = useRef(0);

  const append = useCallback((text: string): void => {
    if (text.length === 0) return;
    setLines((current) => [...current, text].slice(-MAX_LOG_LINES));
  }, []);

  // 统一的请求出口：失败只记日志，不把异常抛回事件回调（否则会打断整个事件分发）。
  const request = useCallback(async (
    sessionId: string,
    command: string,
    args?: Record<string, unknown>
  ): Promise<{ ok: boolean; body?: unknown }> => {
    try {
      return { ok: true, body: await editorAPI.debugRequest({ sessionId, command, arguments: args }) };
    } catch (error) {
      append(`[调试] ${command} 失败：${describeError(error)}\n`);
      return { ok: false };
    }
  }, [append]);

  // 异步返回时会话可能已经换了：旧响应一律丢弃，避免覆盖新会话的状态。
  // 读 ref 而不是 state：同一 tick 内刚 started 的会话在 state 里还看不到。
  const alive = useCallback((sessionId: string): boolean => sessionRef.current?.id === sessionId, []);

  // state 里还没有这个会话时用 ref 兜底（started 与 stopped 挤在同一次渲染之前）。
  const sessionOf = useCallback((
    current: DebugSessionState,
    sessionId: string
  ): DebugSessionState['session'] => {
    if (current.session?.id === sessionId) return current.session;
    return sessionRef.current?.id === sessionId ? sessionRef.current : undefined;
  }, []);

  const loadScopes = useCallback(async (sessionId: string, frameId: number, seq: number): Promise<void> => {
    // 只认「当前会话 + 当前这次暂停 + 当前选中帧」的响应，其余一律丢弃。
    const stillWanted = (): boolean => alive(sessionId)
      && stopSeqRef.current === seq
      && selectedFrameRef.current === frameId;

    const response = await request(sessionId, 'scopes', { frameId });
    // 代次或选中帧变了：这批作用域已经没人要了，连变量都不必再拉。
    if (!response.ok || !stillWanted()) return;
    const scopes = toDebugScopes(response.body);
    const loaded: DebugScope[] = await Promise.all(scopes.map(async (scope) => {
      if (scope.variablesReference <= 0) return scope;
      const variables = await request(sessionId, 'variables', { variablesReference: scope.variablesReference });
      return { ...scope, variables: variables.ok ? toDebugVariables(variables.body) : [] };
    }));
    if (!stillWanted()) return;
    setState((current) => (
      current.session?.id === sessionId && stillWanted()
        ? { ...current, scopes: loaded }
        : current
    ));
  }, [alive, request]);

  const loadFrames = useCallback(async (sessionId: string, threadId: number, seq: number): Promise<void> => {
    const response = await request(sessionId, 'stackTrace', { threadId, startFrame: 0, levels: STACK_FRAME_LIMIT });
    // 慢返回的旧暂停不能盖掉新暂停：会话、代次都对上才继续。
    if (!response.ok || seq !== stopSeqRef.current || !alive(sessionId)) return;
    const frames = toDebugFrames(response.body);
    selectedFrameRef.current = frames[0]?.id;
    setState((current) => (
      current.session?.id === sessionId && seq === stopSeqRef.current
        ? { ...current, frames, selectedFrameId: frames[0]?.id, scopes: [] }
        : current
    ));
    const first = frames[0];
    // 跳转前再核一次代次：避免把编辑器带到上一次暂停的位置。
    if (!first || seq !== stopSeqRef.current || !alive(sessionId)) return;
    onRevealRef.current(first.sourcePath, first.line, first.column);
    await loadScopes(sessionId, first.id, seq);
  }, [alive, loadScopes, request]);

  const syncBreakpoints = useCallback(async (
    sessionId: string,
    entries: Record<string, number[]>
  ): Promise<void> => {
    for (const [key, lines] of Object.entries(entries)) {
      await request(sessionId, 'setBreakpoints', {
        // 适配器只认文件系统路径，键是归一化后的 file:// 标识。
        source: { path: uriToPath(key) },
        breakpoints: lines.map((line) => ({ line }))
      });
    }
  }, [request]);

  const resolveThreadId = useCallback(async (sessionId: string): Promise<number | undefined> => {
    const response = await request(sessionId, 'threads');
    return response.ok ? firstThreadId(response.body) : undefined;
  }, [request]);

  useEffect(() => editorAPI.onDebugEvent((event) => {
    if (event.kind === 'started') {
      // 先写 ref 再 setState：紧跟着的 stopped 在本次渲染前就能看到会话已存在。
      sessionRef.current = event.session;
      selectedFrameRef.current = undefined;
      stopSeqRef.current += 1;
      setState({ session: event.session, status: 'running', frames: [], scopes: [] });
      append(`[调试] 会话已启动：${event.session.name}\n`);
      // 会话建好才能下断点：这里把用户已经点过的断点一次性同步过去。
      void syncBreakpoints(event.session.id, breakpointsRef.current);
      return;
    }
    if (event.kind === 'output') {
      append(event.text);
      return;
    }
    if (event.kind === 'continued') {
      const sessionId = event.sessionId;
      selectedFrameRef.current = undefined;
      stopSeqRef.current += 1;
      setState((current) => {
        const session = sessionOf(current, sessionId);
        return session
          ? { ...current, session, status: 'running', reason: undefined, frames: [], scopes: [], selectedFrameId: undefined }
          : current;
      });
      return;
    }
    if (event.kind === 'terminated') {
      sessionRef.current = undefined;
      selectedFrameRef.current = undefined;
      stopSeqRef.current += 1;
      setState(IDLE_STATE);
      append('[调试] 会话已结束。\n');
      return;
    }

    // stopped：先记原因，再取线程号 → 调用栈 → 首帧变量。
    // seq 是这次暂停的代次：后面每个 await 回来都要核对，避免旧响应盖掉新暂停。
    const sessionId = event.sessionId;
    selectedFrameRef.current = undefined;
    stopSeqRef.current += 1;
    const seq = stopSeqRef.current;
    setState((current) => {
      const session = sessionOf(current, sessionId);
      if (!session) return current;
      return {
        ...current,
        session,
        status: 'stopped',
        reason: event.reason,
        frames: [],
        scopes: [],
        selectedFrameId: undefined
      };
    });
    append(`[调试] 已暂停（${event.reason}）。\n`);
    void (async () => {
      const threadId = event.threadId ?? await resolveThreadId(sessionId);
      if (threadId === undefined || seq !== stopSeqRef.current || !alive(sessionId)) return;
      setState((current) => (current.session?.id === sessionId ? { ...current, threadId } : current));
      await loadFrames(sessionId, threadId, seq);
    })();
  }), [alive, append, loadFrames, resolveThreadId, sessionOf, syncBreakpoints]);

  // 继续 / 单步：成功即视为「跑起来了」，先清掉暂停态，等下一次 stopped 再填回来。
  const runStep = useCallback(async (command: string): Promise<void> => {
    const session = sessionRef.current;
    const { threadId } = stateRef.current;
    if (!session || threadId === undefined) return;
    const response = await request(session.id, command, { threadId });
    if (!response.ok || !alive(session.id)) return;
    selectedFrameRef.current = undefined;
    // 已经离开这次暂停：还在路上的 stackTrace/scopes 一律作废。
    stopSeqRef.current += 1;
    setState((current) => (current.session?.id === session.id
      ? { ...current, status: 'running', reason: undefined, frames: [], scopes: [], selectedFrameId: undefined }
      : current));
  }, [alive, request]);

  const resume = useCallback((): void => { void runStep('continue'); }, [runStep]);
  const stepOver = useCallback((): void => { void runStep('next'); }, [runStep]);
  const stepIn = useCallback((): void => { void runStep('stepIn'); }, [runStep]);
  const stepOut = useCallback((): void => { void runStep('stepOut'); }, [runStep]);

  // 暂停不改状态：真正的「已暂停」以适配器发来的 stopped 事件为准。
  // 会话可能还没暂停过（threadId 未知），这时先取一次线程号再发 pause。
  const pause = useCallback((): void => {
    const session = sessionRef.current;
    if (!session) return;
    void (async () => {
      const threadId = stateRef.current.threadId ?? await resolveThreadId(session.id);
      if (threadId === undefined || !alive(session.id)) return;
      await request(session.id, 'pause', { threadId });
    })();
  }, [alive, request, resolveThreadId]);

  const stop = useCallback((): void => {
    const session = sessionRef.current;
    if (!session) return;
    void editorAPI.debugStop({ sessionId: session.id }).catch((error: unknown) => {
      append(`[调试] 停止失败：${describeError(error)}\n`);
    });
  }, [append]);

  // 断点的唯一真相在这里：先改本地表，会话存在时再只同步这一个文件。
  const toggleBreakpoint = useCallback((uri: string, line: number): void => {
    const key = pathToUri(uri);
    const next = nextBreakpoints(breakpointsRef.current[key] ?? EMPTY_BREAKPOINTS, line);
    const updated: Record<string, number[]> = { ...breakpointsRef.current };
    if (next.length === 0) delete updated[key];
    else updated[key] = next;
    breakpointsRef.current = updated;
    setBreakpoints(updated);

    const session = sessionRef.current;
    if (!session) return;
    void request(session.id, 'setBreakpoints', {
      source: { path: uriToPath(key) },
      breakpoints: next.map((value) => ({ line: value }))
    });
  }, [request]);

  const selectFrame = useCallback((frameId: number): void => {
    const session = sessionRef.current;
    const { frames } = stateRef.current;
    if (!session) return;
    const frame = frames.find((item) => item.id === frameId);
    selectedFrameRef.current = frameId;
    setState((current) => (current.session ? { ...current, selectedFrameId: frameId, scopes: [] } : current));
    if (frame) onRevealRef.current(frame.sourcePath, frame.line, frame.column);
    void loadScopes(session.id, frameId, stopSeqRef.current);
  }, [loadScopes]);

  const clearLines = useCallback((): void => setLines(EMPTY_LINES), []);

  return {
    state,
    lines,
    breakpoints,
    toggleBreakpoint,
    resume,
    stepOver,
    stepIn,
    stepOut,
    pause,
    stop,
    selectFrame,
    clearLines
  };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : '未知错误';
}
