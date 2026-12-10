import { isLocaleId, PROTOCOL_VERSION } from '../../shared/protocol';
import type {
  ClipboardText,
  CopyEntryPathRequest,
  ExtensionInstallRequest,
  ExtensionSearchRequest,
  ExtensionSettingUpdateRequest,
  ExtensionConfigurationProperty,
  EntryRef,
  GitBlameRequest,
  GitCommitFileSidesRequest,
  GitCommitFilesRequest,
  GitCommitRequest,
  GitDiffRequest,
  GitFileDiffRequest,
  GitGraphRequest,
  GitLogRequest,
  GitPathsRequest,
  GitRevealRequest,
  GitRootRequest,
  GitShowRequest,
  GitWriteGrantRequest,
  Preferences,
  RenameEntryRequest,
  SearchRequest,
  TerminalCreateRequest,
  TerminalResizeRequest,
  TerminalWriteRequest,
  TransferEntryRequest
} from '../../shared/protocol';
import type { SaveRequest, WriteMeta } from '../../shared/document';

export function validateVersion(value: unknown): void {
  if (value !== PROTOCOL_VERSION) throw new Error('协议版本不匹配');
}

export function validateString(value: unknown, max = 4096): asserts value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) {
    throw new Error('字符串参数无效');
  }
}

export function validateObject(value: unknown): asserts value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('请求参数必须是对象');
  }
}

export function validateSaveRequest(value: unknown): asserts value is SaveRequest {
  validateObject(value);
  validateString(value.operationId, 128);
  validateString(value.documentId, 128);
  validateString(value.text, 50_000_000);
  validateObject(value.meta);
  validateWriteMeta(value.meta);
  validateObject(value.target);
  validateString(value.target.uri);
  validateString(value.target.grantId, 128);
  validateObject(value.target.expectedDisk);
  if (typeof value.target.expectedDisk.exists !== 'boolean') {
    throw new Error('目标磁盘状态无效');
  }
  if (typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 0) {
    throw new Error('文档版本无效');
  }
}

export function validateSearchRequest(value: unknown): asserts value is SearchRequest {
  validateObject(value);
  validateString(value.searchId, 128);
  validateString(value.rootUri);
  validateString(value.grantId, 128);
  validateObject(value.options);
  validateString(value.options.query, 4096);
  if (typeof value.options.matchCase !== 'boolean' ||
      typeof value.options.matchWholeWord !== 'boolean' ||
      typeof value.options.useRegex !== 'boolean') {
    throw new Error('搜索选项无效');
  }
}

export function validateEntryRef(value: unknown): asserts value is EntryRef {
  validateObject(value);
  validateEntryFields(value);
}

export function validateRenameEntryRequest(value: unknown): asserts value is RenameEntryRequest {
  validateObject(value);
  validateEntryFields(value);
  validateString(value.newName, 255);
}

export function validateCopyEntryPathRequest(value: unknown): asserts value is CopyEntryPathRequest {
  validateObject(value);
  validateEntryFields(value);
  validateString(value.rootUri);
  if (value.mode !== 'absolute' && value.mode !== 'relative') throw new Error('路径模式无效');
}

// 单独抽出共享字段校验：若直接复用 validateEntryRef 的断言，会把 value 窄化成 EntryRef，
// 扩展字段（newName / rootUri / mode）就访问不到了。
function validateEntryFields(value: Record<string, unknown>): void {
  validateString(value.uri);
  validateString(value.grantId, 128);
}

export function validateTransferEntryRequest(value: unknown): asserts value is TransferEntryRequest {
  validateObject(value);
  validateString(value.sourceUri);
  validateString(value.targetDirectoryUri);
  validateString(value.grantId, 128);
  if (value.mode !== 'copy' && value.mode !== 'move') throw new Error('传输模式无效');
}

function validateWriteMeta(value: unknown): asserts value is WriteMeta {
  validateObject(value);
  const encodings = new Set(['utf8', 'gb18030', 'utf16le', 'utf16be']);
  const eols = new Set(['LF', 'CRLF', 'mixed-protected']);
  if (typeof value.encoding !== 'string' || !encodings.has(value.encoding) ||
      typeof value.bom !== 'boolean' || typeof value.eol !== 'string' || !eols.has(value.eol)) {
    throw new Error('编码元数据无效');
  }
}

export function validatePreferences(value: unknown): asserts value is Preferences {
  validateObject(value);
  const { fontSize, wordWrap, lineNumbers, tabSize, theme, gitBlameInline, autoSave } = value;
  if (typeof fontSize !== 'number' || !Number.isSafeInteger(fontSize) || fontSize < 10 || fontSize > 32) {
    throw new Error('字体大小无效');
  }
  if (typeof wordWrap !== 'boolean') throw new Error('自动换行设置无效');
  if (typeof lineNumbers !== 'boolean') throw new Error('行号设置无效');
  if (tabSize !== 2 && tabSize !== 4 && tabSize !== 8) throw new Error('制表符宽度无效');
  if (theme !== 'default') throw new Error('主题无效');
  if (typeof gitBlameInline !== 'boolean') throw new Error('行内 blame 设置无效');
  if (autoSave !== 'onBlur' && autoSave !== 'off') throw new Error('自动保存设置无效');
  // locale 允许字段缺失（前向兼容旧配置），但拒绝白名单之外的取值。
  if (value.locale !== undefined && !isLocaleId(value.locale)) throw new Error('显示语言无效');
}

// PTY 尺寸上限按真实终端上限给（1000 足够，避免超大值把 shell 弄崩）。
function validateTerminalSize(cols: unknown, rows: unknown): void {
  if (typeof cols !== 'number' || !Number.isSafeInteger(cols) || cols < 1 || cols > 1000) {
    throw new Error('终端列数无效');
  }
  if (typeof rows !== 'number' || !Number.isSafeInteger(rows) || rows < 1 || rows > 1000) {
    throw new Error('终端行数无效');
  }
}

export function validateTerminalCreateRequest(value: unknown): asserts value is TerminalCreateRequest {
  validateObject(value);
  validateString(value.grantId, 128);
  validateString(value.cwd);
  validateTerminalSize(value.cols, value.rows);
  if (value.profile !== 'default' && value.profile !== 'bash' && value.profile !== 'zsh') {
    throw new Error('终端类型无效');
  }
}

export function validateTerminalWriteRequest(value: unknown): asserts value is TerminalWriteRequest {
  validateObject(value);
  validateString(value.id, 128);
  validateString(value.data, 1_000_000);
}

export function validateTerminalResizeRequest(value: unknown): asserts value is TerminalResizeRequest {
  validateObject(value);
  validateString(value.id, 128);
  validateTerminalSize(value.cols, value.rows);
}

// 扩展搜索只接受受限的分页参数：查询串有上限，避免把超长内容转成远端请求。
// 空查询是合法的（Open VSX 会返回热门列表），因此这里不能复用要求非空的 validateString。
export function validateExtensionSearchRequest(value: unknown): asserts value is ExtensionSearchRequest {
  validateObject(value);
  if (typeof value.query !== 'string' || value.query.length > 200) {
    throw new Error('扩展搜索关键词无效');
  }
  if (typeof value.size !== 'number' || !Number.isSafeInteger(value.size) || value.size < 1 || value.size > 50) {
    throw new Error('扩展搜索分页大小无效');
  }
  if (typeof value.offset !== 'number' || !Number.isSafeInteger(value.offset) || value.offset < 0) {
    throw new Error('扩展搜索分页偏移无效');
  }
}

const EXTENSION_ID = /^[a-z0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$/i;

// 安装请求逐字段收窄：id/version 参与路径推导，必须先过白名单正则。
export function validateExtensionInstallRequest(value: unknown): asserts value is ExtensionInstallRequest {
  validateObject(value);
  if (typeof value.id !== 'string' || !EXTENSION_ID.test(value.id)) throw new Error('扩展标识无效');
  if (typeof value.version !== 'string' || !/^[0-9A-Za-z][0-9A-Za-z.+-]*$/.test(value.version)) {
    throw new Error('扩展版本无效');
  }
  if (typeof value.displayName !== 'string' || value.displayName.length === 0 || value.displayName.length > 200) {
    throw new Error('扩展名称无效');
  }
  if (typeof value.publisher !== 'string' || value.publisher.length > 100) throw new Error('扩展发布者无效');
  if (typeof value.description !== 'string' || value.description.length > 500) throw new Error('扩展描述无效');
  if (typeof value.downloadUrl !== 'string' || value.downloadUrl.length > 2048) throw new Error('扩展下载地址无效');
}

export function validateExtensionIdRequest(value: unknown): asserts value is { id: string } {
  validateObject(value);
  if (typeof value.id !== 'string' || !EXTENSION_ID.test(value.id)) throw new Error('扩展标识无效');
}

// 激活请求可以带当前工作区根路径（扩展用它拿 workspaceFolders），必须是绝对路径。
export function validateExtensionActivateRequest(value: unknown): asserts value is { id: string; workspaceRoot?: string } {
  validateExtensionIdRequest(value);
  const request = value as { workspaceRoot?: unknown };
  if (request.workspaceRoot !== undefined) {
    if (typeof request.workspaceRoot !== 'string' || request.workspaceRoot.length > 4096 || !request.workspaceRoot.startsWith('/')) {
      throw new Error('工作区路径无效');
    }
  }
}

// 扩展设置：键名与清单解析用的是同一条规则，避免「能显示但改不了」。
const EXTENSION_SETTING_KEY = /^[\w.-]{1,200}$/;
const EXTENSION_SETTING_TEXT_LIMIT = 2000;

/**
 * 校验一次扩展配置写入。
 * 属性声明来自扩展清单，所以必须由调用方传入：类型规则只有这一份，
 * 渲染层只负责挑控件，不做任何重复判断。
 */
export function validateExtensionSettingUpdate(
  value: unknown,
  properties: ExtensionConfigurationProperty[]
): asserts value is ExtensionSettingUpdateRequest {
  validateObject(value);
  const request = value as { id?: unknown; key?: unknown; value?: unknown };
  if (typeof request.id !== 'string' || !EXTENSION_ID.test(request.id)) throw new Error('扩展标识无效');
  if (typeof request.key !== 'string' || !EXTENSION_SETTING_KEY.test(request.key)) throw new Error('配置项标识无效');

  const property = properties.find((item) => item.key === request.key);
  if (!property) throw new Error('未知的配置项');
  assertSettingValue(property, request.value);
}

function assertSettingValue(property: ExtensionConfigurationProperty, value: unknown): void {
  switch (property.type) {
    case 'boolean':
      if (typeof value !== 'boolean') throw new Error('该配置项需要布尔值');
      return;
    case 'number':
      // NaN / Infinity 写进 JSON 会变成 null，下次读回来类型就错了；
      // 超过安全整数范围的值转成 JSON 后已经丢精度，存下去等于静默改用户的数据。
      if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
        throw new Error('该配置项需要数字');
      }
      return;
    case 'string': {
      if (typeof value !== 'string' || value.length > EXTENSION_SETTING_TEXT_LIMIT) {
        throw new Error(`该配置项需要不超过 ${EXTENSION_SETTING_TEXT_LIMIT} 字的字符串`);
      }
      if (property.enum && property.enum.length > 0 && !property.enum.includes(value)) {
        throw new Error('该配置项的取值不在允许范围内');
      }
      return;
    }
    default:
      // array / object 以及整数、null 等类型本轮不支持编辑，明确拒绝而不是半吊子地存下去。
      throw new Error('该配置项类型暂不支持在界面修改');
  }
}

// 树请求：视图 id 只允许常规标识符，handle 是从根到节点的索引数组（有上限，避免深树打爆宿主）。
export function validateExtensionTreeRequest(value: unknown): asserts value is { viewId: string; handle: number[] } {
  validateObject(value);
  if (typeof value.viewId !== 'string' || !/^[\w.-]{1,100}$/.test(value.viewId)) throw new Error('视图标识无效');
  if (!Array.isArray(value.handle) || value.handle.length > 32) throw new Error('树节点路径无效');
  for (const index of value.handle) {
    if (!Number.isInteger(index) || index < 0 || index > 10_000) throw new Error('树节点路径无效');
  }
}

// 语言请求：整篇文本会过 IPC，必须有大小上限；位置从 1 开始。
export function validateLanguageRequest(value: unknown): asserts value is {
  kind: 'completion' | 'hover' | 'definition';
  languageId: string;
  uri: string;
  text: string;
  position: { line: number; column: number };
} {
  validateObject(value);
  if (value.kind !== 'completion' && value.kind !== 'hover' && value.kind !== 'definition') {
    throw new Error('语言能力类型无效');
  }
  if (typeof value.languageId !== 'string' || !/^[\w.+-]{1,60}$/.test(value.languageId)) throw new Error('语言标识无效');
  if (typeof value.uri !== 'string' || value.uri.length === 0 || value.uri.length > 4096) throw new Error('文档标识无效');
  if (typeof value.text !== 'string' || value.text.length > 2_000_000) throw new Error('文档内容超出语言服务上限');
  validateObject(value.position);
  const position = value.position as { line?: unknown; column?: unknown };
  if (!Number.isInteger(position.line) || !Number.isInteger(position.column)) throw new Error('光标位置无效');
  if ((position.line as number) < 1 || (position.column as number) < 1) throw new Error('光标位置无效');
}

// CodeLens 与格式化共用：都只需要「语言 + 文档 + 全文」，格式化额外带缩进偏好。
export function validateDocumentTextRequest(value: unknown): asserts value is {
  languageId: string;
  uri: string;
  text: string;
  tabSize?: number;
  insertSpaces?: boolean;
} {
  validateObject(value);
  if (typeof value.languageId !== 'string' || !/^[\w.+-]{1,60}$/.test(value.languageId)) throw new Error('语言标识无效');
  if (typeof value.uri !== 'string' || value.uri.length === 0 || value.uri.length > 4096) throw new Error('文档标识无效');
  if (typeof value.text !== 'string' || value.text.length > 2_000_000) throw new Error('文档内容超出语言服务上限');
  if (value.tabSize !== undefined && (!Number.isInteger(value.tabSize) || (value.tabSize as number) < 1 || (value.tabSize as number) > 8)) {
    throw new Error('缩进宽度无效');
  }
  if (value.insertSpaces !== undefined && typeof value.insertSpaces !== 'boolean') throw new Error('缩进方式无效');
}

// 当前编辑器快照：null 表示没有打开的编辑器。
export function validateActiveEditor(value: unknown): asserts value is {
  uri: string;
  languageId: string;
  text: string;
  selection: { line: number; column: number };
} | null {
  if (value === null) return;
  validateObject(value);
  if (typeof value.uri !== 'string' || value.uri.length === 0 || value.uri.length > 4096) throw new Error('文档标识无效');
  if (typeof value.languageId !== 'string' || !/^[\w.+-]{1,60}$/.test(value.languageId)) throw new Error('语言标识无效');
  if (typeof value.text !== 'string' || value.text.length > 2_000_000) throw new Error('文档内容超出语言服务上限');
  validateObject(value.selection);
  const selection = value.selection as { line?: unknown; column?: unknown };
  if (!Number.isInteger(selection.line) || !Number.isInteger(selection.column)) throw new Error('光标位置无效');
}

// 图标代理只接收一个受限长度的 URL 字符串，具体主机白名单在主进程模块内再校验。
export function validateExtensionIconRequest(value: unknown): asserts value is { url: string } {
  validateObject(value);
  if (typeof value.url !== 'string' || value.url.length === 0 || value.url.length > 2048) {
    throw new Error('扩展图标地址无效');
  }
}

// 写剪贴板：允许空字符串（清空剪贴板是合法意图），只限制长度。
export function validateClipboardWrite(value: unknown): asserts value is ClipboardText {
  validateObject(value);
  if (typeof value.text !== 'string' || value.text.length > 8192) throw new Error('剪贴板内容无效');
}

// Git：rootUri 一律是已打开文件夹的绝对路径，路径参数必须是仓库相对路径（服务层再收窄一次）。
// 各子类型先复用根校验，再逐个字段校验；此处把 value 收窄成目标类型只是为了按名取字段，
// 真正的类型保证来自后面的逐项检查。
export function validateGitRootRequest(value: unknown): asserts value is GitRootRequest {
  validateObject(value);
  validateString(value.rootUri);
  validateString(value.grantId, 128);
}

export function validateGitDiffRequest(value: unknown): asserts value is GitDiffRequest {
  validateGitRootRequest(value);
  const request = value as GitDiffRequest;
  validateString(request.path, 4096);
  if (typeof request.staged !== 'boolean') throw new Error('diff 类型无效');
}

export function validateGitFileDiffRequest(value: unknown): asserts value is GitFileDiffRequest {
  validateGitRootRequest(value);
  const request = value as GitFileDiffRequest;
  validateString(request.path, 4096);
  if (typeof request.staged !== 'boolean') throw new Error('diff 类型无效');
}

export function validateGitLogRequest(value: unknown): asserts value is GitLogRequest {
  validateGitRootRequest(value);
  const request = value as GitLogRequest;
  if (request.path !== undefined) validateString(request.path, 4096);
  if (request.limit !== undefined &&
      (typeof request.limit !== 'number' || !Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 50)) {
    throw new Error('历史条数无效');
  }
}

export function validateGitBlameRequest(value: unknown): asserts value is GitBlameRequest {
  validateGitRootRequest(value);
  const request = value as GitBlameRequest;
  validateString(request.fileUri);
  if (typeof request.line !== 'number' || !Number.isSafeInteger(request.line) || request.line < 1) {
    throw new Error('行号无效');
  }
  if (request.source !== undefined && request.source !== 'worktree' && request.source !== 'index' && request.source !== 'commit') {
    throw new Error('blame 来源无效');
  }
  if (request.source === 'commit') validateString(request.revision, 64);
}

export function validateGitRevealRequest(value: unknown): asserts value is GitRevealRequest {  validateGitRootRequest(value);
  validateString((value as GitRevealRequest).path, 4096);
}

export function validateGitPathsRequest(value: unknown): asserts value is GitPathsRequest {
  validateGitRootRequest(value);
  const request = value as GitPathsRequest;
  if (!Array.isArray(request.paths) || request.paths.length === 0 || request.paths.length > 200) {
    throw new Error('文件列表无效');
  }
  for (const item of request.paths) validateString(item, 4096);
}

export function validateGitCommitRequest(value: unknown): asserts value is GitCommitRequest {
  validateGitRootRequest(value);
  const request = value as GitCommitRequest;
  validateString(request.message, 5000);
  if (request.stageAll !== undefined && typeof request.stageAll !== 'boolean') {
    throw new Error('暂存选项无效');
  }
}

export function validateGitShowRequest(value: unknown): asserts value is GitShowRequest {
  validateGitRootRequest(value);
  const request = value as GitShowRequest;
  validateString(request.path, 4096);
  validateString(request.hash, 64);
}

export function validateGitGraphRequest(value: unknown): asserts value is GitGraphRequest {
  validateGitRootRequest(value);
  const request = value as GitGraphRequest;
  if (request.limit !== undefined && (!Number.isSafeInteger(request.limit) || request.limit < 1)) {
    throw new Error('提交条数无效');
  }
}

export function validateGitCommitFilesRequest(value: unknown): asserts value is GitCommitFilesRequest {
  validateGitRootRequest(value);
  const request = value as GitCommitFilesRequest;
  validateString(request.hash, 64);
}

export function validateGitCommitFileSidesRequest(value: unknown): asserts value is GitCommitFileSidesRequest {
  validateGitRootRequest(value);
  const request = value as GitCommitFileSidesRequest;
  validateString(request.hash, 64);
  validateString(request.path, 4096);
}

export function validateGitWriteGrantRequest(value: unknown): asserts value is GitWriteGrantRequest {
  validateObject(value);
  validateString(value.rootUri);
  validateString(value.grantId, 128);
}

const WEBVIEW_PANEL_ID = /^[\w.-]+:panel:\d{1,6}$/;

function assertWebviewPanelId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !WEBVIEW_PANEL_ID.test(value)) throw new Error('Webview 面板标识无效');
}

// Webview 消息：面板 id 由宿主生成，消息必须是可序列化且体积受限的纯数据。
export function validateWebviewMessage(value: unknown): asserts value is { panelId: string; message: unknown } {
  validateObject(value);
  assertWebviewPanelId(value.panelId);
  let size = 0;
  try {
    size = JSON.stringify(value.message ?? null).length;
  } catch {
    throw new Error('Webview 消息不可序列化');
  }
  if (size > 5_000_000) throw new Error('Webview 消息过大');
}

export function validateWebviewPanelRequest(value: unknown): asserts value is { panelId: string } {
  validateObject(value);
  assertWebviewPanelId(value.panelId);
}

export function validateExtensionRequestResponse(value: unknown): asserts value is { requestId: string; result: unknown } {
  validateObject(value);
  if (typeof value.requestId !== 'string' || !/^[\w.-]+:req:\d{1,6}$/.test(value.requestId)) throw new Error('交互请求标识无效');
  const result = value.result;
  if (result !== undefined && typeof result !== 'string' && typeof result !== 'number') throw new Error('交互结果类型无效');
  // 字符串结果既可能是输入框内容，也可能是 applyEdit 回传的全文，按文档上限放宽。
  if (typeof result === 'string' && result.length > 5_000_000) throw new Error('交互结果过长');
}

export function validateEditorSelection(value: unknown): asserts value is { uri: string; line: number; column: number } {
  validateObject(value);
  if (typeof value.uri !== 'string' || value.uri.length === 0 || value.uri.length > 4096) throw new Error('文档标识无效');
  if (!Number.isInteger(value.line) || !Number.isInteger(value.column)) throw new Error('光标位置无效');
  if ((value.line as number) < 1 || (value.column as number) < 1) throw new Error('光标位置无效');
}

// 用户输入同步：正文与增量都要限长，避免一次粘贴把 IPC 打爆。
export function validateDocumentChange(value: unknown): asserts value is {
  uri: string;
  text: string;
  changes: Array<{ line: number; column: number; endLine: number; endColumn: number; newText: string }>;
} {
  validateObject(value);
  if (typeof value.uri !== 'string' || value.uri.length === 0 || value.uri.length > 4096) throw new Error('文档标识无效');
  if (typeof value.text !== 'string' || value.text.length > 2_000_000) throw new Error('文档内容超出同步上限');
  if (!Array.isArray(value.changes) || value.changes.length > 200) throw new Error('变更列表无效');
  for (const change of value.changes) {
    validateObject(change);
    for (const key of ['line', 'column', 'endLine', 'endColumn'] as const) {
      if (!Number.isInteger(change[key]) || (change[key] as number) < 1) throw new Error('变更位置无效');
    }
    if (typeof change.newText !== 'string' || change.newText.length > 1_000_000) throw new Error('变更内容无效');
  }
}

// 保存生命周期：正文限长与输入同步一致；reason 只接受 1/2/3。
export function validateDocumentSave(value: unknown): asserts value is { uri: string; text: string; reason: 1 | 2 | 3 } {
  validateObject(value);
  if (typeof value.uri !== 'string' || value.uri.length === 0 || value.uri.length > 4096) throw new Error('文档标识无效');
  if (typeof value.text !== 'string' || value.text.length > 2_000_000) throw new Error('文档内容超出同步上限');
  if (value.reason !== 1 && value.reason !== 2 && value.reason !== 3) throw new Error('保存原因无效');
}

// 调试：渲染层只能发白名单里的 DAP 请求，sessionId 由主进程生成（debug:<序号>）。
// 任意命令都会被原样转给适配器，所以命令名必须先在这里收窄。
const DEBUG_SESSION_ID = /^debug:\d{1,10}$/;
const DEBUG_COMMANDS = new Set([
  'setBreakpoints',
  'threads',
  'stackTrace',
  'scopes',
  'variables',
  'continue',
  'next',
  'stepIn',
  'stepOut',
  'pause',
  'disconnect'
]);

function assertDebugSessionId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !DEBUG_SESSION_ID.test(value)) throw new Error('调试会话标识无效');
}

export function validateDebugRequest(value: unknown): asserts value is {
  sessionId: string;
  command: string;
  arguments?: Record<string, unknown>;
} {
  validateObject(value);
  assertDebugSessionId(value.sessionId);
  if (typeof value.command !== 'string' || !DEBUG_COMMANDS.has(value.command)) throw new Error('调试命令无效');
  // arguments 原样进 DAP：必须是普通对象，数组会让适配器拿到错误的参数形状。
  if (value.arguments !== undefined) validateObject(value.arguments);
}

export function validateDebugStopRequest(value: unknown): asserts value is { sessionId: string } {
  validateObject(value);
  assertDebugSessionId(value.sessionId);
}
