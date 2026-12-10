import { contextBridge, ipcRenderer } from 'electron';
import type { DiskStamp, OpenResult, SaveOutcome, SaveRequest } from '../shared/document';
import type {
  ClipboardText,
  CopyEntryPathRequest,
  DirectoryPage,
  EntryRef,
  ExtensionInstallRequest,
  ExtensionSearchRequest,
  ExtensionSearchResult,
  ExtensionHostEvent,
  ExtensionCodeLens,
  ActiveEditorState,
  ExtensionLanguageRequest,
  ExtensionLanguageResult,
  ExtensionRuntimeState,
  ExtensionSettingsSection,
  ExtensionSettingUpdateRequest,
  ExtensionTreeNode,
  DeclarativeBundle,
  InstalledExtensionDto,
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
  GitWriteGrantRequest,
  GitWriteGrantResult,
  OpenSelection,
  Preferences,
  RenameEntryRequest,
  SaveSelection,
  SearchOutcome,
  SearchRequest,
  TerminalCreateRequest,
  TerminalCreateResult,
  DebugEventDto,
  DocumentChangeNotice,
  DocumentSaveNotice,
  ExtensionTerminalEvent,
  ExtensionTextEdit,
  TerminalExitEvent,
  TerminalResizeRequest,
  TerminalWriteRequest,
  TransferEntryRequest
} from '../shared/protocol';

const api = {
  chooseFile: (): Promise<OpenSelection | null> => ipcRenderer.invoke('editor.chooseFile'),
  chooseFolder: (): Promise<FolderSelection | null> => ipcRenderer.invoke('editor.chooseFolder'),
  chooseSaveTarget: (initial?: string): Promise<SaveSelection | null> =>
    ipcRenderer.invoke('editor.chooseSaveTarget', initial),
  readDocument: (payload: { id: string; uri: string; grantId: string }): Promise<OpenResult> =>
    ipcRenderer.invoke('editor.readDocument', payload),
  readDirectory: (payload: { uri: string; grantId: string; cursor?: string }): Promise<DirectoryPage> =>
    ipcRenderer.invoke('editor.readDirectory', payload),
  save: (payload: SaveRequest): Promise<SaveOutcome> => ipcRenderer.invoke('editor.save', payload),
  stat: (payload: { uri: string; grantId: string }): Promise<DiskStamp> =>
    ipcRenderer.invoke('editor.stat', payload),
  watch: (payload: { documentId: string; uri: string; grantId: string }): Promise<string> =>
    ipcRenderer.invoke('editor.watch', payload),
  unwatch: (watchId: string): Promise<void> => ipcRenderer.invoke('editor.unwatch', watchId),
  search: (payload: SearchRequest): Promise<SearchOutcome> => ipcRenderer.invoke('editor.search', payload),
  cancelSearch: (searchId: string): Promise<void> => ipcRenderer.invoke('editor.cancelSearch', { searchId }),
  revealEntry: (payload: EntryRef): Promise<void> => ipcRenderer.invoke('editor.revealEntry', payload),
  renameEntry: (payload: RenameEntryRequest): Promise<{ uri: string }> =>
    ipcRenderer.invoke('editor.renameEntry', payload),
  trashEntry: (payload: EntryRef): Promise<void> => ipcRenderer.invoke('editor.trashEntry', payload),
  copyEntryPath: (payload: CopyEntryPathRequest): Promise<string> =>
    ipcRenderer.invoke('editor.copyEntryPath', payload),
  transferEntry: (payload: TransferEntryRequest): Promise<{ uri: string }> =>
    ipcRenderer.invoke('editor.transferEntry', payload),
  readPreferences: (): Promise<Preferences> => ipcRenderer.invoke('editor.readPreferences'),
  writePreferences: (preferences: Preferences): Promise<void> =>
    ipcRenderer.invoke('editor.writePreferences', preferences),
  readClipboardText: (): Promise<ClipboardText> => ipcRenderer.invoke('editor.readClipboardText'),
  writeClipboardText: (payload: ClipboardText): Promise<void> =>
    ipcRenderer.invoke('editor.writeClipboardText', payload),
  searchExtensions: (payload: ExtensionSearchRequest): Promise<ExtensionSearchResult> =>
    ipcRenderer.invoke('editor.searchExtensions', payload),
  listInstalledExtensions: (): Promise<InstalledExtensionDto[]> =>
    ipcRenderer.invoke('editor.listInstalledExtensions'),
  repairExtensions: (): Promise<string[]> =>
    ipcRenderer.invoke('editor.repairExtensions'),
  readExtensionIcon: (url: string): Promise<{ dataUrl?: string }> =>
    ipcRenderer.invoke('editor.readExtensionIcon', { url }),
  listExtensionBundles: (): Promise<DeclarativeBundle[]> =>
    ipcRenderer.invoke('editor.listExtensionBundles'),
  installExtension: (payload: ExtensionInstallRequest): Promise<InstalledExtensionDto> =>
    ipcRenderer.invoke('editor.installExtension', payload),
  uninstallExtension: (id: string): Promise<void> =>
    ipcRenderer.invoke('editor.uninstallExtension', { id }),
  activateExtension: (payload: { id: string; workspaceRoot?: string }): Promise<ExtensionRuntimeState> =>
    ipcRenderer.invoke('editor.activateExtension', payload),
  listExtensionSettings: (): Promise<ExtensionSettingsSection[]> =>
    ipcRenderer.invoke('editor.listExtensionSettings'),
  updateExtensionSetting: (payload: ExtensionSettingUpdateRequest): Promise<{ values: Record<string, unknown> }> =>
    ipcRenderer.invoke('editor.updateExtensionSetting', payload),
  listExtensionRuntime: (): Promise<ExtensionRuntimeState[]> =>
    ipcRenderer.invoke('editor.listExtensionRuntime'),
  runExtensionCommand: (command: string): Promise<{ messages: string[] }> =>
    ipcRenderer.invoke('editor.runExtensionCommand', { command }),
  readExtensionTree: (viewId: string, handle: number[]): Promise<ExtensionTreeNode[]> =>
    ipcRenderer.invoke('editor.extensionTree', { viewId, handle }),
  requestLanguage: (payload: ExtensionLanguageRequest): Promise<ExtensionLanguageResult> =>
    ipcRenderer.invoke('editor.languageRequest', payload),
  requestCodeLens: (payload: { languageId: string; uri: string; text: string }): Promise<ExtensionCodeLens[]> =>
    ipcRenderer.invoke('editor.codeLens', payload),
  formatDocument: (payload: {
    languageId: string;
    uri: string;
    text: string;
    tabSize: number;
    insertSpaces: boolean;
  }): Promise<ExtensionTextEdit[]> => ipcRenderer.invoke('editor.formatDocument', payload),
  setActiveEditor: (state: ActiveEditorState | null): Promise<void> =>
    ipcRenderer.invoke('editor.setActiveEditor', state),
  postWebviewMessage: (panelId: string, message: unknown): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('editor.webviewMessage', { panelId, message }),
  disposeWebview: (panelId: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('editor.disposeWebview', { panelId }),
  respondExtensionRequest: (requestId: string, result: unknown): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('editor.respondExtensionRequest', { requestId, result }),
  updateEditorSelection: (uri: string, line: number, column: number): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('editor.updateEditorSelection', { uri, line, column }),
  notifyDocumentChanged: (notice: DocumentChangeNotice): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('editor.documentChanged', notice),
  notifyWillSave: (notice: DocumentSaveNotice): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('editor.willSaveDocument', notice),
  notifyDocumentSaved: (notice: DocumentSaveNotice): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('editor.documentSaved', notice),
  onExtensionEvent(listener: (event: ExtensionHostEvent) => void): () => void {
    const channel = 'editor.extension.event';
    const callback = (_event: Electron.IpcRendererEvent, value: ExtensionHostEvent): void => listener(value);
    ipcRenderer.on(channel, callback);
    return () => ipcRenderer.removeListener(channel, callback);
  },
  gitStatus: (payload: GitRootRequest): Promise<GitStatus> =>
    ipcRenderer.invoke('editor.gitStatus', payload),
  gitDiff: (payload: GitDiffRequest): Promise<GitDiffResult> =>
    ipcRenderer.invoke('editor.gitDiff', payload),
  gitFileDiff: (payload: GitFileDiffRequest): Promise<GitFileDiff> =>
    ipcRenderer.invoke('editor.gitFileDiff', payload),
  gitLog: (payload: GitLogRequest): Promise<GitLogResult> =>
    ipcRenderer.invoke('editor.gitLog', payload),
  gitBlame: (payload: GitBlameRequest): Promise<GitBlameLine | null> =>
    ipcRenderer.invoke('editor.gitBlame', payload),
  gitShow: (payload: GitShowRequest): Promise<GitDiffResult> =>
    ipcRenderer.invoke('editor.gitShow', payload),
  gitReveal: (payload: GitRevealRequest): Promise<void> => ipcRenderer.invoke('editor.gitReveal', payload),
  gitGraph: (payload: GitGraphRequest): Promise<GitGraphResult> =>
    ipcRenderer.invoke('editor.gitGraph', payload),
  gitCommitFiles: (payload: GitCommitFilesRequest): Promise<GitCommitFilesResult> =>
    ipcRenderer.invoke('editor.gitCommitFiles', payload),
  gitCommitFileSides: (payload: GitCommitFileSidesRequest): Promise<GitFileDiff> =>
    ipcRenderer.invoke('editor.gitCommitFileSides', payload),
  gitStage: (payload: GitPathsRequest): Promise<void> =>
    ipcRenderer.invoke('editor.gitStage', payload),
  gitUnstage: (payload: GitPathsRequest): Promise<void> =>
    ipcRenderer.invoke('editor.gitUnstage', payload),
  gitDiscard: (payload: GitPathsRequest): Promise<void> =>
    ipcRenderer.invoke('editor.gitDiscard', payload),
  gitCommit: (payload: GitCommitRequest): Promise<GitCommitResult> =>
    ipcRenderer.invoke('editor.gitCommit', payload),
  gitRequestWriteGrant: (payload: GitWriteGrantRequest): Promise<GitWriteGrantResult> =>
    ipcRenderer.invoke('editor.gitRequestWriteGrant', payload),
  createTerminal: (payload: TerminalCreateRequest): Promise<TerminalCreateResult> =>
    ipcRenderer.invoke('editor.createTerminal', payload),
  writeTerminal: (payload: TerminalWriteRequest): Promise<void> =>
    ipcRenderer.invoke('editor.writeTerminal', payload),
  resizeTerminal: (payload: TerminalResizeRequest): Promise<void> =>
    ipcRenderer.invoke('editor.resizeTerminal', payload),
  disposeTerminal: (id: string): Promise<void> => ipcRenderer.invoke('editor.disposeTerminal', id),
  onTerminalData(id: string, listener: (chunk: string) => void): () => void {
    const channel = `editor.terminal.data.${id}`;
    const callback = (_event: Electron.IpcRendererEvent, chunk: string): void => listener(chunk);
    ipcRenderer.on(channel, callback);
    return () => ipcRenderer.removeListener(channel, callback);
  },
  onDebugEvent(listener: (event: DebugEventDto) => void): () => void {
    const callback = (_event: Electron.IpcRendererEvent, value: DebugEventDto): void => listener(value);
    ipcRenderer.on('editor.debugEvent', callback);
    return () => ipcRenderer.removeListener('editor.debugEvent', callback);
  },
  debugRequest: (payload: {
    sessionId: string;
    command: string;
    arguments?: Record<string, unknown>;
  }): Promise<unknown> => ipcRenderer.invoke('editor.debugRequest', payload),
  debugStop: (payload: { sessionId: string }): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('editor.debugStop', payload),
  onExtensionTerminal(listener: (event: ExtensionTerminalEvent) => void): () => void {
    const callback = (_event: Electron.IpcRendererEvent, value: ExtensionTerminalEvent): void => listener(value);
    ipcRenderer.on('editor.extensionTerminal', callback);
    return () => ipcRenderer.removeListener('editor.extensionTerminal', callback);
  },
  onTerminalExit(id: string, listener: (event: TerminalExitEvent) => void): () => void {
    const channel = `editor.terminal.exit.${id}`;
    const callback = (_event: Electron.IpcRendererEvent, value: TerminalExitEvent): void => listener(value);
    ipcRenderer.on(channel, callback);
    return () => ipcRenderer.removeListener(channel, callback);
  },
  onExternal(documentId: string, listener: (value: ExternalChange) => void): () => void {
    const channel = `editor.external.${documentId}`;
    const callback = (_event: Electron.IpcRendererEvent, value: ExternalChange): void => listener(value);
    ipcRenderer.on(channel, callback);
    return () => ipcRenderer.removeListener(channel, callback);
  }
};

contextBridge.exposeInMainWorld('editorAPI', api);
