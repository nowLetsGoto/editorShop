import type { DiskStamp, OpenResult, SaveOutcome, SaveRequest } from '../../shared/document';
import type { IconTheme, IconThemeSummary } from '../../shared/icon-theme';
import type {
  ClipboardText,
  CopyEntryPathRequest,
  CreateEntryRequest,
  DirectoryPage,
  EntryRef,
  ExternalChange,
  FolderSelection,
  GitBlameLine,
  GitBlameRequest,
  GitCommitFileSidesRequest,
  GitCommitFilesRequest,
  GitCommitFilesResult,
  GitCommitRequest,
  GitCommitResult,
  GitDiffRequest,
  GitDiffResult,
  GitFileDiff,
  GitFileDiffRequest,
  GitGraphRequest,
  GitGraphResult,
  GitLogRequest,
  GitLogResult,
  GitPathsRequest,
  GitRevealRequest,
  GitRootRequest,
  GitShowRequest,
  GitStatus,
  OpenDroppedPayload,
  OpenSelection,
  Preferences,
  RenameEntryRequest,
  ReplaceOutcome,
  ReplaceRequest,
  SaveSelection,
  SearchOutcome,
  SearchRequest,
  TerminalCreateRequest,
  TerminalCreateResult,
  TerminalExitEvent,
  TerminalResizeRequest,
  TerminalWriteRequest,
  TransferEntryRequest
} from '../../shared/protocol';

export interface RendererEditorAPI {
  chooseFile(): Promise<OpenSelection | null>;
  chooseFolder(): Promise<FolderSelection | null>;
  chooseSaveTarget(initial?: string): Promise<SaveSelection | null>;
  readDocument(payload: { id: string; uri: string; grantId: string }): Promise<OpenResult>;
  readDirectory(payload: { uri: string; grantId: string; cursor?: string }): Promise<DirectoryPage>;
  save(payload: SaveRequest): Promise<SaveOutcome>;
  stat(payload: { uri: string; grantId: string }): Promise<DiskStamp>;
  watch(payload: { documentId: string; uri: string; grantId: string }): Promise<string>;
  unwatch(watchId: string): Promise<void>;
  search(payload: SearchRequest): Promise<SearchOutcome>;
  cancelSearch(searchId: string): Promise<void>;
  /** 批量替换：写盘操作，失败项与成功项一并回传，不做跨文件回滚。 */
  replace(payload: ReplaceRequest): Promise<ReplaceOutcome>;
  revealEntry(payload: EntryRef): Promise<void>;
  renameEntry(payload: RenameEntryRequest): Promise<{ uri: string }>;
  createEntry(payload: CreateEntryRequest): Promise<{ uri: string }>;
  trashEntry(payload: EntryRef): Promise<void>;
  copyEntryPath(payload: CopyEntryPathRequest): Promise<string>;
  transferEntry(payload: TransferEntryRequest): Promise<{ uri: string }>;
  readPreferences(): Promise<Preferences>;
  writePreferences(preferences: Preferences): Promise<void>;
  listIconThemes(): Promise<IconThemeSummary[]>;
  loadIconTheme(themeId: string): Promise<IconTheme | null>;
  readClipboardText(): Promise<ClipboardText>;
  writeClipboardText(payload: ClipboardText): Promise<void>;
  gitStatus(payload: GitRootRequest): Promise<GitStatus>;
  gitWatch(payload: GitRootRequest, listener: (status: GitStatus) => void): () => void;
  gitDiff(payload: GitDiffRequest): Promise<GitDiffResult>;
  gitFileDiff(payload: GitFileDiffRequest): Promise<GitFileDiff>;
  gitLog(payload: GitLogRequest): Promise<GitLogResult>;
  gitBlame(payload: GitBlameRequest): Promise<GitBlameLine | null>;
  gitShow(payload: GitShowRequest): Promise<GitDiffResult>;
  gitGraph(payload: GitGraphRequest): Promise<GitGraphResult>;
  gitCommitFiles(payload: GitCommitFilesRequest): Promise<GitCommitFilesResult>;
  gitCommitFileSides(payload: GitCommitFileSidesRequest): Promise<GitFileDiff>;
  gitReveal(payload: GitRevealRequest): Promise<void>;
  gitStage(payload: GitPathsRequest): Promise<void>;
  gitUnstage(payload: GitPathsRequest): Promise<void>;
  gitDiscard(payload: GitPathsRequest): Promise<void>;
  gitCommit(payload: GitCommitRequest): Promise<GitCommitResult>;
  createTerminal(payload: TerminalCreateRequest): Promise<TerminalCreateResult>;
  writeTerminal(payload: TerminalWriteRequest): Promise<void>;
  resizeTerminal(payload: TerminalResizeRequest): Promise<void>;
  disposeTerminal(id: string): Promise<void>;
  onTerminalData(id: string, listener: (chunk: string) => void): () => void;
  onTerminalExit(id: string, listener: (event: TerminalExitEvent) => void): () => void;
  onExternal(documentId: string, listener: (value: ExternalChange) => void): () => void;
  onOpenDropped(listener: (payload: OpenDroppedPayload) => void): () => void;
  notifyReady(): void;
}

declare global {
  interface Window {
    editorAPI: RendererEditorAPI;
  }
}

export const editorAPI = window.editorAPI;
