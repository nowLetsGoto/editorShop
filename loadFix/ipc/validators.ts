import { PROTOCOL_VERSION } from '../../shared/protocol';
import type {
  CopyEntryPathRequest,
  EntryRef,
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
  const { fontSize, wordWrap, lineNumbers, tabSize, theme } = value;
  if (typeof fontSize !== 'number' || !Number.isSafeInteger(fontSize) || fontSize < 10 || fontSize > 32) {
    throw new Error('字体大小无效');
  }
  if (typeof wordWrap !== 'boolean') throw new Error('自动换行设置无效');
  if (typeof lineNumbers !== 'boolean') throw new Error('行号设置无效');
  if (tabSize !== 2 && tabSize !== 4 && tabSize !== 8) throw new Error('制表符宽度无效');
  if (theme !== 'default') throw new Error('主题无效');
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
