import { fork, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import type {
  ActiveEditorState,
  ExtensionCodeLens,
  ExtensionHostEvent,
  ExtensionLanguageResult,
  ExtensionLanguageRequest
} from '../../shared/protocol';
import type { DocumentChangeNotice, DocumentSaveNotice, ExtensionTextEdit } from '../../shared/protocol';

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
let eventListener: ((event: ExtensionHostEvent) => void) | undefined;
// 主进程能力按方法名注册：对话框、外部链接、终端各注册自己的，宿主只能调已注册的方法。
const mainCallHandlers = new Map<string, (args: Record<string, unknown>) => Promise<unknown>>();
export function registerMainCallHandler(
  method: string,
  handler: ((args: Record<string, unknown>) => Promise<unknown>) | undefined
): void {
  if (handler) mainCallHandlers.set(method, handler);
  else mainCallHandlers.delete(method);
}

/** 主进程主动通知宿主（终端退出等），和请求-应答分开。 */
export function sendMainEventToHost(event: Record<string, unknown>): void {
  child?.send({ type: 'mainEvent', event });
}

async function handleMainCall(callId: number, method: string, args: Record<string, unknown>): Promise<void> {
  const host = child;
  if (!host) return;
  try {
    const handler = mainCallHandlers.get(method);
    if (!handler) throw new Error(`未知的主进程调用：${method}`);
    const result = await handler(args);
    host.send({ type: 'mainResult', callId, ok: true, result });
  } catch (error) {
    host.send({ type: 'mainResult', callId, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

/** 宿主主动上报的事件（状态栏项、消息）；由主进程转给渲染层。 */
export function setHostEventListener(listener: ((event: ExtensionHostEvent) => void) | undefined): void {
  eventListener = listener;
}

function ensureHost(): ChildProcess {
  if (child && !child.killed) return child;

  const entry = path.join(__dirname, 'host.cjs');
  const spawned = fork(entry, [], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  spawned.on('message', (raw: unknown) => {
    const message = raw as { type?: string; event?: ExtensionHostEvent; id?: number; ok?: boolean; result?: unknown; error?: string };
    // 事件没有 id，和请求-应答走同一条通道但互不干扰。
    if (message.type === 'event' && message.event) {
      eventListener?.(message.event);
      return;
    }
    if (message.type === 'mainCall') {
      const call = message as unknown as { callId: number; method: string; args?: Record<string, unknown> };
      void handleMainCall(call.callId, call.method, call.args ?? {});
      return;
    }
    const reply = message as { id: number; ok: boolean; result?: unknown; error?: string };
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
  workspaceRoot?: string;
  storagePath?: string;
  configuration?: Record<string, unknown>;
  configPath?: string;
}): Promise<{ commands: string[]; messages: string[] }> {
  return await request({ kind: 'activate', ...payload }) as { commands: string[]; messages: string[] };
}

export async function runExtensionCommand(payload: {
  command: string;
}): Promise<{ messages: string[]; extensionId?: string }> {
  return await request({ kind: 'run', ...payload }) as { messages: string[]; extensionId?: string };
}

export async function readExtensionTree(payload: {
  viewId: string;
  handle: number[];
}): Promise<{ viewId: string; nodes: unknown[] }> {
  return await request({ kind: 'tree', ...payload }) as { viewId: string; nodes: unknown[] };
}

export async function requestLanguage(payload: ExtensionLanguageRequest): Promise<ExtensionLanguageResult> {
  return await request({
    kind: 'language',
    feature: payload.kind,
    languageId: payload.languageId,
    uri: payload.uri,
    text: payload.text,
    position: payload.position
  }) as ExtensionLanguageResult;
}

export async function requestCodeLens(payload: {
  languageId: string;
  uri: string;
  text: string;
}): Promise<ExtensionCodeLens[]> {
  const result = await request({ kind: 'codeLens', ...payload }) as { lenses: ExtensionCodeLens[] };
  return result.lenses;
}

export function disposeHost(): void {
  child?.kill();
  child = undefined;
}

export async function syncActiveEditor(state: ActiveEditorState | null): Promise<void> {
  await request({ kind: 'activeEditor', state });
}

export async function sendWebviewMessage(panelId: string, message: unknown): Promise<{ ok: boolean }> {
  return await request({ kind: 'webviewMessage', panelId, message }) as { ok: boolean };
}

export async function disposeWebviewPanel(panelId: string): Promise<{ ok: boolean }> {
  return await request({ kind: 'webviewDispose', panelId }) as { ok: boolean };
}

export async function respondExtensionRequest(requestId: string, result: unknown): Promise<{ ok: boolean }> {
  return await request({ kind: 'respond', requestId, result }) as { ok: boolean };
}

export async function updateEditorSelection(payload: { uri: string; line: number; column: number }): Promise<{ ok: boolean }> {
  return await request({
    kind: 'selection',
    uri: payload.uri,
    position: { line: payload.line, column: payload.column }
  }) as { ok: boolean };
}

export async function notifyDocumentChange(payload: DocumentChangeNotice): Promise<{ ok: boolean }> {
  return await request({
    kind: 'documentChanged',
    uri: payload.uri,
    text: payload.text,
    changes: payload.changes
  }) as { ok: boolean };
}

export async function notifyWillSave(payload: DocumentSaveNotice): Promise<{ ok: boolean }> {
  return await request({ kind: 'willSave', uri: payload.uri, text: payload.text, reason: payload.reason }) as { ok: boolean };
}

export async function notifyDocumentSaved(payload: DocumentSaveNotice): Promise<{ ok: boolean }> {
  return await request({ kind: 'documentSaved', uri: payload.uri, text: payload.text, reason: payload.reason }) as { ok: boolean };
}

/**
 * 主进程改完扩展配置后把新值推给宿主，让运行中的扩展立刻看到。
 * 宿主返回 ok:false 表示该扩展没激活（下次激活会直接读文件），调用方不该当成失败。
 */
export async function notifyConfigurationChanged(payload: {
  extensionId: string;
  values: Record<string, unknown>;
}): Promise<{ ok: boolean }> {
  return await request({ kind: 'configurationChanged', ...payload }) as { ok: boolean };
}

export async function requestFormat(payload: {
  languageId: string;
  uri: string;
  text: string;
  tabSize: number;
  insertSpaces: boolean;
}): Promise<ExtensionTextEdit[]> {
  const result = await request({ kind: 'format', ...payload }) as { edits: ExtensionTextEdit[] };
  return result.edits;
}
