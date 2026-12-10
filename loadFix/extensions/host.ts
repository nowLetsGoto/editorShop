import Module from 'node:module';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync, readFileSync, watch as watchFs, writeFileSync, type FSWatcher } from 'node:fs';
import {
  copyFile as copyFileAsync,
  mkdir as mkdirAsync,
  readFile as readFileAsync,
  readdir as readdirAsync,
  rename as renameAsync,
  rm as rmAsync,
  stat as statAsync,
  unlink as unlinkAsync,
  writeFile as writeFileAsync
} from 'node:fs/promises';
import type {
  ActiveEditorState,
  ExtensionCodeLens,
  ExtensionDecorationOptions,
  ExtensionHostEvent,
  ExtensionLanguageResult,
  ExtensionQuickPickItem,
  ExtensionRequestPayload,
  ExtensionStatusItem,
  ExtensionTextEdit
} from '../../shared/protocol';
import {
  normalizeCodeLenses,
  normalizeCompletions,
  normalizeDecorationOptions,
  normalizeDecorationRanges,
  normalizeDefinitions,
  normalizeDiagnostics,
  normalizeHover,
  textOf,
  uriOf
} from './language-results';
import { webviewResourceUrl } from './webview-uri';
import { affectsConfiguration } from './config-affects';
import { filePathFromUri } from './file-uri';
import { normalizeTerminalOptions } from './terminal-options';
import { ProcessExecution, ShellExecution, Task, taskCommandLine, taskName } from './tasks';
import { TextEdit, WorkspaceEdit, normalizeEdits, type EditPoint, type EditRange } from './workspace-edit';
import { globToRegExp, toPosixPath } from './glob';
import { languageIdForPath } from '../../shared/language-id';

// 扩展宿主：独立 Node 进程，负责加载扩展的 main 入口并提供一个最小 vscode 外壳。
// 只实现真正有渲染/执行落点的 API；没实现的直接报错，不静默返回假成功。
// 注意：进程隔离只解决崩溃与卡顿，不构成操作系统级权限沙箱。
interface HostRequest {
  id: number;
  kind: 'activate' | 'run' | 'tree' | 'language' | 'codeLens' | 'format' | 'activeEditor' | 'selection' | 'documentChanged' | 'willSave' | 'documentSaved' | 'configurationChanged' | 'webviewMessage' | 'webviewDispose' | 'respond';
  feature?: 'completion' | 'hover' | 'definition';
  extensionId?: string;
  extensionPath?: string;
  main?: string;
  workspaceRoot?: string;
  storagePath?: string;
  configuration?: Record<string, unknown>;
  configPath?: string;
  /** configurationChanged 专用：主进程写完盘后的全量配置。 */
  values?: Record<string, unknown>;
  command?: string;
  args?: unknown[];
  viewId?: string;
  handle?: number[];
  languageId?: string;
  uri?: string;
  text?: string;
  position?: { line: number; column: number };
  state?: ActiveEditorState | null;
  changes?: ExtensionTextEdit[];
  reason?: number;
  tabSize?: number;
  insertSpaces?: boolean;
  panelId?: string;
  message?: unknown;
  requestId?: string;
  result?: unknown;
}

interface TreeProvider {
  getChildren(element?: unknown): unknown[] | undefined | Promise<unknown[] | undefined>;
  getTreeItem(element: unknown): unknown | Promise<unknown>;
  onDidChangeTreeData?: (listener: () => void) => { dispose(): void };
}

interface StatusItemState {
  key: number;
  text: string;
  tooltip: string;
  command?: string;
  alignment: number;
  priority: number;
  visible: boolean;
}

interface ActiveExtension {
  id: string;
  path: string;
  commands: Set<string>;
  items: Map<number, StatusItemState>;
  configuration: Record<string, unknown>;
  configurationValues: Record<string, unknown>;
  configPath?: string;
  storagePath?: string;
  messages: string[];
}

const extensions = new Map<string, ActiveExtension>();
const handlers = new Map<string, { owner: ActiveExtension; run: (...args: unknown[]) => unknown }>();
const trees = new Map<string, { owner: ActiveExtension; provider: TreeProvider }>();
type LanguageFeature = 'completion' | 'hover' | 'definition' | 'codeLens' | 'formatting';
interface LanguageProvider {
  owner: ActiveExtension;
  languages: string[];
  provider: Record<string, (...args: unknown[]) => unknown>;
}
const languageProviders: Record<LanguageFeature, LanguageProvider[]> = {
  completion: [],
  hover: [],
  formatting: [],
  definition: [],
  codeLens: []
};
let current: ActiveExtension | undefined;
// 扩展代码在 await 之后仍要能拿到归属扩展：全局 current 只覆盖同步段，异步续体靠 ALS。
const extensionContext = new AsyncLocalStorage<ActiveExtension>();
let nextItemKey = 1;
let shimInstalled = false;
let workspaceRootPath: string | undefined;
// 一个根监视器扇出给所有扩展 watcher，避免每个扩展各开一条递归监听。
interface FileWatcher {
  owner: ActiveExtension;
  pattern: RegExp;
  create: Set<(uri: unknown) => void>;
  change: Set<(uri: unknown) => void>;
  delete: Set<(uri: unknown) => void>;
}
const fileWatchers = new Set<FileWatcher>();
const pendingWatch = new Map<string, NodeJS.Timeout>();
// macOS 对「覆盖写」也发 rename，只能靠已知路径区分「新建」和「修改」。
const knownWatchPaths = new Set<string>();
let rootWatcher: FSWatcher | undefined;
let activeEditor: ActiveEditorState | undefined;
let nextDecorationKey = 1;
// 装饰类型可能被设置到多个文件上，dispose 时要逐个文件清掉。
const decorationUris = new Map<string, Set<string>>();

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
    for (const listener of this.listeners) {
      try {
        listener(value);
      } catch (error) {
        // 同一个事件可能有多个扩展订阅：一个回调抛错不能让后面的扩展收不到通知，
        // 也不能把异常抛回调用方（那会把「配置已保存」变成一次失败请求）。
        console.error('扩展事件回调失败：', error);
      }
    }
  }
}

// 扩展用 `new vscode.TreeItem(...)` 构造节点，必须是真类而不是普通对象。
class TreeItem {
  description?: string;
  tooltip?: string;
  command?: { command: string; title?: string; arguments?: unknown[] };
  contextValue?: string;
  constructor(public label: string | { label: string }, public collapsibleState = 0) {}
}

const TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 };

// 在类定义之后创建，避免模块初始化时踩 EventEmitter 的暂时性死区。
const activeEditorEmitter = new EventEmitter<unknown>();
const selectionEmitter = new EventEmitter<unknown>();

interface WebviewPanelState {
  owner: ActiveExtension;
  title: string;
  html: string;
  messageHandlers: Set<(message: unknown) => void>;
  disposeHandlers: Set<() => void>;
  dispose: () => void;
}
const webviews = new Map<string, WebviewPanelState>();
let nextPanelId = 1;
// 反向请求：宿主等渲染层的用户选择，用 requestId 把 Promise 挂起。
const pendingRequests = new Map<string, (result: unknown) => void>();
let nextRequestId = 1;
// 宿主 → 主进程调用（原生对话框、外部链接）；主进程回 mainResult。
const pendingMainCalls = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
let nextMainCallId = 1;

// 扩展创建的终端：id 由主进程分配，所以先把终端对象返回给扩展、等 id 到了再补齐。
interface HostTerminal {
  owner: ActiveExtension;
  proxy: unknown;
  ready: Promise<string>;
  closeEmitter: EventEmitter<number | undefined>;
  closed: boolean;
  exitCode: number | undefined;
}
const hostTerminals = new Map<string, HostTerminal>();

// 任务提供者按「扩展 + 类型」登记，避免不同扩展用同一个 type 互相覆盖。
interface TaskProviderEntry {
  owner: ActiveExtension;
  provider: Record<string, (...args: unknown[]) => unknown>;
}
const taskProviders = new Map<string, TaskProviderEntry>();
// 宿主侧已知的文档快照：活动编辑器、openTextDocument、applyEdit 都会更新它。
const openDocuments = new Map<string, { uri: string; languageId: string; text: string }>();
const documentOpenEmitter = new EventEmitter<unknown>();
const documentChangeEmitter = new EventEmitter<unknown>();
const documentWillSaveEmitter = new EventEmitter<unknown>();
const documentSavedEmitter = new EventEmitter<unknown>();
// 调试：扩展注册适配器工厂，startDebugging 时解析出「启动哪个可执行文件」。
interface DebugFactoryEntry {
  owner: ActiveExtension;
  factory: Record<string, (...args: unknown[]) => unknown>;
}
const debugFactories = new Map<string, DebugFactoryEntry>();
const debugStartEmitter = new EventEmitter<unknown>();
const debugTerminateEmitter = new EventEmitter<unknown>();

class DebugSession {
  constructor(
    readonly id: string,
    readonly type: string,
    readonly name: string,
    readonly configuration: unknown
  ) {}

  get parentSession(): undefined {
    return undefined;
  }

  customRequest(command: string, args?: unknown): Promise<unknown> {
    return callMain('debugRequest', { sessionId: this.id, command, arguments: args }) as Promise<unknown>;
  }
}

let activeDebugSession: DebugSession | undefined;

const taskStartEmitter = new EventEmitter<unknown>();
const taskEndEmitter = new EventEmitter<unknown>();
const taskEndProcessEmitter = new EventEmitter<unknown>();
// 配置变更事件：只带 affectsConfiguration，够扩展判断「要不要重新读配置」。
const configurationEmitter = new EventEmitter<{ affectsConfiguration: (section?: string) => boolean }>();

// 语言 API 用到的值对象：扩展会 `new vscode.Position(...)`，所以必须是真类。
class Position {
  constructor(public line: number, public character: number) {}
}

class Range {
  constructor(public start: Position, public end: Position) {}
}

class Location {
  constructor(public uri: unknown, public range: Range) {}
}

class MarkdownString {
  constructor(public value = '') {}
  appendText(value: string): MarkdownString { this.value += value; return this; }
  appendMarkdown(value: string): MarkdownString { this.value += value; return this; }
}

class Hover {
  constructor(public contents: unknown, public range?: Range) {}
}

class CompletionItem {
  detail?: string;
  documentation?: unknown;
  insertText?: unknown;
  range?: unknown;
  sortText?: string;
  filterText?: string;
  constructor(public label: unknown, public kind?: number) {}
}

class Diagnostic {
  source?: string;
  code?: unknown;
  constructor(public range: Range, public message: string, public severity = 0) {}
}

class CodeLens {
  constructor(public range: Range, public command?: { command: string; title: string }) {}
}

const CompletionItemKind = {
  Text: 0, Method: 1, Function: 2, Constructor: 3, Field: 4, Variable: 5, Class: 6,
  Interface: 7, Module: 8, Property: 9, Unit: 10, Value: 11, Enum: 12, Keyword: 13,
  Snippet: 14, Color: 15, File: 16, Reference: 17, Folder: 18, EnumMember: 19,
  Constant: 20, Struct: 21, Event: 22, Operator: 23, TypeParameter: 24
};

function languagesOf(selector: unknown): string[] {
  const list = Array.isArray(selector) ? selector : [selector];
  const languages: string[] = [];
  for (const item of list) {
    if (typeof item === 'string') languages.push(item);
    else if (item && typeof item === 'object' && typeof (item as { language?: unknown }).language === 'string') {
      languages.push((item as { language: string }).language);
    }
  }
  return languages;
}

function registerLanguage(
  feature: LanguageFeature,
  selector: unknown,
  provider: Record<string, (...args: unknown[]) => unknown>
): Disposable {
  const owner = active();
  const entry: LanguageProvider = { owner, languages: languagesOf(selector), provider };
  languageProviders[feature].push(entry);
  return new Disposable(() => {
    const list = languageProviders[feature];
    const index = list.indexOf(entry);
    if (index >= 0) list.splice(index, 1);
  });
}

// 诊断集合只负责把扩展的 set/delete 变成事件；渲染层再落到 Monaco marker。
function createDiagnosticCollection(name: string): unknown {
  const owner = active();
  const uris = new Set<string>();
  const publish = (uri: string, items: unknown): void => {
    emit({ type: 'diagnostics', extensionId: owner.id, uri, items: normalizeDiagnostics(items) });
  };
  return {
    name,
    set: (uri: unknown, items: unknown): void => {
      const target = uriOf(uri);
      if (!target) return;
      uris.add(target);
      publish(target, items);
    },
    delete: (uri: unknown): void => {
      const target = uriOf(uri);
      if (!target) return;
      uris.delete(target);
      publish(target, []);
    },
    clear: (): void => {
      for (const uri of uris) publish(uri, []);
      uris.clear();
    },
    dispose: (): void => {
      for (const uri of uris) publish(uri, []);
      uris.clear();
    },
    forEach: (): void => undefined
  };
}

function active(): ActiveExtension {
  const stored = extensionContext.getStore() ?? current;
  if (!stored) throw new Error('扩展宿主尚未进入扩展上下文');
  return stored;
}

function unsupported(name: string): never {
  throw new Error(`扩展宿主尚未实现 vscode.${name}`);
}

function send(payload: unknown): void {
  process.send?.(payload);
}

function publishStatusBar(extension: ActiveExtension): void {
  const items: ExtensionStatusItem[] = [...extension.items.values()]
    .filter((item) => item.visible && item.text.length > 0)
    .map((item) => ({
      id: `${extension.id}:${item.key}`,
      extensionId: extension.id,
      text: item.text,
      tooltip: item.tooltip || undefined,
      command: item.command,
      alignment: item.alignment === 2 ? 'right' : 'left',
      priority: item.priority
    }));
  emit({ type: 'statusBar', extensionId: extension.id, items });
}

function emit(event: ExtensionHostEvent): void {
  send({ type: 'event', event });
}

function readState(file: string | undefined): Record<string, unknown> {
  if (!file) return {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function writeState(file: string | undefined, value: Record<string, unknown>): void {
  if (!file) return;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

function ownedListener<T>(listener: (event: T) => void): (event: T) => void {
  const owner = active();
  return (event: T): void => {
    const previous = current;
    current = owner;
    try {
      extensionContext.run(owner, () => listener(event));
    } finally {
      current = previous;
    }
  };
}

function registerTree(viewId: string, provider: TreeProvider): Disposable {
  const owner = active();
  trees.set(viewId, { owner, provider });
  // 扩展刷新数据时只发通知，渲染层再按需拉取，避免把整棵树推来推去。
  const subscription = provider.onDidChangeTreeData?.(() => emit({ type: 'treeChanged', viewId }));
  return new Disposable(() => {
    subscription?.dispose();
    trees.delete(viewId);
  });
}

// 反向请求：把 Promise 挂起，等渲染层回传用户选择。
function ask(payload: ExtensionRequestPayload): Promise<unknown> {
  const owner = active();
  const requestId = `${owner.id}:req:${nextRequestId++}`;
  return new Promise((resolve) => {
    pendingRequests.set(requestId, resolve);
    emit({ type: 'request', requestId, extensionId: owner.id, payload });
  });
}

async function respondRequest(request: HostRequest): Promise<{ ok: boolean }> {
  const requestId = request.requestId ?? '';
  const resolve = pendingRequests.get(requestId);
  if (!resolve) return { ok: false };
  pendingRequests.delete(requestId);
  resolve(request.result);
  return { ok: true };
}

async function showMessage(level: 'info' | 'warning' | 'error', text: unknown, items: unknown[]): Promise<unknown> {
  const owner = active();
  const message = String(text ?? '').slice(0, 2000);
  const buttons = items.filter((item): item is string => typeof item === 'string').slice(0, 3);
  owner.messages.push(`[${level}] ${message}`);
  // 没有按钮就是普通提示，走 toast；有按钮才占一个交互框。
  if (buttons.length === 0) {
    emit({ type: 'message', extensionId: owner.id, level, text: message });
    return undefined;
  }
  const index = await ask({ kind: 'message', level, text: message, items: buttons });
  return typeof index === 'number' && index >= 0 && index < buttons.length ? buttons[index] : undefined;
}

function createWebviewPanel(viewType: string, title: string, _showOptions: unknown, options: unknown): unknown {
  const owner = active();
  const panelId = `${owner.id}:panel:${nextPanelId++}`;
  const state: WebviewPanelState = {
    owner,
    title: String(title ?? '').slice(0, 200),
    html: '',
    messageHandlers: new Set(),
    disposeHandlers: new Set(),
    dispose: () => undefined
  };
  webviews.set(panelId, state);
  emit({ type: 'webview', action: 'create', panelId, title: state.title });

  const webview = {
    get html(): string { return state.html; },
    set html(value: string) {
      state.html = String(value ?? '').slice(0, 5_000_000);
      emit({ type: 'webview', action: 'html', panelId, html: state.html });
    },
    options: options ?? {},
    cspSource: 'vscode-resource:',
    // 扩展包内的文件映射到自定义协议；包外路径一律返回空串，不泄露本机文件。
    asWebviewUri: (uri: unknown): string => {
      const target = uriOf(uri);
      return target ? webviewResourceUrl(owner.id, owner.path, target) ?? '' : '';
    },
    postMessage: async (message: unknown): Promise<boolean> => {
      emit({ type: 'webview', action: 'message', panelId, message });
      return true;
    },
    onDidReceiveMessage: (handler: (message: unknown) => void): Disposable => {
      const wrapped = (message: unknown): void => {
        const previous = current;
        current = owner;
        try {
          extensionContext.run(owner, () => handler(message));
        } finally {
          current = previous;
        }
      };
      state.messageHandlers.add(wrapped);
      return new Disposable(() => state.messageHandlers.delete(wrapped));
    }
  };

  const panel = {
    viewType,
    title: state.title,
    webview,
    visible: true,
    active: true,
    onDidDispose: (handler: () => void): Disposable => {
      const wrapped = (): void => {
        const previous = current;
        current = owner;
        try {
          extensionContext.run(owner, () => handler());
        } finally {
          current = previous;
        }
      };
      state.disposeHandlers.add(wrapped);
      return new Disposable(() => state.disposeHandlers.delete(wrapped));
    },
    reveal: (): void => {
      emit({ type: 'webview', action: 'reveal', panelId });
    },
    dispose: (): void => state.dispose()
  };
  state.dispose = (): void => {
    if (!webviews.has(panelId)) return;
    webviews.delete(panelId);
    emit({ type: 'webview', action: 'dispose', panelId });
    for (const handler of state.disposeHandlers) {
      try {
        handler();
      } catch {
        // 扩展自己的清理错误不能反过来影响宿主。
      }
    }
    state.messageHandlers.clear();
    state.disposeHandlers.clear();
  };
  return panel;
}

async function disposeWebview(request: HostRequest): Promise<{ ok: boolean }> {
  const state = webviews.get(request.panelId ?? '');
  if (!state) return { ok: false };
  state.dispose();
  return { ok: true };
}

async function deliverWebviewMessage(request: HostRequest): Promise<{ ok: boolean }> {
  const state = webviews.get(request.panelId ?? '');
  if (!state) return { ok: false };
  for (const handler of state.messageHandlers) {
    try {
      handler(request.message);
    } catch {
      // 单个处理器失败不影响其它订阅者。
    }
  }
  return { ok: true };
}

function createStatusBarItem(alignment = 1, priority = 0): unknown {  const extension = active();
  const key = nextItemKey++;
  const state: StatusItemState = { key, text: '', tooltip: '', alignment, priority, visible: false };
  extension.items.set(key, state);
  const publish = (): void => {
    // 隐藏时改文字不必上报：show() 会一次性把当前内容发出去。
    if (state.visible) publishStatusBar(extension);
  };
  return {
    get text(): string { return state.text; },
    set text(value: string) { state.text = String(value ?? ''); publish(); },
    get tooltip(): string { return state.tooltip; },
    set tooltip(value: string) { state.tooltip = value == null ? '' : String(value); publish(); },
    get command(): string | undefined { return state.command; },
    set command(value: string | undefined) { state.command = typeof value === 'string' ? value : undefined; publish(); },
    show: (): void => { state.visible = true; publishStatusBar(extension); },
    hide: (): void => { state.visible = false; publishStatusBar(extension); },
    dispose: (): void => { extension.items.delete(key); publishStatusBar(extension); }
  };
}

function createShim(workspaceRoot: string | undefined): unknown {
  return {
    version: '1.90.0',
    commands: {
      registerCommand: (id: string, handler: (...args: unknown[]) => unknown): Disposable => {
        const owner = active();
        owner.commands.add(id);
        handlers.set(id, { owner, run: handler });
        return new Disposable(() => {
          handlers.delete(id);
          owner.commands.delete(id);
        });
      },
      registerTextEditorCommand: unsupported.bind(null, 'commands.registerTextEditorCommand'),
      executeCommand: async (id: string, ...args: unknown[]): Promise<unknown> => {
        // 主题类扩展改完文件后会引导用户「重载窗口」；本编辑器在命令执行后已热刷新主题，
        // 这里视作成功，避免扩展拿到「命令未注册」的拒绝。
        if (id === 'workbench.action.reloadWindow') return undefined;
        const entry = handlers.get(id);
        if (!entry) throw new Error(`命令未注册：${id}`);
        const previous = current;
        current = entry.owner;
        try {
          return await extensionContext.run(entry.owner, () => entry.run(...args));
        } finally {
          current = previous;
        }
      },
      getCommands: async (): Promise<string[]> => [...handlers.keys()]
    },
    window: {
      showInformationMessage: async (text: string, ...items: unknown[]): Promise<unknown> =>
        showMessage('info', text, items),
      showWarningMessage: async (text: string, ...items: unknown[]): Promise<unknown> =>
        showMessage('warning', text, items),
      showErrorMessage: async (text: string, ...items: unknown[]): Promise<unknown> =>
        showMessage('error', text, items),
      createStatusBarItem,
      createTerminal,
      get terminals(): unknown[] {
        return [...hostTerminals.values()]
          .filter((item) => item.owner === current && !item.closed)
          .map((item) => item.proxy);
      },
      get activeTerminal(): unknown {
        return [...hostTerminals.values()].find((item) => item.owner === current && !item.closed)?.proxy;
      },
      // 当前编辑器由渲染层同步过来；扩展读它时再构造一次代理，避免持有过期快照。
      get activeTextEditor(): unknown {
        return activeEditor ? createEditorProxy(activeEditor) : undefined;
      },
      // 事件回调里要能继续调用 vscode API，所以订阅时记住 owner，触发时切回去。
      onDidChangeActiveTextEditor: (listener: (event: unknown) => void): Disposable =>
        activeEditorEmitter.event(ownedListener(listener)),
      onDidChangeTextEditorSelection: (listener: (event: unknown) => void): Disposable =>
        selectionEmitter.event(ownedListener(listener)),
      createTextEditorDecorationType: (options: unknown): unknown => createDecorationType(options),
      createOutputChannel: (name: string) => ({
        name,
        append: (value: string) => { active().messages.push(String(value)); },
        appendLine: (value: string) => { active().messages.push(String(value)); },
        show: () => undefined,
        dispose: () => undefined
      }),
      registerTreeDataProvider: (viewId: string, provider: TreeProvider): Disposable => registerTree(viewId, provider),
      createTreeView: (viewId: string, options: { treeDataProvider: TreeProvider }): { dispose(): void } => {
        const registration = registerTree(viewId, options.treeDataProvider);
        return { dispose: () => registration.dispose() };
      },
      createWebviewPanel: (viewType: string, title: string, showOptions: unknown, options: unknown): unknown =>
        createWebviewPanel(viewType, title, showOptions, options),
      showQuickPick: async (items: unknown, options?: { placeHolder?: string }): Promise<unknown> => {
        const list = await Promise.resolve(items);
        if (!Array.isArray(list)) return undefined;
        const normalized = list.map((item) => (typeof item === 'string'
          ? { label: item }
          : {
            label: String((item as { label?: unknown }).label ?? ''),
            description: textOf((item as { description?: unknown }).description),
            detail: textOf((item as { detail?: unknown }).detail)
          }));
        const index = await ask({ kind: 'quickPick', items: normalized, placeholder: options?.placeHolder });
        if (typeof index !== 'number' || index < 0 || index >= list.length) return undefined;
        return list[index];
      },
      showOpenDialog: async (options?: {
        canSelectFiles?: boolean;
        canSelectFolders?: boolean;
        canSelectMany?: boolean;
        defaultUri?: unknown;
        filters?: Record<string, string[]>;
      }): Promise<unknown> => {
        const result = await callMain('showOpenDialog', {
          canSelectFiles: options?.canSelectFiles !== false,
          canSelectFolders: options?.canSelectFolders === true,
          canSelectMany: options?.canSelectMany === true,
          defaultPath: pathFromUriOption(options?.defaultUri),
          filters: options?.filters
        }) as { canceled: boolean; filePaths: string[] };
        return result.canceled ? undefined : result.filePaths.map(fileUriOf);
      },
      showSaveDialog: async (options?: {
        defaultUri?: unknown;
        filters?: Record<string, string[]>;
      }): Promise<unknown> => {
        const result = await callMain('showSaveDialog', {
          defaultPath: pathFromUriOption(options?.defaultUri),
          filters: options?.filters
        }) as { canceled: boolean; filePath?: string };
        return result.canceled || !result.filePath ? undefined : fileUriOf(result.filePath);
      },
      showInputBox: async (options?: { prompt?: string; placeHolder?: string; value?: string; password?: boolean }): Promise<string | undefined> => {
        const result = await ask({
          kind: 'inputBox',
          prompt: options?.prompt,
          placeholder: options?.placeHolder,
          value: options?.value,
          password: options?.password === true
        });
        return typeof result === 'string' ? result : undefined;
      }
    },
    workspace: {
      workspaceFolders: workspaceRoot
        ? [{ uri: { scheme: 'file', fsPath: workspaceRoot, path: workspaceRoot }, name: path.basename(workspaceRoot), index: 0 }]
        : undefined,
      rootPath: workspaceRoot,
      getConfiguration: (section?: string) => ({
        // 取值顺序：用户写过的值 → 清单默认值 → 调用方给的 fallback。
        get: <T>(key: string, fallback?: T): T | undefined => {
          const extension = active();
          const full = section ? `${section}.${key}` : key;
          const stored = extension.configurationValues[full];
          if (stored !== undefined) return stored as T;
          const value = extension.configuration[full];
          return value === undefined ? fallback : value as T;
        },
        has: (key: string): boolean => {
          const extension = active();
          const full = section ? `${section}.${key}` : key;
          return extension.configurationValues[full] !== undefined || extension.configuration[full] !== undefined;
        },
        update: async (key: string, value: unknown): Promise<void> => {
          const extension = active();
          const full = section ? `${section}.${key}` : key;
          extension.configurationValues = { ...extension.configurationValues, [full]: value };
          writeState(extension.configPath, extension.configurationValues);
          // 与 VS Code 一致：写入后广播配置变更，扩展据此重新生成资源
          // （One Dark Pro 就是靠这个事件重写主题文件的）。
          configurationEmitter.fire({
            affectsConfiguration: (target?: string) => affectsConfiguration([full], target)
          });
        },
        inspect: () => undefined
      }),
      findFiles: async (include: unknown, exclude: unknown, maxResults: unknown): Promise<unknown[]> =>
        findFiles(include, exclude, maxResults),
      // 只读打开：不接管编辑器 buffer，扩展拿到的是一份快照。
      openTextDocument: async (target: unknown): Promise<unknown> => {
        const value = typeof target === 'string'
          ? (target.startsWith('file://') ? target : `file://${target}`)
          : uriOf(target);
        const filePath = value ? filePathFromUri(value) : undefined;
        if (!value || !filePath) throw new Error('无效的文档路径');
        const text = await readFileAsync(filePath, 'utf8');
        // 打开过的文档要能被 textDocuments / applyEdit 复用，登记同一份快照。
        return createDocument(rememberDocument(value, text));
      },
      applyEdit: applyWorkspaceEdit,
      get textDocuments(): unknown[] {
        return [...openDocuments.values()].map((document) => createDocument(document));
      },
      createFileSystemWatcher: (globPattern: unknown): unknown => createFileSystemWatcher(globPattern),
      // 订阅时用 ownedListener 捕获归属扩展：事件由主进程触发，那时 current 是空的。
      onDidChangeConfiguration: (listener: (event: unknown) => void): Disposable =>
        configurationEmitter.event(ownedListener(listener)),
      onDidSaveTextDocument: (listener: (document: unknown) => void): Disposable =>
        documentSavedEmitter.event(ownedListener(listener)),
      onWillSaveTextDocument: (listener: (event: unknown) => void): Disposable =>
        documentWillSaveEmitter.event(ownedListener(listener)),
      onDidChangeTextDocument: (listener: (event: unknown) => void): Disposable =>
        documentChangeEmitter.event(ownedListener(listener)),
      onDidOpenTextDocument: (listener: (event: unknown) => void): Disposable =>
        documentOpenEmitter.event(ownedListener(listener)),
      // 扩展本身就以用户权限运行；workspace.fs 只是把同一能力做成标准 API，不额外承诺沙箱。
      fs: {
        readFile: async (uri: unknown): Promise<Uint8Array> => new Uint8Array(await readFileAsync(toFsPath(uri))),
        writeFile: async (uri: unknown, content: unknown): Promise<void> => {
          const file = toFsPath(uri);
          // 与 VS Code 的文件系统语义一致：目标目录不存在时自动创建。
          await mkdirAsync(path.dirname(file), { recursive: true });
          await writeFileAsync(file, Buffer.from(content as Uint8Array));
        },
        readDirectory: async (uri: unknown): Promise<Array<[string, number]>> => {
          const entries = await readdirAsync(toFsPath(uri), { withFileTypes: true });
          // FileType: File=1, Directory=2
          return entries.map((entry) => [entry.name, entry.isDirectory() ? 2 : 1]);
        },
        stat: async (uri: unknown): Promise<{ type: number; ctime: number; mtime: number; size: number }> => {
          const value = await statAsync(toFsPath(uri));
          return { type: value.isDirectory() ? 2 : 1, ctime: value.ctimeMs, mtime: value.mtimeMs, size: value.size };
        },
        createDirectory: async (uri: unknown): Promise<void> => {
          await mkdirAsync(toFsPath(uri), { recursive: true });
        },
        delete: async (uri: unknown, options?: { recursive?: boolean }): Promise<void> => {
          const target = toFsPath(uri);
          if (options?.recursive) await rmAsync(target, { recursive: true, force: true });
          else await unlinkAsync(target);
        },
        rename: async (from: unknown, to: unknown): Promise<void> => {
          await renameAsync(toFsPath(from), toFsPath(to));
        },
        copy: async (from: unknown, to: unknown, options?: { overwrite?: boolean }): Promise<void> => {
          await copyFileAsync(toFsPath(from), toFsPath(to), options?.overwrite === false ? 1 : 0);
        }
      }
    },
    languages: {
      registerCompletionItemProvider: (
        selector: unknown,
        provider: Record<string, (...args: unknown[]) => unknown>
      ): Disposable => registerLanguage('completion', selector, provider),
      registerHoverProvider: (
        selector: unknown,
        provider: Record<string, (...args: unknown[]) => unknown>
      ): Disposable => registerLanguage('hover', selector, provider),
      registerDefinitionProvider: (
        selector: unknown,
        provider: Record<string, (...args: unknown[]) => unknown>
      ): Disposable => registerLanguage('definition', selector, provider),
      registerCodeLensProvider: (
        selector: unknown,
        provider: Record<string, (...args: unknown[]) => unknown>
      ): Disposable => registerLanguage('codeLens', selector, provider),
      registerDocumentFormattingEditProvider: (
        selector: unknown,
        provider: Record<string, (...args: unknown[]) => unknown>
      ): Disposable => registerLanguage('formatting', selector, provider),
      createDiagnosticCollection: (name: string): unknown => createDiagnosticCollection(name)
    },
    debug: {
      registerDebugAdapterDescriptorFactory,
      startDebugging,
      stopDebugging,
      get activeDebugSession(): unknown {
        return activeDebugSession;
      },
      get activeDebugConsole(): unknown {
        return undefined;
      },
      onDidStartDebugSession: (listener: (session: unknown) => void): Disposable =>
        debugStartEmitter.event(ownedListener(listener)),
      onDidTerminateDebugSession: (listener: (session: unknown) => void): Disposable =>
        debugTerminateEmitter.event(ownedListener(listener))
    },
    tasks: {
      registerTaskProvider,
      fetchTasks,
      executeTask,
      onDidStartTask: (listener: (event: unknown) => void): Disposable =>
        taskStartEmitter.event(ownedListener(listener)),
      onDidEndTask: (listener: (event: unknown) => void): Disposable =>
        taskEndEmitter.event(ownedListener(listener)),
      onDidEndTaskProcess: (listener: (event: unknown) => void): Disposable =>
        taskEndProcessEmitter.event(ownedListener(listener))
    },
    env: {
      appName: 'AgentAtlas',
      language: 'zh-cn',
      machineId: 'local',
      sessionId: 'local',
      // 只允许 http/https/mailto；实际校验在主进程再做一遍。
      openExternal: async (uri: unknown): Promise<boolean> => {
        const target = uriOf(uri);
        return target ? await callMain('openExternal', { url: target }) as boolean : false;
      }
    },
    Uri: {
      file: (value: string) => ({ scheme: 'file', fsPath: value, path: value, toString: () => `file://${value}` }),
      parse: (value: string) => ({ scheme: 'file', fsPath: value, path: value, toString: () => value })
    },
    extensions: {
      all: [],
      getExtension: () => undefined
    },
    EventEmitter,
    Disposable,
    TreeItem,
    TreeItemCollapsibleState,
    Position,
    Range,
    Location,
    Hover,
    MarkdownString,
    CompletionItem,
    CompletionItemKind,
    Diagnostic,
    CodeLens,
    StatusBarAlignment: { Left: 1, Right: 2 },
    ViewColumn: { Active: -1, One: 1, Two: 2 },
    ConfigurationTarget: { Global: 1, Workspace: 2 },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
    TextDocumentSaveReason: { Manual: 1, AfterDelay: 2, FocusOut: 3 },
    WorkspaceEdit,
    TextEdit,
    DebugSession,
    Task,
    ShellExecution,
    ProcessExecution,
    TaskScope: { Global: 1, Workspace: 2 },
    TaskGroup: {
      Clean: { id: 'clean' },
      Build: { id: 'build' },
      Rebuild: { id: 'rebuild' },
      Test: { id: 'test' }
    }
  };
}

// 让扩展里的 require('vscode') 拿到外壳：劫持 Module._load，只拦这一个模块名。
function installShim(workspaceRoot: string | undefined): void {
  workspaceRootPath = workspaceRoot;
  if (shimInstalled) return;
  shimInstalled = true;
  const shim = createShim(workspaceRoot);
  const load = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
  (Module as unknown as { _load: unknown })._load = function patched(request: string, parent: unknown, isMain: boolean): unknown {
    if (request === 'vscode') return shim;
    return load.call(this, request, parent, isMain);
  };
}

function insideRoot(root: string, target: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative.length > 0 && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function createContext(extension: ActiveExtension): unknown {
  let state = readState(extension.storagePath);
  const globalState = {
    get: <T>(key: string, fallback?: T): T | undefined => (key in state ? state[key] as T : fallback),
    update: async (key: string, value: unknown): Promise<void> => {
      state = { ...state, [key]: value };
      writeState(extension.storagePath, state);
    },
    keys: (): string[] => Object.keys(state),
    setKeysForSync: () => undefined
  };
  return {
    subscriptions: [] as Disposable[],
    extensionPath: extension.path,
    extensionUri: { scheme: 'file', fsPath: extension.path, path: extension.path },
    globalStoragePath: extension.storagePath,
    globalState,
    workspaceState: globalState,
    asAbsolutePath: (relative: string): string => path.join(extension.path, relative)
  };
}

async function activate(request: HostRequest): Promise<{ commands: string[]; messages: string[] }> {
  if (!request.extensionId || !request.extensionPath || !request.main) throw new Error('缺少扩展入口信息');
  installShim(request.workspaceRoot);

  const existing = extensions.get(request.extensionId);
  if (existing) return { commands: [...existing.commands], messages: existing.messages };

  const mainPath = path.join(request.extensionPath, request.main);
  if (!insideRoot(request.extensionPath, mainPath)) throw new Error('扩展入口必须位于扩展目录内');

  const extension: ActiveExtension = {
    id: request.extensionId,
    path: request.extensionPath,
    commands: new Set(),
    items: new Map(),
    configuration: request.configuration ?? {},
    configurationValues: readState(request.configPath),
    configPath: request.configPath,
    storagePath: request.storagePath,
    messages: []
  };
  extensions.set(extension.id, extension);
  current = extension;

  try {
    const loaded = require(mainPath) as { activate?: (context: unknown) => unknown };
    const activateExtension = loaded.activate;
    if (typeof activateExtension !== 'function') throw new Error('扩展没有导出 activate()');
    await extensionContext.run(extension, () => activateExtension(createContext(extension)));
  } catch (error) {
    // 激活失败要能重试：清掉半成品状态，避免下次被当成已激活。
    extensions.delete(extension.id);
    throw error;
  } finally {
    current = undefined;
  }

  return { commands: [...extension.commands], messages: extension.messages };
}

// 返回命令所属扩展：主进程据此决定刷新哪份声明式资源（动态主题）。
async function run(request: HostRequest): Promise<{ messages: string[]; extensionId: string }> {
  const entry = handlers.get(request.command ?? '');
  if (!entry) throw new Error(`命令未注册：${request.command}`);
  const previous = current;
  current = entry.owner;
  try {
    await extensionContext.run(entry.owner, () => entry.run(...(request.args ?? [])));
    return { messages: entry.owner.messages, extensionId: entry.owner.id };
  } finally {
    current = previous;
  }
}

// 按「索引路径」取树节点：IPC 只能传纯数据，用 handle 定位比传对象可靠。
async function readTree(request: HostRequest): Promise<{ viewId: string; nodes: unknown[] }> {
  const viewId = request.viewId ?? '';
  const entry = trees.get(viewId);
  if (!entry) throw new Error(`视图未注册：${viewId}`);

  const handle = request.handle ?? [];
  let element: unknown;
  for (const index of handle) {
    const children = (await entry.provider.getChildren(element)) ?? [];
    if (index < 0 || index >= children.length) throw new Error('树节点已失效，请刷新');
    element = children[index];
  }

  const children = (await entry.provider.getChildren(element)) ?? [];
  const nodes = [];
  for (let index = 0; index < children.length; index += 1) {
    const item = await entry.provider.getTreeItem(children[index]) as {
      label?: unknown;
      description?: unknown;
      tooltip?: unknown;
      collapsibleState?: unknown;
      command?: { command?: unknown };
    };
    nodes.push({
      handle: [...handle, index],
      label: labelOf(item.label),
      description: typeof item.description === 'string' ? item.description : undefined,
      tooltip: typeof item.tooltip === 'string' ? item.tooltip : undefined,
      collapsible: item.collapsibleState === TreeItemCollapsibleState.Collapsed
        || item.collapsibleState === TreeItemCollapsibleState.Expanded,
      command: typeof item.command?.command === 'string' ? item.command.command : undefined
    });
  }
  return { viewId, nodes };
}

// TreeItem.label 允许字符串或 { label }，统一取字符串，其余丢弃。
function labelOf(value: unknown): string {
  if (typeof value === 'string') return value.slice(0, 500);
  if (value && typeof value === 'object' && typeof (value as { label?: unknown }).label === 'string') {
    return ((value as { label: string }).label).slice(0, 500);
  }
  return '';
}

function createEditorProxy(state: ActiveEditorState): unknown {
  const position = new Position(Math.max(0, state.selection.line - 1), Math.max(0, state.selection.column - 1));
  return {
    document: createDocument(state),
    selection: { anchor: position, active: position, start: position, end: position, isEmpty: true, isSingleLine: true },
    selections: [],
    viewColumn: 1,
    visibleRanges: [],
    options: {},
    setDecorations: (type: unknown, ranges: unknown): void => {
      const owner = active();
      const decoration = type as { key?: string; options?: ExtensionDecorationOptions };
      if (!decoration?.key) return;
      const uris = decorationUris.get(decoration.key) ?? new Set<string>();
      uris.add(state.uri);
      decorationUris.set(decoration.key, uris);
      emit({
        type: 'decorations',
        extensionId: owner.id,
        uri: state.uri,
        typeId: decoration.key,
        options: decoration.options ?? {},
        ranges: normalizeDecorationRanges(ranges)
      });
    },
    // 扩展改当前文档：收集编辑后走同一条 applyEdit 链路，撤销栈里是一步。
    edit: async (callback: unknown): Promise<boolean> => {
      if (typeof callback !== 'function') return false;
      const edits: unknown[] = [];
      const builder = {
        replace: (range: EditRange, newText: string): void => { edits.push(TextEdit.replace(range, newText)); },
        insert: (position: EditPoint, newText: string): void => { edits.push(TextEdit.insert(position, newText)); },
        delete: (range: EditRange): void => { edits.push(TextEdit.delete(range)); },
        setEndOfLine: (): void => undefined
      };
      if (callback(builder) === false) return false;
      const workspaceEdit = new WorkspaceEdit();
      workspaceEdit.set(state.uri, edits);
      return applyWorkspaceEdit(workspaceEdit);
    },
    revealRange: (): void => undefined,
    show: (): void => undefined,
    hide: (): void => undefined
  };
}

function createDecorationType(options: unknown): unknown {
  const owner = active();
  const key = `${owner.id}:decoration:${nextDecorationKey++}`;
  return {
    key,
    options: normalizeDecorationOptions(options),
    dispose: (): void => {
      for (const uri of decorationUris.get(key) ?? []) {
        emit({ type: 'decorations', extensionId: owner.id, uri, typeId: key, options: {}, ranges: [] });
      }
      decorationUris.delete(key);
    }
  };
}

// 工作区文件枚举：只做「相对路径 + glob」这一件事，不读文件内容。
async function findFiles(include: unknown, exclude: unknown, maxResults: unknown): Promise<unknown[]> {
  const root = workspaceRootPath;
  if (!root) return [];

  const includePattern = patternOf(include) ?? '**/*';
  const excludePattern = patternOf(exclude) ?? '';
  const includeRegExp = globToRegExp(includePattern);
  const excludeRegExps = excludePattern.split(',').map((item) => item.trim()).filter(Boolean).map(globToRegExp);
  const limit = typeof maxResults === 'number' && maxResults > 0 ? Math.min(maxResults, 5000) : 2000;
  const results: unknown[] = [];

  const walk = async (dir: string, depth: number): Promise<void> => {
    if (results.length >= limit || depth > 24) return;
    let entries;
    try {
      entries = await readdirAsync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= limit) return;
      // 依赖目录与 .git 永远跳过：递归进去只会拖慢搜索。
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      const relative = toPosixPath(path.relative(root, full));
      if (excludeRegExps.some((regExp) => regExp.test(relative))) continue;
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (includeRegExp.test(relative)) results.push(fileUriOf(full));
    }
  };

  await walk(root, 0);
  return results;
}

function patternOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && typeof (value as { pattern?: unknown }).pattern === 'string') {
    return (value as { pattern: string }).pattern;
  }
  return undefined;
}

function ensureRootWatcher(): void {
  const root = workspaceRootPath;
  if (rootWatcher || !root) return;
  try {
    rootWatcher = watchFs(root, { recursive: true }, (eventType, filename) => {
      if (!filename) return;
      const relative = toPosixPath(String(filename));
      if (relative.split('/').some((part) => part === 'node_modules' || part === '.git')) return;
      scheduleWatch(root, relative, eventType);
    });
  } catch {
    // 平台不支持递归监听时退化为「没有 watcher」，不影响其它能力。
    rootWatcher = undefined;
  }
}

function scheduleWatch(root: string, relative: string, eventType: string): void {
  const existing = pendingWatch.get(relative);
  if (existing) clearTimeout(existing);
  // 保存常常连发多个事件，合并成一次再判断文件是否还在。
  pendingWatch.set(relative, setTimeout(() => {
    pendingWatch.delete(relative);
    void resolveWatch(root, relative, eventType);
  }, 60));
}

async function resolveWatch(root: string, relative: string, eventType: string): Promise<void> {
  const full = path.join(root, relative);
  const exists = await statAsync(full).then(() => true).catch(() => false);

  if (exists) {
    const created = !knownWatchPaths.has(relative);
    knownWatchPaths.add(relative);
    fireWatchers(created ? 'create' : 'change', relative, full);
    return;
  }
  // 不存在的路径只在「之前见过」时才算删除，避免重复 delete 事件。
  if (knownWatchPaths.delete(relative)) fireWatchers('delete', relative, full);
}

function fireWatchers(kind: 'create' | 'change' | 'delete', relative: string, full: string): void {
  for (const watcher of fileWatchers) {
    if (!watcher.pattern.test(relative)) continue;
    const previous = current;
    current = watcher.owner;
    try {
      for (const listener of watcher[kind]) {
        try {
          listener(fileUriOf(full));
        } catch {
          // 单个监听器失败不影响其它扩展。
        }
      }
    } finally {
      current = previous;
    }
  }
}

function createFileSystemWatcher(globPattern: unknown): unknown {
  const owner = active();
  const watcher: FileWatcher = {
    owner,
    pattern: globToRegExp(patternOf(globPattern) ?? '**/*'),
    create: new Set(),
    change: new Set(),
    delete: new Set()
  };
  fileWatchers.add(watcher);
  ensureRootWatcher();

  const subscribe = (listeners: Set<(uri: unknown) => void>) =>
    (listener: (uri: unknown) => void): Disposable => {
      listeners.add(listener);
      return new Disposable(() => listeners.delete(listener));
    };

  return {
    onDidCreate: subscribe(watcher.create),
    onDidChange: subscribe(watcher.change),
    onDidDelete: subscribe(watcher.delete),
    dispose: (): void => {
      fileWatchers.delete(watcher);
      if (fileWatchers.size === 0) {
        rootWatcher?.close();
        rootWatcher = undefined;
      }
    }
  };
}

function callMain(method: string, args: Record<string, unknown>): Promise<unknown> {
  const callId = nextMainCallId++;
  return new Promise((resolve, reject) => {
    pendingMainCalls.set(callId, { resolve, reject });
    send({ type: 'mainCall', callId, method, args });
  });
}

interface TerminalHandle {
  readonly name: string;
  sendText(text: string, shouldExecute?: boolean): void;
  show(): void;
  hide(): void;
  dispose(): void;
  onDidClose(listener: (code: number | undefined) => void): Disposable;
  readonly exitStatus: { code: number | undefined } | undefined;
}

// Terminal 是同步返回的句柄，真正的 PTY 由主进程异步建好。
function createTerminal(options?: unknown): TerminalHandle {
  const owner = active();
  const settings = normalizeTerminalOptions(options, workspaceRootPath);
  const ready = callMain('extensionTerminal.create', {
    name: settings.name,
    cwd: settings.cwd
  }).then((result) => (result as { id: string }).id);

  const withId = (run: (id: string) => void): void => {
    void ready.then(run).catch(() => undefined);
  };

  const state: HostTerminal = {
    owner,
    proxy: undefined,
    ready,
    closeEmitter: new EventEmitter<number | undefined>(),
    closed: false,
    exitCode: undefined
  };

  const terminal = {
    name: settings.name,
    creationOptions: { name: settings.name, cwd: settings.cwd },
    processId: Promise.resolve(undefined),
    state: { isInteractedWith: false },
    get exitStatus(): { code: number | undefined } | undefined {
      return state.exitCode === undefined ? undefined : { code: state.exitCode };
    },
    sendText: (text: unknown, shouldExecute = true): void => {
      const data = typeof text === 'string' ? text : '';
      withId((id) => void callMain('extensionTerminal.write', {
        id,
        data: shouldExecute === false ? data : `${data}\r`
      }));
    },
    show: (): void => withId((id) => void callMain('extensionTerminal.show', { id })),
    // 隐藏只是不聚焦；终端仍留在列表里，和 VS Code 的语义一致。
    hide: (): void => undefined,
    dispose: (): void => withId((id) => {
      void callMain('extensionTerminal.dispose', { id });
      // 正常由主进程的 terminalExit 触发 onDidClose；PTY 没回事件时兜底关闭。
      setTimeout(() => closeTerminal(id, undefined), 500);
    }),
    onDidClose: (listener: (code: number | undefined) => void): Disposable =>
      state.closeEmitter.event(ownedListener(listener))
  };

  state.proxy = terminal;
  void ready.then((id) => hostTerminals.set(id, state)).catch(() => undefined);
  return terminal;
}

function closeTerminal(id: string, code: number | undefined): void {
  const terminal = hostTerminals.get(id);
  if (!terminal || terminal.closed) return;
  terminal.closed = true;
  terminal.exitCode = code;
  hostTerminals.delete(id);
  terminal.closeEmitter.fire(code);
}

// 编辑落到渲染层的缓冲区；成功时把新全文写回快照并发变更事件。
async function applyWorkspaceEdit(value: unknown): Promise<boolean> {
  const entries = value instanceof WorkspaceEdit ? value.entries() : [];
  if (entries.length === 0) return true;

  let applied = true;
  for (const [uri, edits] of entries) {
    const normalized = normalizeEdits(edits);
    if (normalized.length === 0) continue;
    const result = await ask({ kind: 'applyEdit', uri, edits: normalized });
    if (typeof result !== 'string') {
      applied = false;
      continue;
    }
    const document = rememberDocument(uri, result);
    documentChangeEmitter.fire({
      document: createDocument(document),
      contentChanges: normalized.map((edit) => ({
        range: new Range(
          new Position(edit.line - 1, edit.column - 1),
          new Position(edit.endLine - 1, edit.endColumn - 1)
        ),
        text: edit.newText
      }))
    });
  }
  return applied;
}

// 渲染层给的是本机路径，扩展给的是 file:// URI；快照统一按后者存，避免同一文件两份。
function normalizeDocumentUri(uri: string): string {
  return uri.startsWith('file://') ? uri : `file://${uri}`;
}

function rememberDocument(rawUri: string, text: string): { uri: string; languageId: string; text: string } {
  const uri = normalizeDocumentUri(rawUri);
  const existing = openDocuments.get(uri);
  const document = {
    uri,
    languageId: existing?.languageId ?? languageIdForPath(filePathFromUri(uri) ?? uri),
    text
  };
  openDocuments.set(uri, document);
  if (!existing) documentOpenEmitter.fire(createDocument(document));
  return document;
}

function registerDebugAdapterDescriptorFactory(type: unknown, factory: unknown): Disposable {
  const owner = active();
  const key = String(type ?? '').slice(0, 100);
  const entry: DebugFactoryEntry = {
    owner,
    factory: (factory && typeof factory === 'object' ? factory : {}) as DebugFactoryEntry['factory']
  };
  debugFactories.set(key, entry);
  return new Disposable(() => {
    if (debugFactories.get(key) === entry) debugFactories.delete(key);
  });
}

async function startDebugging(_folder: unknown, config: unknown): Promise<boolean> {
  const configuration = (config && typeof config === 'object' ? config : {}) as Record<string, unknown>;
  const type = typeof configuration.type === 'string' ? configuration.type : '';
  const entry = debugFactories.get(type);
  if (!entry) throw new Error(`没有为 ${type} 注册调试适配器`);
  const name = typeof configuration.name === 'string' && configuration.name ? configuration.name : type;

  const previous = current;
  current = entry.owner;
  let descriptor: unknown;
  try {
    descriptor = await Promise.resolve(
      entry.factory.createDebugAdapterDescriptor?.({ id: 'pending', type, name, configuration }, undefined)
    );
  } finally {
    current = previous;
  }

  const adapter = adapterCommandOf(descriptor);
  if (!adapter) throw new Error('调试适配器描述无效');

  const started = await callMain('debugStart', {
    type,
    name,
    request: configuration.request === 'attach' ? 'attach' : 'launch',
    configuration,
    adapter,
    cwd: workspaceRootPath
  }) as { id: string };

  const session = new DebugSession(started.id, type, name, configuration);
  activeDebugSession = session;
  debugStartEmitter.fire(session);
  return true;
}

async function stopDebugging(session: unknown): Promise<void> {
  const id = (session as { id?: unknown } | undefined)?.id ?? activeDebugSession?.id;
  if (typeof id !== 'string') return;
  await callMain('debugStop', { sessionId: id });
}

// 描述符允许三种写法：命令字符串、`{command,args}`、`{type:'executable',command,args}`。
function adapterCommandOf(value: unknown): { command: string; args: string[] } | undefined {
  if (typeof value === 'string' && value.trim()) return { command: value, args: [] };
  if (!value || typeof value !== 'object') return undefined;
  const descriptor = value as { command?: unknown; args?: unknown; executable?: { command?: unknown; args?: unknown } };
  const source = descriptor.executable && typeof descriptor.executable === 'object' ? descriptor.executable : descriptor;
  if (typeof source.command !== 'string' || !source.command.trim()) return undefined;
  return {
    command: source.command,
    args: Array.isArray(source.args) ? source.args.filter((item): item is string => typeof item === 'string') : []
  };
}

function registerTaskProvider(type: unknown, provider: unknown): Disposable {
  const owner = active();
  const key = `${owner.id}:${String(type ?? '').slice(0, 100)}`;
  const entry: TaskProviderEntry = {
    owner,
    provider: (provider && typeof provider === 'object' ? provider : {}) as TaskProviderEntry['provider']
  };
  taskProviders.set(key, entry);
  return new Disposable(() => {
    if (taskProviders.get(key) === entry) taskProviders.delete(key);
  });
}

// 收集任务：单个 provider 报错只丢它自己的任务，不影响其它来源。
async function fetchTasks(filter?: unknown): Promise<unknown[]> {
  const type = typeof filter === 'string' ? filter : undefined;
  const tasks: unknown[] = [];
  for (const [key, entry] of taskProviders) {
    if (type && !key.endsWith(`:${type}`)) continue;
    const provide = entry.provider.provideTasks;
    if (typeof provide !== 'function') continue;
    const previous = current;
    current = entry.owner;
    try {
      const provided = await Promise.resolve(provide());
      if (Array.isArray(provided)) tasks.push(...provided.slice(0, 100));
    } catch {
      // 提供者自己的错误不冒泡到调用方。
    } finally {
      current = previous;
    }
  }
  return tasks;
}

// 执行任务 = 建一个终端并把命令行发进去；退出码由终端关闭事件带回来。
async function executeTask(value: unknown): Promise<unknown> {
  const commandLine = taskCommandLine(value);
  if (!commandLine) throw new Error('任务没有可执行的命令');
  const terminal = createTerminal({ name: taskName(value) });
  const execution = { task: value, startTime: Date.now() };
  terminal.show();
  terminal.sendText(commandLine);
  taskStartEmitter.fire({ execution });
  terminal.onDidClose((code) => {
    taskEndProcessEmitter.fire({ execution, exitCode: code ?? 0 });
    taskEndEmitter.fire({ execution });
  });
  return value;
}

function pathFromUriOption(value: unknown): string | undefined {
  const uri = typeof value === 'string' ? value : uriOf(value);
  return uri ? filePathFromUri(uri) : undefined;
}

function fileUriOf(file: string): unknown {
  return { scheme: 'file', fsPath: file, path: file, toString: () => `file://${file}` };
}

function toFsPath(uri: unknown): string {
  const value = uriOf(uri);
  const target = value ? filePathFromUri(value) : undefined;
  if (!target) throw new Error('无效的文件 URI');
  return target;
}

function offsetAt(lines: string[], position: Position): number {  let offset = 0;
  for (let index = 0; index < Math.min(position.line, lines.length); index += 1) {
    offset += (lines[index] ?? '').length + 1;
  }
  return offset + Math.max(0, position.character);
}

// 扩展拿到的 TextDocument 只覆盖语言 provider 真正会用的读操作。
function createDocument(source: { uri?: string; languageId?: string; text?: string }): unknown {
  const text = source.text ?? '';
  const lines = text.split('\n');
  const uri = source.uri ?? '';
  return {
    uri,
    fileName: uri,
    languageId: source.languageId ?? 'plaintext',
    version: 1,
    isDirty: false,
    isUntitled: false,
    isClosed: false,
    lineCount: lines.length,
    getText: (range?: Range): string => {
      if (!range) return text;
      const start = offsetAt(lines, range.start);
      const end = offsetAt(lines, range.end);
      return text.slice(start, Math.max(start, end));
    },
    lineAt: (value: number | Position) => {
      const line = typeof value === 'number' ? value : value.line;
      const index = Math.max(0, Math.min(line, lines.length - 1));
      const content = lines[index] ?? '';
      return {
        lineNumber: index,
        text: content,
        range: new Range(new Position(index, 0), new Position(index, content.length)),
        firstNonWhitespaceCharacterIndex: content.search(/\S|$/),
        isEmptyOrWhitespace: content.trim().length === 0
      };
    },
    offsetAt: (position: Position): number => offsetAt(lines, position),
    positionAt: (offset: number): Position => {
      let remaining = Math.max(0, offset);
      for (let index = 0; index < lines.length; index += 1) {
        const length = (lines[index] ?? '').length;
        if (remaining <= length) return new Position(index, remaining);
        remaining -= length + 1;
      }
      return new Position(Math.max(0, lines.length - 1), 0);
    },
    getWordRangeAtPosition: () => undefined,
    validateRange: (range: Range): Range => range,
    validatePosition: (position: Position): Position => position
  };
}

async function language(request: HostRequest): Promise<ExtensionLanguageResult> {
  const feature = request.feature;
  if (!feature) throw new Error('缺少语言能力类型');

  const languageId = request.languageId ?? '';
  const document = createDocument(request);
  const position = new Position((request.position?.line ?? 1) - 1, (request.position?.column ?? 1) - 1);
  const token = { isCancellationRequested: false, onCancellationRequested: () => new Disposable() };
  const result: ExtensionLanguageResult = { completions: [], definitions: [] };

  for (const entry of languageProviders[feature]) {
    if (!entry.languages.includes(languageId) && !entry.languages.includes('*')) continue;
    const previous = current;
    current = entry.owner;
    try {
      if (feature === 'completion') {
        const value = await entry.provider.provideCompletionItems?.(document, position, token, { triggerKind: 0 });
        result.completions.push(...normalizeCompletions(value));
      } else if (feature === 'hover') {
        result.hover ??= normalizeHover(await entry.provider.provideHover?.(document, position, token));
      } else {
        const value = await entry.provider.provideDefinition?.(document, position, token);
        result.definitions.push(...normalizeDefinitions(value));
      }
    } catch {
      // 单个扩展的 provider 抛错不影响其它扩展，也不把宿主带崩。
    } finally {
      current = previous;
    }
  }

  return result;
}

// 用户输入：更新快照并触发 onDidChangeTextDocument（扩展自己的编辑走 applyEdit，不走这里）。
async function applyDocumentChange(request: HostRequest): Promise<{ ok: boolean }> {
  const uri = request.uri;
  if (!uri || typeof request.text !== 'string') return { ok: false };
  const document = rememberDocument(uri, request.text);
  documentChangeEmitter.fire({
    document: createDocument(document),
    contentChanges: (request.changes ?? []).map((change) => ({
      range: new Range(
        new Position(change.line - 1, change.column - 1),
        new Position(change.endLine - 1, change.endColumn - 1)
      ),
      text: change.newText
    }))
  });
  return { ok: true };
}

// 保存前：扩展拿到的 waitUntil 会被等到，格式化/修复类扩展靠它改正文。
// 超时是为了「扩展卡住不能拖住保存」：到点就按当前正文落盘，并记一条日志。
async function applyWillSave(request: HostRequest): Promise<{ ok: boolean }> {
  const uri = request.uri;
  if (!uri || typeof request.text !== 'string') return { ok: false };
  const document = rememberDocument(uri, request.text);

  const waits: Array<{ promise: Promise<unknown>; owner: ActiveExtension | undefined }> = [];
  documentWillSaveEmitter.fire({
    document: createDocument(document),
    reason: request.reason ?? 1,
    // 这里同步执行，current 还是发起订阅的那个扩展；异步续体要在同一上下文里跑。
    waitUntil: (thenable: unknown): void => {
      waits.push({ promise: Promise.resolve(thenable).catch(() => undefined), owner: current });
    }
  });
  if (waits.length === 0) return { ok: true };

  const previous = current;
  const timer = setTimeout(() => {
    console.error(`保存前钩子超过 ${WILL_SAVE_TIMEOUT_MS}ms，按当前正文继续保存`);
  }, WILL_SAVE_TIMEOUT_MS);
  try {
    await Promise.race([runWaitsByOwner(waits), delay(WILL_SAVE_TIMEOUT_MS)]);
  } finally {
    clearTimeout(timer);
    current = previous;
  }
  return { ok: true };
}

const WILL_SAVE_TIMEOUT_MS = 3000;

// 不同扩展的 waitUntil 各自在自己的上下文里跑：串行按 owner 分组，
// 避免「A 的异步续体里调用 API，却被当成 B」。
async function runWaitsByOwner(
  waits: Array<{ promise: Promise<unknown>; owner: ActiveExtension | undefined }>
): Promise<void> {
  const groups = new Map<ActiveExtension | undefined, Array<Promise<unknown>>>();
  for (const item of waits) {
    const list = groups.get(item.owner) ?? [];
    list.push(item.promise);
    groups.set(item.owner, list);
  }
  for (const [owner, promises] of groups) {
    current = owner;
    await Promise.all(promises);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

// 保存后：只通知，不改正文。
async function applyDocumentSaved(request: HostRequest): Promise<{ ok: boolean }> {
  const uri = request.uri;
  if (!uri || typeof request.text !== 'string') return { ok: false };
  documentSavedEmitter.fire(createDocument(rememberDocument(uri, request.text)));
  return { ok: true };
}

// 主进程写完 config.json 后的同步：换掉内存快照并广播变更。
// 落盘由主进程负责，这里不重复写；扩展没激活时回 ok:false —— 下次激活会读到同一份文件。
async function applyConfigurationChange(request: HostRequest): Promise<{ ok: boolean }> {
  const extension = request.extensionId ? extensions.get(request.extensionId) : undefined;
  if (!extension) return { ok: false };
  const previous = extension.configurationValues;
  const next = request.values ?? {};
  extension.configurationValues = { ...next };
  const changed = changedKeys(previous, next);
  // 监听器异常由 EventEmitter.fire 逐个兜住，这里不必再包一层。
  configurationEmitter.fire({ affectsConfiguration: (section?: string) => affectsConfiguration(changed, section) });
  return { ok: true };
}

// 本次真正变了的键。不做深度比较——配置值只允许标量，引用比较已经够用。
function changedKeys(previous: Record<string, unknown>, next: Record<string, unknown>): string[] {
  const changed: string[] = [];
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (previous[key] !== next[key]) changed.push(key);
  }
  return changed;
}

// 只更新光标：不重发整篇文本，也不触发「活动编辑器变了」。
async function updateSelection(request: HostRequest): Promise<{ ok: boolean }> {
  const position = request.position;
  if (!activeEditor || !position) return { ok: false };
  activeEditor = { ...activeEditor, selection: { line: position.line, column: position.column } };
  const editor = createEditorProxy(activeEditor) as { selection: unknown };
  selectionEmitter.fire({ textEditor: editor, selections: [editor.selection], kind: 1 });
  return { ok: true };
}

async function setActiveEditor(request: HostRequest): Promise<{ ok: true }> {
  const previousUri = activeEditor?.uri;
  activeEditor = request.state ?? undefined;
  if (activeEditor) rememberDocument(activeEditor.uri, activeEditor.text);
  // 只有换了文件才算「活动编辑器变更」；同一文件只更新光标不该反复通知。
  if (previousUri !== activeEditor?.uri) {
    activeEditorEmitter.fire(activeEditor ? createEditorProxy(activeEditor) : undefined);
  }
  return { ok: true };
}

async function readCodeLens(request: HostRequest): Promise<{ lenses: ExtensionCodeLens[] }> {
  const languageId = request.languageId ?? '';
  const document = createDocument(request);
  const token = { isCancellationRequested: false, onCancellationRequested: () => new Disposable() };
  const lenses: ExtensionCodeLens[] = [];

  for (const entry of languageProviders.codeLens) {
    if (!entry.languages.includes(languageId) && !entry.languages.includes('*')) continue;
    const previous = current;
    current = entry.owner;
    try {
      lenses.push(...normalizeCodeLenses(await entry.provider.provideCodeLenses?.(document, token)));
    } catch {
      // 同语言 provider：单个失败不影响其它扩展。
    } finally {
      current = previous;
    }
  }

  return { lenses };
}

// 格式化：VS Code 的语义是「胜出的那一个 provider 生效」，不是把多个格式化结果叠加。
async function formatDocument(request: HostRequest): Promise<{ edits: ExtensionTextEdit[] }> {
  const languageId = request.languageId ?? '';
  const document = createDocument(request);
  const options = { tabSize: request.tabSize ?? 2, insertSpaces: request.insertSpaces !== false };
  const token = { isCancellationRequested: false, onCancellationRequested: () => new Disposable() };

  for (const entry of languageProviders.formatting) {
    if (!entry.languages.includes(languageId) && !entry.languages.includes('*')) continue;
    const previous = current;
    current = entry.owner;
    try {
      const provided = await entry.provider.provideDocumentFormattingEdits?.(document, options, token);
      const edits = normalizeEdits(Array.isArray(provided) ? provided : []);
      if (edits.length > 0) return { edits };
    } catch {
      // 单个格式化器失败就试下一个，和「一个坏扩展不该让整条链路不可用」一致。
    } finally {
      current = previous;
    }
  }
  return { edits: [] };
}

// 扩展的异步代码抛错很常见（尤其是回调里的 API 调用）；记日志即可，不要拖垮整个宿主。
process.on('unhandledRejection', (reason) => {
  console.error('扩展宿主未处理的拒绝：', reason);
});

process.on('message', (raw: unknown) => {
  const message = raw as { type?: string; callId?: number; ok?: boolean; result?: unknown; error?: string };
  if (message.type === 'mainResult' && typeof message.callId === 'number') {
    const pending = pendingMainCalls.get(message.callId);
    if (pending) {
      pendingMainCalls.delete(message.callId);
      if (message.ok) pending.resolve(message.result);
      else pending.reject(new Error(message.error ?? '主进程调用失败'));
    }
    return;
  }

  const mainEvent = raw as {
    type?: string;
    event?: { kind?: string; id?: string; code?: number; sessionId?: string };
  };
  if (mainEvent.type === 'mainEvent' && mainEvent.event?.kind === 'debugEvent') {
    const ended = activeDebugSession;
    if (ended && ended.id === mainEvent.event.sessionId) {
      activeDebugSession = undefined;
      debugTerminateEmitter.fire(ended);
    }
    return;
  }
  if (mainEvent.type === 'mainEvent' && mainEvent.event?.kind === 'terminalExit' && typeof mainEvent.event.id === 'string') {
    closeTerminal(mainEvent.event.id, mainEvent.event.code);
    return;
  }

  const request = raw as HostRequest;
  const reply = (payload: Record<string, unknown>): void => {
    send({ id: request.id, ...payload });
  };

  const handle = request.kind === 'activate'
    ? activate(request)
    : request.kind === 'tree'
      ? readTree(request)
      : request.kind === 'language'
        ? language(request)
        : request.kind === 'codeLens'
          ? readCodeLens(request)
          : request.kind === 'format'
            ? formatDocument(request)
          : request.kind === 'activeEditor'
            ? setActiveEditor(request)
            : request.kind === 'selection'
              ? updateSelection(request)
              : request.kind === 'documentChanged'
                ? applyDocumentChange(request)
                : request.kind === 'willSave'
                  ? applyWillSave(request)
                  : request.kind === 'documentSaved'
                    ? applyDocumentSaved(request)
                    : request.kind === 'configurationChanged'
                      ? applyConfigurationChange(request)
                      : request.kind === 'webviewMessage'
                        ? deliverWebviewMessage(request)
                        : request.kind === 'webviewDispose'
                          ? disposeWebview(request)
                          : request.kind === 'respond'
                            ? respondRequest(request)
                            : run(request);
  void handle
    .then((result) => reply({ ok: true, result }))
    .catch((error: unknown) => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }));
});
