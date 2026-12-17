export const PROTOCOL_VERSION = 1 as const;
export type ProtocolVersion = typeof PROTOCOL_VERSION;

// 图标主题的默认 id 与契约定义同处 shared/icon-theme.ts，这里只做转出，
// 让偏好、校验与渲染层读同一个常量，不必各自记住字面量。
export { DEFAULT_ICON_THEME_ID } from './icon-theme';
import { DEFAULT_ICON_THEME_ID } from './icon-theme';

// 显示语言：首批仅简体中文 / English，值为 BCP-47 标签。
// 放在 shared：主进程校验、持久化归一、renderer Provider 共用同一份定义。
export const SUPPORTED_LOCALES = ['zh-CN', 'en'] as const;
export type LocaleId = (typeof SUPPORTED_LOCALES)[number];
/** 现有用户升级后界面零变化，故默认仍是简体中文。 */
export const DEFAULT_LOCALE: LocaleId = 'zh-CN';

/** 白名单判定：拒绝非法值（例如未来新版写入的 ja），也拒绝非字符串。 */
export function isLocaleId(value: unknown): value is LocaleId {
  return value === 'zh-CN' || value === 'en';
}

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

// 批量替换契约：复用搜索的匹配选项，额外带上替换文本。
// 替换是一次真正的写盘操作，因此不复用 SearchRequest 的 searchId（两者的取消语义不同）。
export interface ReplaceOptions extends SearchOptions {
  /** 替换文本。正则模式下支持 $& / $1 / $$ 反向引用，字面量模式下按原样写入。 */
  replacement: string;
}
export interface ReplaceRequest {
  replaceId: string;
  rootUri: string;
  grantId: string;
  options: ReplaceOptions;
  /**
   * 只替换这些文件（单文件替换）。省略时替换整个目录。
   * 渲染层必须传「搜索结果里的 uri」，服务端仍逐个复核是否在 rootUri 内。
   */
  fileUris?: string[];
  /**
   * 有未保存修改的打开文档：排除在外，绝不写盘。
   * 否则用户编辑器里的改动会在下一次保存时撞上磁盘冲突，等于白改。
   */
  excludeUris?: string[];
}
export interface ReplaceFileResult { uri: string; replacements: number; }
/** 单个文件写失败的明细：其余文件已写入，失败项单独回传给用户，不做整体回滚。 */
export interface ReplaceFailure { uri: string; message: string; }
export interface ReplaceOutcome {
  files: ReplaceFileResult[];
  totalReplacements: number;
  failures: ReplaceFailure[];
  skipped: SearchSkipped;
  /** 因存在未保存修改而被有意排除的打开文档数（渲染层传入的 excludeUris）。 */
  skippedDirty: number;
  /** 目录内文件数超过遍历上限：本轮只覆盖了前一部分文件。 */
  truncated: boolean;
}

// 编辑器偏好：跨进程传输，故定义在 shared 层；主进程负责持久化，renderer 只读改写。
export type TabSize = 2 | 4 | 8;
// 内置主题：暗色 / 深蓝 / 亮色 / 跟随系统。旧版本存量的 'default' 在读取时归一为默认主题。
export const THEME_IDS = ['dark', 'midnight', 'light', 'system'] as const;
export type ThemeId = (typeof THEME_IDS)[number];
/** 实际生效的主题：'system' 解析后只会落到具体主题，不会把 system 传给配色表。 */
export type ResolvedThemeId = Exclude<ThemeId, 'system'>;
export const DEFAULT_THEME: ThemeId = 'dark';
/** 白名单判定：拒绝非法值与非字符串。 */
export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}
/** 读取旧偏好时把未知值（包括旧版的 'default'）归一为默认主题，避免旧配置污染主题查找。 */
export function resolveThemeId(value: unknown): ThemeId {
  return isThemeId(value) ? value : DEFAULT_THEME;
}
/** 自动保存策略：失焦即存（默认），或完全手动。 */
export type AutoSaveMode = 'onBlur' | 'off';

/**
 * 内置模型的服务商标识：由编辑器自身预置，用户不能删除。
 * 值与设置页里按服务商分组的图标一一对应（preFix/workbench/model-catalog.ts）。
 */
export const BUILTIN_VENDORS = ['trae'] as const;
export type BuiltinVendor = (typeof BUILTIN_VENDORS)[number];

/**
 * 自定义模型的服务商：接入前需要用户填写 API Key 与 Base URL。
 * 只收兼容 OpenAI 协议的服务商 + 自定义端点，避免为一个协议写多套客户端。
 */
export const CUSTOM_PROVIDERS = ['openai', 'anthropic', 'deepseek', 'custom'] as const;
export type CustomProviderId = (typeof CUSTOM_PROVIDERS)[number];
export function isCustomProviderId(value: unknown): value is CustomProviderId {
  return typeof value === 'string' && (CUSTOM_PROVIDERS as readonly string[]).includes(value);
}

/** 模型能力标签：设置页表格按它渲染能力列，搜索也按它匹配。 */
export const MODEL_CAPABILITIES = ['chat', 'reasoning', 'code', 'fast', 'agent'] as const;
export type ModelCapability = (typeof MODEL_CAPABILITIES)[number];
export function isModelCapability(value: unknown): value is ModelCapability {
  return typeof value === 'string' && (MODEL_CAPABILITIES as readonly string[]).includes(value);
}

/**
 * 用户通过 API Key 接入的一条自定义模型配置。
 * 只存渲染层需要的字段；密钥落盘由主进程负责，跨进程传输时同样是明文，
 * 因为它本来就要被用来发起请求——不做假加密，避免给出错误的安全预期。
 */
export interface CustomModel {
  /** 稳定 id：由渲染层生成（model-<时间戳>），用作默认模型的引用键。 */
  id: string;
  /** 展示名，同时是发给服务商的 model 参数。 */
  name: string;
  provider: CustomProviderId;
  /** 兼容 OpenAI 协议的端点根地址，例如 https://api.openai.com/v1。 */
  baseUrl: string;
  apiKey: string;
  capabilities: ModelCapability[];
  /** 上下文窗口（tokens）：仅用于展示，不参与请求。 */
  contextWindow?: number;
}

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
  /** 界面显示语言；切换后即时生效，不重启、不弹 Toast。 */
  locale: LocaleId;
  /**
   * 图标主题 id。指向已删除的主题时由主进程读取阶段归一为默认值，
   * 与 defaultModelId 同样的处理方式——宁可回到默认，也不指向不存在的东西。
   */
  iconTheme: string;
  /**
   * 用户接入的自定义模型；内置模型不进偏好（它们是随版本发布的静态清单）。
   * 旧配置没有这个字段时回落到空数组，不需要迁移脚本。
   */
  customModels: CustomModel[];
  /**
   * 当前默认模型的 id：既可能是内置模型 id，也可能是 customModels 里的 id。
   * 指向已删除的模型时由主进程读取阶段归一为默认内置模型，避免指向不存在的东西。
   */
  defaultModelId: string;
}

/** 默认模型：随版本发布的稳定版本，未设置过偏好的用户直接用它。 */
export const DEFAULT_MODEL_ID = 'deepseek-v4.1-flash-1214';

// 默认值放在 shared：主进程回退与 renderer 首帧都用同一份，避免两处各写一套而漂移。
export const defaultPreferences: Preferences = {
  fontSize: 14,
  wordWrap: false,
  lineNumbers: true,
  tabSize: 4,
  theme: DEFAULT_THEME,
  gitBlameInline: true,
  autoSave: 'onBlur',
  locale: DEFAULT_LOCALE,
  iconTheme: DEFAULT_ICON_THEME_ID,
  customModels: [],
  defaultModelId: DEFAULT_MODEL_ID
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
export type EntryCreateKind = 'file' | 'directory';
export interface CreateEntryRequest extends EntryRef {
  /** 新条目的单个名字（不含路径分隔符）。 */
  name: string;
  kind: EntryCreateKind;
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
/**
 * 订阅仓库变化：只想在别人（终端里的 git、外部客户端）改动后得到通知，
 * 因此只要求 read 授权。返回的 watchId 同时是推送频道的后缀。
 */
export interface GitWatchRequest extends GitRootRequest {}
/** 仓库变化推送：带上重读后的完整状态，渲染层直接替换，不必再往返一次 IPC。 */
export interface GitWatchEvent { status: GitStatus; }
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

/** 主进程内存诊断：对应 Electron app.getAppMetrics() 的每个进程内存明细。 */
export interface ProcessMemoryMetric {
  pid: number;
  type: string;
  workingSetSize: number;
  peakWorkingSetSize: number;
  /** 仅部分平台可用（Win32）；macOS 上通常为 undefined。 */
  privateBytes?: number;
}

/** 一个已获授权的待打开条目：文件进标签，目录成为该窗口的工作区根。 */
export interface OpenDroppedEntry {
  /** 拖放条目的绝对路径；渲染层据此 setRoot 或读取文档内容。 */
  uri: string;
  /** 主进程已 create 的 write grant id；渲染层无需再走一次 choose IPC。 */
  grantId: string;
  /** 条目实际类型：file 走 openDocuments，directory 走目录树。 */
  kind: 'file' | 'directory';
}

/** 主进程把 OS 拖放 / 窗口打开请求（含已签发授权）推给目标窗口的渲染层。 */
export interface OpenDroppedPayload {
  /** 本批要打开的条目；多文件批量打开时全部作为标签落到同一窗口。 */
  entries: OpenDroppedEntry[];
  /** 同批被忽略的无效条目数（不存在、非常规文件等），用于提示用户。 */
  ignoredCount: number;
}
