export const PROTOCOL_VERSION = 1 as const;
export type ProtocolVersion = typeof PROTOCOL_VERSION;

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
  /** 界面显示语言；切换后即时生效，不重启、不弹 Toast。 */
  locale: LocaleId;
}

// 默认值放在 shared：主进程回退与 renderer 首帧都用同一份，避免两处各写一套而漂移。
export const defaultPreferences: Preferences = {
  fontSize: 14,
  wordWrap: false,
  lineNumbers: true,
  tabSize: 4,
  theme: 'default',
  gitBlameInline: true,
  autoSave: 'onBlur',
  locale: DEFAULT_LOCALE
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

/** 扩展创建的终端：create 时渲染层要加标签，show 时只切过去。 */
export interface ExtensionTerminalEvent {
  id: string;
  name: string;
  action: 'create' | 'show';
}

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
export interface ExtensionCommandContribution {
  command: string;
  title: string;
}

export interface ExtensionConfigurationProperty {
  /** 完整键，例如 `demo.enabled`。 */
  key: string;
  type: string;
  default?: unknown;
  description?: string;
  /** 可选值列表：有值时界面渲染成下拉框，写入也必须在其中。 */
  enum?: string[];
}

/**
 * 一个扩展在设置界面里的整段配置。
 * 值只回填用户真正写过的键，缺省项由界面用 default 兜底，
 * 这样「恢复默认」不需要额外存一个空值。
 */
export interface ExtensionSettingsSection {
  id: string;
  displayName: string;
  properties: ExtensionConfigurationProperty[];
  /** 用户已保存的值；没有的键不回填，界面用 default 兜底。 */
  values: Record<string, unknown>;
}

/** 用户修改单个配置项：value 只允许布尔 / 数字 / 字符串（本轮不支持数组与对象）。 */
export interface ExtensionSettingUpdateRequest {
  id: string;
  key: string;
  value: unknown;
}

export interface ExtensionMenuContribution {
  /** 目前只处理命令面板与视图标题两处。 */
  menu: 'commandPalette' | 'view/title' | 'editor/context' | 'explorer/context';
  command: string;
  when?: string;
}

export interface ExtensionKeybinding {
  command: string;
  /** 默认组合键，如 `ctrl+shift+p`。 */
  key: string;
  /** macOS 专用组合键；缺省时沿用 key。 */
  mac?: string;
}

/** 活动栏里的视图容器（viewsContainers.activitybar）。 */
export interface ExtensionViewContainer {
  id: string;
  title: string;
}

/** 容器里的一个视图（contributes.views）。 */
export interface ExtensionView {
  id: string;
  containerId: string;
  name: string;
}

/** 树节点：handle 是从根到该节点的索引路径，请求子节点时原样传回。 */
export interface ExtensionTreeNode {
  handle: number[];
  label: string;
  description?: string;
  tooltip?: string;
  collapsible: boolean;
  command?: string;
}

/** 扩展提供的语言能力。position 用 1 基行/列，和 Monaco 一致。 */
export type ExtensionLanguageFeature = 'completion' | 'hover' | 'definition';

export interface ExtensionLanguageRequest {
  kind: ExtensionLanguageFeature;
  languageId: string;
  uri: string;
  text: string;
  position: { line: number; column: number };
}

export interface ExtensionCompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: string;
  insertText?: string;
}

export interface ExtensionHover {
  contents: string;
  range?: { startLine: number; startColumn: number; endLine: number; endColumn: number };
}

export interface ExtensionLocation {
  uri: string;
  line: number;
  column: number;
}

/** 三种能力共用一个返回结构：只填对应字段，渲染层各取所需。 */
export interface ExtensionLanguageResult {
  completions: ExtensionCompletionItem[];
  hover?: ExtensionHover;
  definitions: ExtensionLocation[];
}

/** 诊断：行列都用 1 基，直接对应 Monaco 的 Marker。 */
export interface ExtensionDiagnostic {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  message: string;
  severity: 'error' | 'warning' | 'info' | 'hint';
}

export interface ExtensionCodeLens {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  command: string;
  title: string;
}

/** 当前编辑器快照：扩展的 window.activeTextEditor 由它构造。 */
export interface ActiveEditorState {
  uri: string;
  languageId: string;
  text: string;
  selection: { line: number; column: number };
}

export interface ExtensionDecorationOptions {
  backgroundColor?: string;
  color?: string;
  border?: string;
  borderColor?: string;
  isWholeLine?: boolean;
  overviewRulerColor?: string;
  before?: { contentText: string; color?: string; margin?: string };
  after?: { contentText: string; color?: string; margin?: string };
}

export interface ExtensionDecorationRange {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

/** 宿主向渲染层发起的交互请求：QuickPick / InputBox / 带按钮的消息框。 */
export interface ExtensionQuickPickItem {
  label: string;
  description?: string;
  detail?: string;
}

/** 扩展发起的文本编辑：1 基行列，newText 为替换内容。 */
export interface ExtensionTextEdit {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  newText: string;
}

/** 调试会话事件：主进程转发给渲染层的调试控制台。 */
export type DebugEventDto =
  | { kind: 'started'; session: { id: string; type: string; name: string } }
  | { kind: 'output'; sessionId: string; category: string; text: string }
  /** threadId 由适配器给出时一并带上：渲染层据此直接取调用栈，省一次 threads 往返。 */
  | { kind: 'stopped'; sessionId: string; reason: string; threadId?: number }
  | { kind: 'continued'; sessionId: string }
  | { kind: 'terminated'; sessionId: string };

/** 用户输入同步：宿主据此触发 onDidChangeTextDocument（扩展自己的编辑不走这条）。 */
export interface DocumentChangeNotice {
  uri: string;
  text: string;
  changes: ExtensionTextEdit[];
}

/** 保存生命周期：willSave 可让扩展先改正文（格式化），didSave 只通知。 */
export interface DocumentSaveNotice {
  uri: string;
  text: string;
  /** 1=手动 2=延迟自动 3=失焦自动（对应 TextDocumentSaveReason）。 */
  reason: 1 | 2 | 3;
}

export type ExtensionRequestPayload =
  | { kind: 'quickPick'; items: ExtensionQuickPickItem[]; placeholder?: string }
  | { kind: 'inputBox'; prompt?: string; placeholder?: string; value?: string; password?: boolean }
  | { kind: 'message'; level: 'info' | 'warning' | 'error'; text: string; items: string[] }
  // 编辑落到打开着的缓冲区：渲染层应用后把新全文回传，宿主据此更新文档快照。
  | { kind: 'applyEdit'; uri: string; edits: ExtensionTextEdit[] };

export interface DeclarativeBundle {
  id: string;
  themes: DeclarativeTheme[];
  snippets: DeclarativeSnippets[];
  languages: DeclarativeLanguage[];
  /** 含 main/browser 入口的插件需要执行宿主。 */
  executable: boolean;
  /** 相对扩展根目录的入口文件；有值才可被宿主加载。 */
  mainEntry?: string;
  /** 激活事件；空数组按 onStartupFinished 处理（与 VS Code 1.74+ 的默认语义一致）。 */
  activationEvents: string[];
  /** 清单里声明的命令：扩展没激活也能先列出来。 */
  commands: ExtensionCommandContribution[];
  /** 清单里声明的快捷键。 */
  keybindings: ExtensionKeybinding[];
  /** 菜单贡献；命令面板可见性与视图标题按钮都由它推导。 */
  menus: ExtensionMenuContribution[];
  /** 活动栏视图容器。 */
  viewContainers: ExtensionViewContainer[];
  /** 容器里的视图；渲染层按 containerId 分组。 */
  views: ExtensionView[];
  /** 扩展声明的配置项；默认值也在这里。 */
  configuration: ExtensionConfigurationProperty[];
  /** extensionDependencies：必须先装、先激活的扩展。 */
  dependencies: string[];
  /** extensionPack：扩展包，语义上等同依赖，一起装。 */
  extensionPack: string[];
}

// 运行状态与「是否安装」是两件事：装上了不等于跑得起来。
export type ExtensionRuntimeStatus = 'inactive' | 'activating' | 'active' | 'failed';

export interface ExtensionRuntimeState {
  id: string;
  status: ExtensionRuntimeStatus;
  /** 激活后真正注册上的命令。 */
  commands: string[];
  error?: string;
}

/** 扩展写入状态栏的项；由宿主转发，渲染层只负责显示。 */
export interface ExtensionStatusItem {
  /** `${extensionId}:${itemId}`，用于更新与去重。 */
  id: string;
  extensionId: string;
  text: string;
  tooltip?: string;
  command?: string;
  alignment: 'left' | 'right';
  priority: number;
}

/** 宿主 → 渲染层的事件：状态栏项、消息提示、树数据、诊断、装饰与 Webview。 */
export type ExtensionHostEvent =
  | { type: 'statusBar'; extensionId: string; items: ExtensionStatusItem[] }
  | { type: 'message'; extensionId: string; level: 'info' | 'warning' | 'error'; text: string }
  | { type: 'treeChanged'; viewId: string }
  | { type: 'diagnostics'; extensionId: string; uri: string; items: ExtensionDiagnostic[] }
  | {
    type: 'decorations';
    extensionId: string;
    uri: string;
    typeId: string;
    options: ExtensionDecorationOptions;
    ranges: ExtensionDecorationRange[];
  }
  | { type: 'webview'; action: 'create'; panelId: string; title: string }
  | { type: 'webview'; action: 'html'; panelId: string; html: string }
  | { type: 'webview'; action: 'message'; panelId: string; message: unknown }
  | { type: 'webview'; action: 'dispose'; panelId: string }
  | { type: 'webview'; action: 'reveal'; panelId: string }
  // 动态主题：扩展在运行时改写了主题文件，渲染层重新 defineTheme 并立即应用。
  | { type: 'theme'; extensionId: string; themes: DeclarativeTheme[] }
  | { type: 'request'; requestId: string; extensionId: string; payload: ExtensionRequestPayload };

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
