export const PROTOCOL_VERSION = 1 as const;
export type ProtocolVersion = typeof PROTOCOL_VERSION;
export type Result<T> = { ok: true; data: T } | { ok: false; error: OperationError };
export type OperationErrorCode = 'INVALID_REQUEST' | 'FORBIDDEN' | 'NOT_FOUND' | 'IO' | 'CONFLICT' | 'CANCELLED' | 'DECODE' | 'STALE';
export interface OperationError { code: OperationErrorCode; message: string; operationId?: string; retryable: boolean; }
export interface OpenSelection { grantId: string; uri: string; }
export interface FolderSelection { grantId: string; uri: string; }
export interface SaveSelection { grantId: string; uri: string; expectedDisk: import('./document').DiskStamp; }
export interface DirectoryEntry { name: string; type: 'file' | 'directory' | 'other'; uri: string; }
export interface DirectoryPage { entries: DirectoryEntry[]; nextCursor?: string; }
export interface ExternalChange { documentId: string; kind: 'changed' | 'deleted'; }

// 搜索契约：跨进程传输，故定义在 shared 层，renderer 不再重复声明。
export interface SearchOptions {
  query: string;
  matchCase: boolean;
  matchWholeWord: boolean;
  useRegex: boolean;
}
export interface SearchMatch {
  line: number;      // 1-based
  column: number;    // 0-based，按 UTF-16 码元计，始终相对整行而非 preview
  length: number;
  preview: string;   // 命中所在行原文，超长截断
  previewTruncated: boolean; // preview 是否被截断（末尾省略号不是真实字符）
}
export interface FileSearchResult { uri: string; matches: SearchMatch[]; }
export interface SearchSkipped { binary: number; unreadable: number; tooLarge: number; }
export interface SearchOutcome {
  files: FileSearchResult[];
  scannedFiles: number;
  truncated: boolean;
  cancelled: boolean;
  skipped: SearchSkipped;
}
export interface SearchRequest {
  searchId: string;
  rootUri: string;
  grantId: string;
  options: SearchOptions;
}

// 编辑器偏好：跨进程传输，故定义在 shared 层；主进程负责持久化，renderer 只读改写。
export type TabSize = 2 | 4 | 8;
export type ThemeId = 'default';
export interface Preferences {
  fontSize: number;
  wordWrap: boolean;
  lineNumbers: boolean;
  tabSize: TabSize;
  theme: ThemeId;
}

// 默认值放在 shared：主进程回退与 renderer 首帧都用同一份，避免两处各写一套而漂移。
export const defaultPreferences: Preferences = {
  fontSize: 14,
  wordWrap: false,
  lineNumbers: true,
  tabSize: 4,
  theme: 'default'
};

// 剪贴板文本：粘贴走主进程读取（Electron 下 renderer 的 navigator.clipboard 不可靠）。
export interface ClipboardText { text: string; }

// 集成终端：renderer 只认会话 id，PTY 生命周期完全在主进程。
export type ShellProfile = 'default' | 'bash' | 'zsh';
export interface TerminalCreateRequest {
  grantId: string;
  cwd: string;
  cols: number;
  rows: number;
  profile: ShellProfile;
}
export interface TerminalCreateResult { id: string; }
export interface TerminalWriteRequest { id: string; data: string; }
export interface TerminalResizeRequest { id: string; cols: number; rows: number; }
export interface TerminalExitEvent { id: string; code: number; }

// 文件树条目操作契约：剪贴板指的是「文件条目本身」，不是路径文本。
export type EntryPathMode = 'absolute' | 'relative';
export type EntryTransferMode = 'copy' | 'move';
export interface EntryRef { uri: string; grantId: string; }
export interface RenameEntryRequest extends EntryRef { newName: string; }
export interface CopyEntryPathRequest extends EntryRef { rootUri: string; mode: EntryPathMode; }
export interface TransferEntryRequest {
  sourceUri: string;
  targetDirectoryUri: string;
  grantId: string;
  mode: EntryTransferMode;
}
