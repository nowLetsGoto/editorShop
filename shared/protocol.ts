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
/** 自动保存策略：失焦即存（默认），或完全手动。 */
export type AutoSaveMode = 'onBlur' | 'off';
export interface Preferences {
  fontSize: number;
  wordWrap: boolean;
  lineNumbers: boolean;
  tabSize: TabSize;
  theme: ThemeId;
  /** 光标所在行显示 Git blame（作者/时间/短哈希）。 */
  gitBlameInline: boolean;
  /** 编辑器失去焦点时自动保存，省掉「改完忘了存 → Git 面板看不到改动」。 */
  autoSave: AutoSaveMode;
}

// 默认值放在 shared：主进程回退与 renderer 首帧都用同一份，避免两处各写一套而漂移。
export const defaultPreferences: Preferences = {
  fontSize: 14,
  wordWrap: false,
  lineNumbers: true,
  tabSize: 4,
  theme: 'default',
  gitBlameInline: true,
  autoSave: 'onBlur'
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

// 扩展市场：renderer 受 CSP 与生产期 HTTP 拦截限制，不能直连 open-vsx.org，
// 查询统一由主进程发起，renderer 只拿裁剪后的摘要。
export interface ExtensionSearchRequest {
  query: string;
  size: number;
  offset: number;
}
export interface ExtensionSummaryDto {
  id: string;
  displayName: string;
  publisher: string;
  version: string;
  description: string;
  downloads: number;
  rating: number;
  iconUrl?: string;
  downloadUrl?: string;
}
export interface ExtensionSearchResult {
  items: ExtensionSummaryDto[];
  totalSize: number;
  offset: number;
}

// 扩展安装：只下载 VSIX 到 userData/extensions 并登记，不解包、不执行。
export interface ExtensionInstallRequest {
  id: string;
  displayName: string;
  publisher: string;
  version: string;
  description: string;
  downloadUrl: string;
}
export interface InstalledExtensionDto {
  id: string;
  displayName: string;
  publisher: string;
  version: string;
  description: string;
  installedAt: number;
  bytes: number;
  sha256: string;
}

// 扩展的声明式资源：主进程解包后规范化，renderer 只负责映射到 Monaco。
export interface DeclarativeTheme {
  id: string;
  label: string;
  uiTheme: 'vs' | 'vs-dark' | 'hc-black';
  json: string;
}
export interface DeclarativeSnippets {
  language: string;
  json: string;
}
export interface DeclarativeLanguage {
  id: string;
  extensions: string[];
  configuration?: string;
}
export interface DeclarativeBundle {
  id: string;
  themes: DeclarativeTheme[];
  snippets: DeclarativeSnippets[];
  languages: DeclarativeLanguage[];
  /** 含 main/browser 入口的插件需要执行宿主。 */
  executable: boolean;
  /** 相对扩展根目录的入口文件；有值才可被宿主加载。 */
  mainEntry?: string;
}

// Git 集成：主进程调用本机 git CLI，renderer 只拿结构化结果。
// 路径一律是「仓库相对路径」，用 / 分隔；绝对路径只在申请授权时出现。
export type GitChangeKind = 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflicted';
export interface GitChange {
  path: string;
  /** 重命名/复制前的路径。 */
  origPath?: string;
  kind: GitChangeKind;
  /** true = 已暂存（索引区），false = 工作区。 */
  staged: boolean;
}
export interface GitIdentity { name?: string; email?: string; }
export interface GitStatus {
  isRepo: boolean;
  /**
   * 仓库根目录（绝对路径）。打开的是仓库子目录时它不等于 rootUri，
   * 而 changes[].path 始终相对仓库根，因此渲染层要用它换算路径。
   */
  repoRoot: string;
  branch?: string;
  upstream?: string;
  ahead: number;
  behind: number;
  changes: GitChange[];
  /** 是否因为条目过多被截断。 */
  truncated: boolean;
  /** 读取当前生效的 user.name / user.email（含全局配置）。 */
  identity: GitIdentity;
}
export interface GitRootRequest { rootUri: string; grantId: string; }
export interface GitDiffRequest extends GitRootRequest { path: string; staged: boolean; }
export interface GitRevealRequest extends GitRootRequest { path: string; }
export interface GitDiffResult { text: string; truncated: boolean; }
export interface GitLogRequest extends GitRootRequest { path?: string; limit?: number; }
export interface GitCommitSummary {
  hash: string;
  shortHash: string;
  author: string;
  time: number;
  subject: string;
}
export interface GitLogResult { commits: GitCommitSummary[]; }

/** 提交图的一个节点：parents/refs 只服务于画连线与悬停详情。 */
export interface GitGraphNode {
  hash: string;
  shortHash: string;
  author: string;
  time: number;
  subject: string;
  /** 父提交哈希（新→旧顺序）：第一个是主线，其余是合并进来的分支。 */
  parents: string[];
  /** `git log --format=%D` 的分支/标签装饰，如 `HEAD -> main, origin/main`。 */
  refs: string[];
}
export interface GitGraphRequest extends GitRootRequest { limit?: number }
export interface GitGraphResult { nodes: GitGraphNode[] }
/** 某个提交改了哪些文件。 */
export interface GitCommitFilesRequest extends GitRootRequest { hash: string }
export interface GitCommitFile { path: string; kind: GitChangeKind }
export interface GitCommitFilesResult { files: GitCommitFile[] }
/** 某个提交里单个文件的两侧内容：只读，供「变更前 / 变更后」双栏展示。 */
export interface GitCommitFileSidesRequest extends GitRootRequest { hash: string; path: string }
/** 行内 blame 针对哪一份内容：工作区文件、索引（暂存）快照，还是某个历史提交。 */
export type BlameSource = 'worktree' | 'index' | 'commit';
export interface GitBlameRequest extends GitRootRequest {
  fileUri: string;
  line: number;
  /** 省略等同于 worktree；暂存差异的右侧只读快照要用 index，历史提交用 commit + revision。 */
  source?: BlameSource;
  /** source 为 commit 时必填：要查的是哪个提交里的这份内容。 */
  revision?: string;
}
export interface GitBlameLine {
  hash: string;
  shortHash: string;
  author: string;
  time: number;
  summary: string;
}
export interface GitPathsRequest extends GitRootRequest { paths: string[]; }
export interface GitCommitRequest extends GitRootRequest {
  message: string;
  /** 提交前先 git add -A，对应面板上的「暂存所有更改」。 */
  stageAll?: boolean;
}
export interface GitCommitResult { hash: string; }
export interface GitShowRequest extends GitRootRequest { path: string; hash: string; }

/** 文件差异的单侧内容与标色区间。 */
export interface GitFileDiffRequest extends GitRootRequest { path: string; staged: boolean; }
/** 1 基、end 不含的行区间，与 Monaco 的 Range 语义对齐，渲染层不必再换算。 */
export interface GitLineRange { start: number; end: number; }
/**
 * 一个 hunk 在两侧各自占的行区间。
 * 某一侧的行数为 0 时 start === end，这个 start 就是「缺行位置之前的行号」
 * （0 表示插在文件最前面）：对侧那几行在这一侧是空白，渲染层据此补斜线占位。
 */
export interface GitDiffHunk { original: GitLineRange; modified: GitLineRange; }
export interface GitFileDiff {
  /** 改动前的内容：暂存差异取 HEAD 版本，工作区差异取索引版本。该版本中不存在时为空串。 */
  original: string;
  /** 改动后的内容：暂存差异取索引版本，工作区差异取工作区文件。 */
  modified: string;
  originalRanges: GitLineRange[];
  modifiedRanges: GitLineRange[];
  /** 成对的 hunk：ranges 负责整行标色，hunks 负责给缺行的一侧补占位。 */
  hunks: GitDiffHunk[];
  /** 右侧能否继续编辑并写回文件：只有工作区差异可以，索引里的内容改不了。 */
  editable: boolean;
  /** 二进制文件不做文本差异，两侧都按空内容处理。 */
  binary: boolean;
  truncated: boolean;
}
export interface GitWriteGrantRequest { rootUri: string; grantId: string; }
export interface GitWriteGrantResult { grantId: string | null; }
