import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createDapParser, encodeDapMessage, type DapMessage } from './dap-protocol';

// 一个 DAP 连接 = 一个适配器子进程 + 请求/事件分发。
// 只负责协议本身：会话状态、事件转给谁，都由 debug-service 决定。

const REQUEST_TIMEOUT_MS = 15_000;

export interface DapLaunchOptions {
  command: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
}

interface Pending {
  resolve: (body: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export class DapClient {
  private seq = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly eventListeners = new Set<(event: DapMessage) => void>();
  private readonly exitListeners = new Set<() => void>();
  private disposed = false;
  /** 我们自己 kill 的进程：退出是预期内的，不该反过来通知上层收尾。 */
  private intentionalDispose = false;
  private exitNotified = false;

  private constructor(private readonly child: ChildProcessWithoutNullStreams) {
    const parse = createDapParser((message) => this.receive(message));
    child.stdout.on('data', (chunk: Buffer) => parse(chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      // 适配器自己的日志：不进 DAP 流，但保留下来便于排查启动失败。
      console.error('[debug adapter]', String(chunk).trim());
    });
    child.on('exit', () => {
      if (this.intentionalDispose) return;
      // 进程没了连接也就没了：先标记关闭，让后续 request 立即失败（否则要等满 15s 超时）。
      this.disposed = true;
      this.failAll('调试适配器进程已退出');
      this.notifyExit();
    });
    // 命令不存在时 spawn 不会抛错，而是异步发 error 事件；不接住会变成未捕获异常。
    child.on('error', (error: Error) => {
      this.disposed = true;
      this.failAll(`调试适配器启动失败：${error.message}`);
      this.notifyExit();
    });
  }

  static spawn(options: DapLaunchOptions): DapClient {
    const child = spawn(options.command, options.args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: ['pipe', 'pipe', 'pipe']
    });
    return new DapClient(child);
  }

  /** 发一条 DAP 请求；适配器回 response 后 resolve，超时/退出则 reject。 */
  request(command: string, args?: Record<string, unknown>): Promise<unknown> {
    if (this.disposed) return Promise.reject(new Error('调试连接已关闭'));
    const seq = this.seq++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        reject(new Error(`调试适配器未响应 ${command}`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(seq, { resolve, reject, timer });
      this.write({ seq, type: 'request', command, arguments: args });
    });
  }

  onEvent(listener: (event: DapMessage) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  /** 进程没了（正常退出、崩溃、启动失败）：上层据此收尾会话，而不是让它永远停在「运行中」。 */
  onExit(listener: () => void): () => void {
    this.exitListeners.add(listener);
    return () => this.exitListeners.delete(listener);
  }

  /** 等某个事件一次（例如 initialized），超时后放弃等待而不是挂死。 */
  waitForEvent(name: string, timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        off();
        resolve();
      }, timeoutMs);
      const off = this.onEvent((event) => {
        if (event.event !== name) return;
        clearTimeout(timer);
        off();
        resolve();
      });
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    // 主动关闭：kill 之后还会收到 exit，但那是我们自己触发的，不该再走一遍收尾。
    this.intentionalDispose = true;
    this.failAll('调试连接已关闭');
    this.child.kill();
  }

  private receive(message: DapMessage): void {
    if (message.type === 'response' && typeof message.request_seq === 'number') {
      const pending = this.pending.get(message.request_seq);
      if (!pending) return;
      this.pending.delete(message.request_seq);
      clearTimeout(pending.timer);
      if (message.success === false) pending.reject(new Error(message.message ?? '调试适配器返回失败'));
      else pending.resolve(message.body);
      return;
    }
    if (message.type === 'event') {
      for (const listener of this.eventListeners) {
        try {
          listener(message);
        } catch (error) {
          console.error('调试事件监听失败：', error);
        }
      }
    }
  }

  private write(message: unknown): void {
    if (this.disposed) return;
    try {
      this.child.stdin.write(encodeDapMessage(message));
    } catch (error) {
      console.error('写入调试适配器失败：', error);
    }
  }

  // 进程退出 / 启动失败共用一条收尾路径：先标记关闭，让后续 request 立即失败（否则要等满 15s 超时），
  // 再 reject 所有挂起请求，最后通知上层。只通知一次（exit 与 error 可能先后到达）。
  private notifyExit(): void {
    if (this.exitNotified) return;
    this.exitNotified = true;
    for (const listener of this.exitListeners) {
      try {
        listener();
      } catch (error) {
        console.error('调试退出回调失败：', error);
      }
    }
  }

  private failAll(reason: string): void {
    for (const [seq, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
      this.pending.delete(seq);
    }
  }
}
