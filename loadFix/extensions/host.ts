import Module from 'node:module';
import path from 'node:path';

// 扩展宿主：独立进程，负责加载扩展代码并提供一个最小 vscode API 外壳。
// 只实现命令注册/执行与消息输出；未实现的 API 会明确报错，不静默返回假成功。
interface HostRequest {
  id: number;
  kind: 'activate' | 'run' | 'deactivate';
  extensionPath?: string;
  extensionId?: string;
  main?: string;
  command?: string;
  args?: unknown[];
}

interface HostReply {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

const commands = new Map<string, (...args: unknown[]) => unknown>();
const messages: string[] = [];
let active = false;

class Disposable {
  constructor(private readonly disposeFn: () => void = () => undefined) {}
  dispose(): void {
    this.disposeFn();
  }
}

class EventEmitter<T> {
  private readonly listeners = new Set<(value: T) => void>();
  readonly event = (listener: (value: T) => void): Disposable => {
    this.listeners.add(listener);
    return new Disposable(() => this.listeners.delete(listener));
  };
  fire(value: T): void {
    for (const listener of this.listeners) listener(value);
  }
}

// 未实现的 API 统一抛错：宁可让扩展明确失败，也不要返回看似成功的空对象。
function unsupported(name: string): never {
  throw new Error(`扩展宿主尚未实现 vscode.${name}`);
}

function createShim(): unknown {
  const state = new Map<string, unknown>();
  const globalState = {
    get: <T>(key: string, fallback?: T): T | undefined => (state.has(key) ? state.get(key) as T : fallback),
    update: async (key: string, value: unknown): Promise<void> => { state.set(key, value); },
    keys: (): string[] => [...state.keys()]
  };

  return {
    version: '1.0.0',
    commands: {
      registerCommand: (id: string, handler: (...args: unknown[]) => unknown): Disposable => {
        commands.set(id, handler);
        return new Disposable(() => commands.delete(id));
      },
      registerTextEditorCommand: unsupported.bind(null, 'commands.registerTextEditorCommand'),
      executeCommand: async (id: string, ...args: unknown[]): Promise<unknown> => {
        const handler = commands.get(id);
        if (!handler) throw new Error(`命令未注册：${id}`);
        return handler(...args);
      },
      getCommands: async (): Promise<string[]> => [...commands.keys()]
    },
    window: {
      showInformationMessage: async (text: string): Promise<undefined> => {
        messages.push(`[信息] ${text}`);
        return undefined;
      },
      showWarningMessage: async (text: string): Promise<undefined> => {
        messages.push(`[警告] ${text}`);
        return undefined;
      },
      showErrorMessage: async (text: string): Promise<undefined> => {
        messages.push(`[错误] ${text}`);
        return undefined;
      },
      createOutputChannel: (name: string) => ({
        name,
        append: () => undefined,
        appendLine: () => undefined,
        show: () => undefined,
        dispose: () => undefined
      }),
      createStatusBarItem: unsupported.bind(null, 'window.createStatusBarItem'),
      registerTreeDataProvider: unsupported.bind(null, 'window.registerTreeDataProvider'),
      createWebviewPanel: unsupported.bind(null, 'window.createWebviewPanel')
    },
    workspace: {
      workspaceFolders: undefined,
      rootPath: undefined,
      getConfiguration: () => ({
        get: <T>(_key: string, fallback?: T): T | undefined => fallback,
        has: () => false,
        update: async () => undefined,
        inspect: () => undefined
      }),
      onDidChangeConfiguration: () => new Disposable(),
      onDidSaveTextDocument: () => new Disposable(),
      onDidChangeTextDocument: () => new Disposable(),
      fs: {
        readFile: unsupported.bind(null, 'workspace.fs.readFile'),
        writeFile: unsupported.bind(null, 'workspace.fs.writeFile')
      }
    },
    languages: {
      registerCompletionItemProvider: unsupported.bind(null, 'languages.registerCompletionItemProvider'),
      registerHoverProvider: unsupported.bind(null, 'languages.registerHoverProvider'),
      registerCodeLensProvider: unsupported.bind(null, 'languages.registerCodeLensProvider'),
      createDiagnosticCollection: unsupported.bind(null, 'languages.createDiagnosticCollection')
    },
    env: { appName: 'AgentAtlas', language: 'zh-cn', machineId: 'local', sessionId: 'local' },
    Uri: {
      file: (value: string) => ({ scheme: 'file', fsPath: value, path: value, toString: () => `file://${value}` }),
      parse: (value: string) => ({ scheme: 'file', fsPath: value, path: value, toString: () => value })
    },
    EventEmitter,
    Disposable,
    StatusBarAlignment: { Left: 1, Right: 2 },
    ViewColumn: { One: 1, Two: 2, Active: -1 },
    CompletionItemKind: {},
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 }
  };
}

// 让扩展里的 require('vscode') 拿到外壳：劫持 Module._load，只拦这一个模块名。
function installShim(): void {
  const load = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
  (Module as unknown as { _load: unknown })._load = function patched(request: string, parent: unknown, isMain: boolean): unknown {
    if (request === 'vscode') return createShim();
    return load.call(this, request, parent, isMain);
  };
}

async function activate(request: HostRequest): Promise<{ commands: string[]; messages: string[] }> {
  if (!request.extensionPath || !request.main) throw new Error('缺少扩展入口信息');
  installShim();

  const mainPath = path.join(request.extensionPath, request.main);
  const loaded = require(mainPath) as { activate?: (context: unknown) => unknown };
  if (typeof loaded.activate !== 'function') {
    throw new Error('扩展没有导出 activate()');
  }

  const context = {
    subscriptions: [] as Disposable[],
    extensionPath: request.extensionPath,
    extensionUri: { scheme: 'file', fsPath: request.extensionPath, path: request.extensionPath },
    globalState: { get: () => undefined, update: async () => undefined, keys: () => [] },
    workspaceState: { get: () => undefined, update: async () => undefined, keys: () => [] },
    asAbsolutePath: (relative: string): string => path.join(request.extensionPath as string, relative)
  };

  await loaded.activate(context);
  active = true;
  return { commands: [...commands.keys()], messages };
}

async function run(request: HostRequest): Promise<{ messages: string[] }> {
  if (!active) throw new Error('扩展尚未激活');
  const handler = commands.get(request.command ?? '');
  if (!handler) throw new Error(`命令未注册：${request.command}`);
  await handler(...(request.args ?? []));
  return { messages };
}

process.on('message', (raw: unknown) => {
  const request = raw as HostRequest;
  const reply = (payload: Omit<HostReply, 'id'>): void => {
    if (process.send) process.send({ id: request.id, ...payload } satisfies HostReply);
  };

  const handle = request.kind === 'activate' ? activate(request) : request.kind === 'run' ? run(request) : Promise.resolve({});
  void handle
    .then((result) => reply({ ok: true, result }))
    .catch((error: unknown) => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }));
});
