import path from 'node:path';
import { BrowserWindow, dialog, shell } from 'electron';
import type {
  ActiveEditorState,
  DocumentChangeNotice,
  DocumentSaveNotice,
  ExtensionTextEdit,
  DeclarativeBundle,
  DeclarativeTheme,
  ExtensionCodeLens,
  ExtensionHostEvent,
  ExtensionLanguageRequest,
  ExtensionLanguageResult,
  ExtensionRuntimeState,
  ExtensionTreeNode
} from '../../shared/protocol';
import { activationOrder } from './dependencies';
import { readDeclarativeBundle } from './manifest';
import {
  extensionPathFor,
  listBundles,
  listInstalled,
  packageDir,
  readInstalledEntries,
  updateBundle
} from './extension-store';
import { isExternalUrlAllowed } from '../external-url';
import {
  activateExtension,
  readExtensionTree,
  requestCodeLens,
  requestFormat,
  disposeWebviewPanel,
  requestLanguage,
  respondExtensionRequest,
  sendWebviewMessage,
  notifyDocumentChange,
  notifyDocumentSaved,
  notifyConfigurationChanged,
  notifyWillSave,
  syncActiveEditor,
  updateEditorSelection,
  runExtensionCommand,
  registerMainCallHandler,
  setHostEventListener
} from './host-supervisor';

// 扩展运行状态与宿主事件的唯一出口：
// 装没装看索引，能不能跑看这里；两者不能混成一个「已安装」徽标。
const states = new Map<string, ExtensionRuntimeState>();

setHostEventListener((event) => broadcast(event));
// 宿主只能通过这里触达主进程能力；窗口类能力都必须在主进程复核一遍。
registerMainCallHandler('showOpenDialog', showOpenDialog);
registerMainCallHandler('showSaveDialog', showSaveDialog);
registerMainCallHandler('openExternal', async (args) => {
  const url = typeof args.url === 'string' ? args.url : '';
  if (!isExternalUrlAllowed(url)) return false;
  await shell.openExternal(url);
  return true;
});

async function showOpenDialog(args: Record<string, unknown>): Promise<{ canceled: boolean; filePaths: string[] }> {
  const properties: Array<'openFile' | 'openDirectory' | 'multiSelections'> = [];
  if (args.canSelectFolders === true) properties.push('openDirectory');
  if (args.canSelectFiles !== false) properties.push('openFile');
  if (args.canSelectMany === true) properties.push('multiSelections');

  const result = await dialog.showOpenDialog({
    properties: properties.length > 0 ? properties : ['openFile'],
    defaultPath: typeof args.defaultPath === 'string' ? args.defaultPath : undefined,
    filters: toFilters(args.filters)
  });
  return { canceled: result.canceled, filePaths: result.filePaths };
}

async function showSaveDialog(args: Record<string, unknown>): Promise<{ canceled: boolean; filePath?: string }> {
  const result = await dialog.showSaveDialog({
    defaultPath: typeof args.defaultPath === 'string' ? args.defaultPath : undefined,
    filters: toFilters(args.filters)
  });
  return { canceled: result.canceled, filePath: result.filePath };
}

// 扩展传来的 filters 是 `{ 名称: ['.ts', '.tsx'] }`，Electron 要的是去掉点号的扩展名数组。
function toFilters(value: unknown): Array<{ name: string; extensions: string[] }> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const filters: Array<{ name: string; extensions: string[] }> = [];
  for (const [name, extensions] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(extensions)) continue;
    const clean = extensions
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.replace(/^\./, ''))
      .filter(Boolean)
      .slice(0, 20);
    if (clean.length > 0) filters.push({ name: name.slice(0, 50), extensions: clean });
  }
  return filters.length > 0 ? filters.slice(0, 20) : undefined;
}

function broadcast(event: ExtensionHostEvent): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('editor.extension.event', event);
  }
}

// 清单里的 default 就是扩展配置的初始值；用户改过的值由宿主写在 config.json。
function defaultConfiguration(bundle: DeclarativeBundle): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const item of bundle.configuration) {
    if (item.default !== undefined) values[item.key] = item.default;
  }
  return values;
}

export function listRuntimeStates(): ExtensionRuntimeState[] {
  return [...states.values()];
}

export function forgetRuntimeState(id: string): void {
  states.delete(id);
}

export async function activate(id: string, workspaceRoot?: string): Promise<ExtensionRuntimeState> {
  const record = (await listInstalled()).find((item) => item.id === id);
  if (!record) throw new Error('扩展未安装');
  const bundle = (await listBundles()).find((item) => item.id === id);
  if (!bundle?.mainEntry) {
    const state: ExtensionRuntimeState = { id, status: 'failed', commands: [], error: '该扩展没有可执行的 main 入口' };
    states.set(id, state);
    return state;
  }

  const existing = states.get(id);
  if (existing?.status === 'active' || existing?.status === 'activating') return existing;

  const bundles = await listBundles();
  const { order, missing } = activationOrder(id, Object.fromEntries(bundles.map((item) => [item.id, item])));
  if (missing.length > 0) {
    const state: ExtensionRuntimeState = {
      id,
      status: 'failed',
      commands: [],
      error: `缺少依赖：${missing.join(', ')}`
    };
    states.set(id, state);
    return state;
  }

  states.set(id, { id, status: 'activating', commands: [] });
  try {
    // 依赖先激活；失败不阻断本扩展（它可能只是可选的辅助能力），但会留在各自状态里。
    for (const dependency of order.filter((item) => item !== id)) {
      await activate(dependency, workspaceRoot).catch(() => undefined);
    }
    const result = await activateExtension({
      extensionId: id,
      extensionPath: extensionPathFor(record.id, record.version),
      main: bundle.mainEntry,
      workspaceRoot,
      // 扩展自己的持久化状态放在包目录内，卸载时一起删掉。
      storagePath: path.join(packageDir(record.id, record.version), 'storage.json'),
      configPath: path.join(packageDir(record.id, record.version), 'config.json'),
      configuration: defaultConfiguration(bundle)
    });
    const state: ExtensionRuntimeState = { id, status: 'active', commands: result.commands };
    states.set(id, state);
    return state;
  } catch (error) {
    const state: ExtensionRuntimeState = {
      id,
      status: 'failed',
      commands: [],
      error: error instanceof Error ? error.message : String(error)
    };
    states.set(id, state);
    return state;
  }
}

export async function runCommand(command: string): Promise<{ messages: string[] }> {
  const result = await runExtensionCommand({ command });
  // 动态主题：扩展可能在命令里改写主题文件（如 One Dark Pro 的 vivid/italic 开关）。
  // 这些写入是异步的，命令返回时未必落盘，用短轮询等到读出稳定内容为止。
  // 刷新失败不影响命令结果本身；没变化时 refreshThemes 不产生任何副作用。
  if (result.extensionId) {
    for (const delay of THEME_REFRESH_DELAYS_MS) {
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      if (await refreshThemes(result.extensionId).catch(() => false)) break;
    }
  }
  return { messages: result.messages };
}

const THEME_REFRESH_DELAYS_MS = [0, 200, 600];

/** 从磁盘重读该扩展的声明式资源；主题有变化就写回 bundle 并推给渲染层热应用。 */
async function refreshThemes(extensionId: string): Promise<boolean> {
  const record = (await listInstalled()).find((item) => item.id === extensionId);
  if (!record) return false;

  const fresh = readDeclarativeBundle(extensionId, await readInstalledEntries(record));
  const current = (await listBundles()).find((item) => item.id === extensionId);
  if (!current || sameThemeJson(current.themes, fresh.themes)) return false;

  await updateBundle(record, fresh);
  broadcast({ type: 'theme', extensionId, themes: fresh.themes });
  return true;
}

function sameThemeJson(left: DeclarativeTheme[], right: DeclarativeTheme[]): boolean {
  return left.length === right.length
    && left.every((theme, index) => theme.id === right[index].id && theme.json === right[index].json);
}

export async function readTree(viewId: string, handle: number[]): Promise<ExtensionTreeNode[]> {
  const result = await readExtensionTree({ viewId, handle });
  return result.nodes as ExtensionTreeNode[];
}

export async function language(payload: ExtensionLanguageRequest): Promise<ExtensionLanguageResult> {
  return requestLanguage(payload);
}

export async function codeLens(payload: {
  languageId: string;
  uri: string;
  text: string;
}): Promise<ExtensionCodeLens[]> {
  return requestCodeLens(payload);
}

export async function setActiveEditor(state: ActiveEditorState | null): Promise<void> {
  await syncActiveEditor(state);
}

export async function webviewMessage(panelId: string, message: unknown): Promise<{ ok: boolean }> {
  return sendWebviewMessage(panelId, message);
}

export async function disposeWebview(panelId: string): Promise<{ ok: boolean }> {
  return disposeWebviewPanel(panelId);
}

export async function respondRequest(requestId: string, result: unknown): Promise<{ ok: boolean }> {
  return respondExtensionRequest(requestId, result);
}

export async function updateSelection(uri: string, line: number, column: number): Promise<{ ok: boolean }> {
  return updateEditorSelection({ uri, line, column });
}

export async function documentChanged(notice: DocumentChangeNotice): Promise<{ ok: boolean }> {
  return notifyDocumentChange(notice);
}

export async function willSave(notice: DocumentSaveNotice): Promise<{ ok: boolean }> {
  return notifyWillSave(notice);
}

export async function documentSaved(notice: DocumentSaveNotice): Promise<{ ok: boolean }> {
  return notifyDocumentSaved(notice);
}

/** 用户改了扩展配置：宿主内存里的快照要跟着换，否则扩展仍在读旧值。 */
export async function configurationChanged(
  extensionId: string,
  values: Record<string, unknown>
): Promise<{ ok: boolean }> {
  return notifyConfigurationChanged({ extensionId, values });
}

export async function formatDocument(payload: {
  languageId: string;
  uri: string;
  text: string;
  tabSize: number;
  insertSpaces: boolean;
}): Promise<ExtensionTextEdit[]> {
  return requestFormat(payload);
}
