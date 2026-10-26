import { fork, type ChildProcess } from 'node:child_process';
import path from 'node:path';

// 宿主进程管理：按需启动一个子进程，串行化请求，超时就杀掉重建，
// 避免扩展卡死拖住整个编辑器。
const REQUEST_TIMEOUT_MS = 15_000;

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

let child: ChildProcess | undefined;
let nextId = 1;
const pending = new Map<number, Pending>();

function ensureHost(): ChildProcess {
  if (child && !child.killed) return child;

  const entry = path.join(__dirname, 'host.cjs');
  const spawned = fork(entry, [], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  spawned.on('message', (raw: unknown) => {
    const reply = raw as { id: number; ok: boolean; result?: unknown; error?: string };
    const entryPending = pending.get(reply.id);
    if (!entryPending) return;
    pending.delete(reply.id);
    clearTimeout(entryPending.timer);
    if (reply.ok) entryPending.resolve(reply.result);
    else entryPending.reject(new Error(reply.error ?? '扩展宿主执行失败'));
  });
  spawned.on('exit', () => {
    // 宿主退出时把未完成的请求全部拒绝，避免调用方永久挂起。
    for (const [, entryPending] of pending) {
      clearTimeout(entryPending.timer);
      entryPending.reject(new Error('扩展宿主已退出'));
    }
    pending.clear();
    child = undefined;
  });

  child = spawned;
  return spawned;
}

function request(payload: Record<string, unknown>): Promise<unknown> {
  const host = ensureHost();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      // 超时说明扩展可能死循环：直接终止宿主，下次请求重新拉起。
      host.kill();
      reject(new Error('扩展宿主响应超时'));
    }, REQUEST_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    host.send({ id, ...payload });
  });
}

export async function activateExtension(payload: {
  extensionId: string;
  extensionPath: string;
  main: string;
}): Promise<{ commands: string[]; messages: string[] }> {
  return await request({ kind: 'activate', ...payload }) as { commands: string[]; messages: string[] };
}

export async function runExtensionCommand(payload: {
  command: string;
}): Promise<{ messages: string[] }> {
  return await request({ kind: 'run', ...payload }) as { messages: string[] };
}

export function disposeHost(): void {
  child?.kill();
  child = undefined;
}
