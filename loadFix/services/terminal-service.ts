import { randomUUID } from 'node:crypto';
import type { ShellProfile } from '../../shared/protocol';
import { resolveShell, type PtyFactory, type PtyProcess } from '../platform/pty';

export interface TerminalCreateOptions {
  cwd: string;
  cols: number;
  rows: number;
  profile: ShellProfile;
}

export interface TerminalHandlers {
  // 回调带上会话 id：调用方要按 id 决定推送通道，而 id 在 create 返回前就已确定。
  onData: (id: string, chunk: string) => void;
  onExit: (id: string, code: number) => void;
}

// 只负责 PTY 会话的建立与转发；通道推送、授权、发送者归属都在 IPC 层。
export class TerminalService {
  private readonly sessions = new Map<string, PtyProcess>();

  constructor(
    private readonly pty: PtyFactory,
    private readonly shell: string,
    private readonly env: NodeJS.ProcessEnv
  ) {}

  create(options: TerminalCreateOptions, handlers: TerminalHandlers): { id: string } {
    const id = randomUUID();
    const session = this.pty.spawn({
      shell: resolveShell(options.profile, this.shell),
      cwd: options.cwd,
      cols: options.cols,
      rows: options.rows,
      env: this.env
    });

    session.onData((chunk) => handlers.onData(id, chunk));
    session.onExit((code) => {
      // 进程自己退出时也要摘掉，避免表里留下已死的会话。
      this.sessions.delete(id);
      handlers.onExit(id, code);
    });
    this.sessions.set(id, session);
    return { id };
  }

  write(id: string, data: string): void {
    this.sessions.get(id)?.write(data);
  }

  resize(id: string, cols: number, rows: number): void {
    this.sessions.get(id)?.resize(cols, rows);
  }

  dispose(id: string): void {
    const session = this.sessions.get(id);
    if (!session) return;
    this.sessions.delete(id);
    session.kill();
  }
}
