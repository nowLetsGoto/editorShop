import { DapClient } from './dap-client';
import type { DapMessage } from './dap-protocol';

// 调试会话的生命周期：建连接 → 握手（initialize/launch/configurationDone）→ 转发事件 → 结束。
// 渲染层的断点 / 单步 / 调用栈都通过 request 转发给适配器，会话状态仍只在这里维护。

export interface DebugStartOptions {
  type: string;
  name: string;
  request: 'launch' | 'attach';
  configuration: Record<string, unknown>;
  adapter: { command: string; args: string[] };
  cwd?: string;
}

export interface DebugSessionInfo {
  id: string;
  type: string;
  name: string;
}

export type DebugEvent =
  | { kind: 'started'; session: DebugSessionInfo }
  | { kind: 'output'; sessionId: string; category: string; text: string }
  | { kind: 'stopped'; sessionId: string; reason: string; threadId?: number }
  | { kind: 'continued'; sessionId: string }
  | { kind: 'terminated'; sessionId: string };

// 握手超时：适配器没发 initialized 也要能继续（有些只回 response）。
const INITIALIZED_TIMEOUT_MS = 3_000;
// 握手期间缓存的事件上限：异常适配器刷屏时不能把内存吃光，保留最早的那批（暂停/退出最要紧）。
const MAX_PENDING_EVENTS = 100;

interface DebugSession {
  info: DebugSessionInfo;
  client: DapClient;
  /** started 是否已广播。握手期间适配器就可能发 stopped（首行/入口断点），先缓存再补发。 */
  started: boolean;
  pending: DebugEvent[];
  /** 握手期间适配器就退出了：等 started 补发后再收尾，否则会话被删、started 永远发不出去。 */
  terminatedBeforeStart: boolean;
}

export class DebugService {
  private readonly sessions = new Map<string, DebugSession>();
  private readonly listeners = new Set<(event: DebugEvent) => void>();
  private nextId = 1;

  onEvent(listener: (event: DebugEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async start(options: DebugStartOptions): Promise<DebugSessionInfo> {
    const client = DapClient.spawn({
      command: options.adapter.command,
      args: options.adapter.args,
      cwd: options.cwd
    });
    const id = `debug:${this.nextId++}`;
    const info: DebugSessionInfo = { id, type: options.type, name: options.name };
    this.sessions.set(id, { info, client, started: false, pending: [], terminatedBeforeStart: false });
    client.onEvent((event) => this.handleEvent(id, event));
    // 适配器崩溃时可能一条 terminated/exited 都不发：靠进程退出兜底收尾。
    client.onExit(() => this.handleExit(id));

    try {
      await client.request('initialize', {
        clientID: 'agentatlas',
        adapterID: options.type,
        linesStartAt1: true,
        columnsStartAt1: true,
        pathFormat: 'path'
      });

      // launch 的 response 可能在 initialized 之后才回来，所以两条线并行等。
      // catch 必须当场挂上：适配器若在等 initialized 的这几秒里崩掉，launched 会先被 failAll 拒绝，
      // 挂晚了这段窗口就是一次 unhandled rejection（Node 默认按未捕获异常处理）。
      const initialized = client.waitForEvent('initialized', INITIALIZED_TIMEOUT_MS);
      const launched = client.request(options.request, options.configuration).catch(() => undefined);
      await initialized;
      await client.request('configurationDone').catch(() => undefined);
      await launched;
    } catch (error) {
      client.dispose();
      this.sessions.delete(id);
      throw error;
    }

    // 握手期间会话可能已被 stop()/适配器退出收走：这时不再发 started，否则渲染层会拿到一个不存在的会话。
    const session = this.sessions.get(id);
    if (!session) return info;

    session.started = true;
    this.emit({ kind: 'started', session: info });
    // 先 started 再按序补发缓存：渲染层收到 stopped 时一定已经知道会话存在。
    for (const pending of session.pending.splice(0)) this.emit(pending);
    if (session.terminatedBeforeStart) this.finish(id);
    return info;
  }

  async request(sessionId: string, command: string, args?: Record<string, unknown>): Promise<unknown> {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error('调试会话不存在');
    return session.client.request(command, args);
  }

  async stop(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    await session.client.request('disconnect', { terminateDebuggee: true }).catch(() => undefined);
    this.finish(sessionId);
  }

  /** 应用退出时统一收尾，避免留下孤儿子进程。 */
  disposeAll(): void {
    for (const id of [...this.sessions.keys()]) this.finish(id);
  }

  private handleEvent(sessionId: string, event: DapMessage): void {
    const body = (event.body ?? {}) as Record<string, unknown>;
    switch (event.event) {
      case 'output':
        this.dispatch(sessionId, {
          kind: 'output',
          sessionId,
          category: typeof body.category === 'string' ? body.category : 'console',
          text: typeof body.output === 'string' ? body.output : ''
        });
        return;
      case 'stopped':
        this.dispatch(sessionId, {
          kind: 'stopped',
          sessionId,
          reason: typeof body.reason === 'string' ? body.reason : 'step',
          // 只有适配器真的给了合法线程号才带上：拿不到时由渲染层退回 threads 请求。
          threadId: typeof body.threadId === 'number' && Number.isSafeInteger(body.threadId) && body.threadId > 0
            ? body.threadId
            : undefined
        });
        return;
      case 'continued':
        this.dispatch(sessionId, { kind: 'continued', sessionId });
        return;
      case 'terminated':
      case 'exited':
        this.handleExit(sessionId);
        return;
      default:
        return;
    }
  }

  // 会话结束的两条来源：适配器发的 exited/terminated 事件，以及进程自己退出（崩溃时只有后者）。
  // 握手期间先记标记，等 started 补发后再收尾，否则会话被删、started 永远发不出去。
  private handleExit(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    if (!session.started) {
      session.terminatedBeforeStart = true;
      return;
    }
    this.finish(sessionId);
  }

  // started 之前的事件只入队：渲染层的会话状态由 started 建立，早到的事件发出去会被整条丢掉。
  private dispatch(sessionId: string, event: DebugEvent): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    if (session.started) {
      this.emit(event);
      return;
    }
    if (session.pending.length < MAX_PENDING_EVENTS) session.pending.push(event);
  }

  private finish(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.sessions.delete(sessionId);
    session.pending.length = 0;
    session.client.dispose();
    this.emit({ kind: 'terminated', sessionId });
  }

  private emit(event: DebugEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error('调试事件处理失败：', error);
      }
    }
  }
}
