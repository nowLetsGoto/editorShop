import { PROTOCOL_VERSION } from '../../shared/protocol';
import type {
  ClipboardText,
  CopyEntryPathRequest,
  ExtensionInstallRequest,
  ExtensionSearchRequest,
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
