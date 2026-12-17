import {
  isCustomProviderId,
  isLocaleId,
  isModelCapability,
  isThemeId,
  PROTOCOL_VERSION
} from '../../shared/protocol';
import type {
  ClipboardText,
  CopyEntryPathRequest,
  CreateEntryRequest,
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
  GitWatchRequest,
  Preferences,
  RenameEntryRequest,
  ReplaceRequest,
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

// 批量替换：选项与搜索同源，额外校验替换文本与可选的定向文件列表。
// 上限一律显式给出：替换会真写磁盘，越大的批量越需要提前挡住异常输入。
export function validateReplaceRequest(value: unknown): asserts value is ReplaceRequest {
  validateObject(value);
  validateString(value.replaceId, 128);
  validateString(value.rootUri);
  // 写盘操作必须有授权凭据：缺了它 router 的 grants.assert 会拿到 undefined，
  // 校验阶段就该挡住，而不是把无效请求交给授权层。
  validateString(value.grantId, 128);

  validateObject(value.options);
  validateString(value.options.query, 4096);
  if (typeof value.options.matchCase !== 'boolean' ||
      typeof value.options.matchWholeWord !== 'boolean' ||
      typeof value.options.useRegex !== 'boolean') {
    throw new Error('搜索选项无效');
  }
  // 替换文本允许空串（删除命中内容），因此不能用 validateString 的非空判定。
  if (typeof value.options.replacement !== 'string' || value.options.replacement.length > 4096) {
    throw new Error('替换内容无效');
  }

  if (value.fileUris !== undefined) {
    if (!Array.isArray(value.fileUris) || value.fileUris.length === 0 || value.fileUris.length > 500) {
      throw new Error('替换文件列表无效');
    }
    for (const uri of value.fileUris) validateString(uri);
  }

  if (value.excludeUris !== undefined) {
    if (!Array.isArray(value.excludeUris) || value.excludeUris.length > 500) {
      throw new Error('排除文件列表无效');
    }
    for (const uri of value.excludeUris) validateString(uri);
  }
}

export function validateEntryRef(value: unknown): asserts value is EntryRef {  validateObject(value);
  validateEntryFields(value);
}

export function validateRenameEntryRequest(value: unknown): asserts value is RenameEntryRequest {
  validateObject(value);
  validateEntryFields(value);
  validateString(value.newName, 255);
}

export function validateCreateEntryRequest(value: unknown): asserts value is CreateEntryRequest {
  validateObject(value);
  validateEntryFields(value);
  // 按字节的精确上限交给 shared/entry-name 的路径校验；这里只挡住异常长的入参。
  validateString(value.name, 4096);
  if (value.kind !== 'file' && value.kind !== 'directory') throw new Error('新建条目类型无效');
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
  if (!isThemeId(theme)) throw new Error('主题无效');
  if (typeof gitBlameInline !== 'boolean') throw new Error('行内 blame 设置无效');
  if (autoSave !== 'onBlur' && autoSave !== 'off') throw new Error('自动保存设置无效');
  // locale 允许字段缺失（前向兼容旧配置），但拒绝白名单之外的取值。
  if (value.locale !== undefined && !isLocaleId(value.locale)) throw new Error('显示语言无效');
  // 图标主题 id 同样允许缺失；出现时只能是一个普通标识符，不允许路径分隔符——
  // 它最终会参与拼主题目录，带分隔符就可能指向别的目录。
  if (value.iconTheme !== undefined) {
    if (typeof value.iconTheme !== 'string' || !value.iconTheme || value.iconTheme.length > 64) {
      throw new Error('图标主题无效');
    }
    if (value.iconTheme.includes('/') || value.iconTheme.includes('\\') || value.iconTheme.includes('\0')) {
      throw new Error('图标主题无效');
    }
  }
  // 模型相关字段同样允许缺失（旧配置），出现时必须逐项合法。
  if (value.customModels !== undefined) validateCustomModels(value.customModels);
  if (value.defaultModelId !== undefined && typeof value.defaultModelId !== 'string') {
    throw new Error('默认模型无效');
  }
}

/** 自定义模型列表：逐条校验字段与长度上限，避免超长字符串或非法服务商写进偏好文件。 */
function validateCustomModels(value: unknown): void {
  if (!Array.isArray(value)) throw new Error('自定义模型列表无效');
  // 上限只为挡住异常输入，正常使用不会接近；超出会让偏好文件与界面都难以维护。
  if (value.length > 50) throw new Error('自定义模型过多');
  for (const item of value) {
    validateObject(item);
    validateString(item.id, 128);
    validateString(item.name, 120);
    if (!isCustomProviderId(item.provider)) throw new Error('模型服务商无效');
    validateString(item.baseUrl, 2048);
    // Key 允许含空白（部分自建网关用空格分隔多段），只限制长度与非空类型。
    if (typeof item.apiKey !== 'string' || item.apiKey.length > 4096) throw new Error('API Key 无效');
    if (!Array.isArray(item.capabilities) || item.capabilities.length === 0) {
      throw new Error('模型能力标签无效');
    }
    for (const capability of item.capabilities) {
      if (!isModelCapability(capability)) throw new Error('模型能力标签无效');
    }
    if (item.contextWindow !== undefined &&
        (typeof item.contextWindow !== 'number' || !Number.isSafeInteger(item.contextWindow) || item.contextWindow <= 0)) {
      throw new Error('模型上下文窗口无效');
    }
  }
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

export function validateGitWatchRequest(value: unknown): asserts value is GitWatchRequest {
  // 订阅只在别人的改动后被动收到状态，不写仓库，因此与读操作同一套校验。
  validateGitRootRequest(value);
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
