import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { DiskStamp, OpenResult, SaveOutcome, SaveRequest } from '../shared/document';
import type { IconTheme, IconThemeSummary } from '../shared/icon-theme';
import type {
  ClipboardText,
  CopyEntryPathRequest,
  CreateEntryRequest,
  DirectoryPage,
  EntryRef,
  ExternalChange,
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
  GitWatchEvent,
  OpenDroppedPayload,
  OpenSelection,
  Preferences,
  ProcessMemoryMetric,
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
} from '../shared/protocol';

const api = {
  chooseFiles: (): Promise<OpenSelection[]> => ipcRenderer.invoke('editor.chooseFiles'),
  /** 选择文件夹并由主进程按多窗口规则打开（空窗口复用，否则新开窗口）。 */
  chooseFolder: (): Promise<void> => ipcRenderer.invoke('editor.chooseFolder'),
  newWindow: (): Promise<void> => ipcRenderer.invoke('editor.newWindow'),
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
  replace: (payload: ReplaceRequest): Promise<ReplaceOutcome> => ipcRenderer.invoke('editor.replace', payload),
  revealEntry: (payload: EntryRef): Promise<void> => ipcRenderer.invoke('editor.revealEntry', payload),
  renameEntry: (payload: RenameEntryRequest): Promise<{ uri: string }> =>
    ipcRenderer.invoke('editor.renameEntry', payload),
  createEntry: (payload: CreateEntryRequest): Promise<{ uri: string }> =>
    ipcRenderer.invoke('editor.createEntry', payload),
  trashEntry: (payload: EntryRef): Promise<void> => ipcRenderer.invoke('editor.trashEntry', payload),
  copyEntryPath: (payload: CopyEntryPathRequest): Promise<string> =>
    ipcRenderer.invoke('editor.copyEntryPath', payload),
  transferEntry: (payload: TransferEntryRequest): Promise<{ uri: string }> =>
    ipcRenderer.invoke('editor.transferEntry', payload),
  readPreferences: (): Promise<Preferences> => ipcRenderer.invoke('editor.readPreferences'),
  writePreferences: (preferences: Preferences): Promise<void> =>
    ipcRenderer.invoke('editor.writePreferences', preferences),
  listIconThemes: (): Promise<IconThemeSummary[]> => ipcRenderer.invoke('editor.listIconThemes'),
  loadIconTheme: (themeId: string): Promise<IconTheme | null> =>
    ipcRenderer.invoke('editor.loadIconTheme', themeId),
  readClipboardText: (): Promise<ClipboardText> => ipcRenderer.invoke('editor.readClipboardText'),
  writeClipboardText: (payload: ClipboardText): Promise<void> =>
    ipcRenderer.invoke('editor.writeClipboardText', payload),
  gitStatus: (payload: GitRootRequest): Promise<GitStatus> =>
    ipcRenderer.invoke('editor.gitStatus', payload),
  /** 订阅仓库变化；返回取消订阅函数（内部会调用 editor.unwatch）。 */
  gitWatch(payload: GitRootRequest, listener: (status: GitStatus) => void): () => void {
    let watchId: string | undefined;
    let disposed = false;
    let remove: (() => void) | undefined;
    void ipcRenderer.invoke('editor.gitWatch', payload).then((id: string) => {
      // 订阅还没建立就已经被取消（窗口切了根目录）：立刻把它退掉，别留下孤儿监视器。
      if (disposed) {
        void ipcRenderer.invoke('editor.unwatch', id).catch(() => undefined);
        return;
      }
      watchId = id;
      const channel = `editor.gitChanged.${id}`;
      const callback = (_event: Electron.IpcRendererEvent, value: GitWatchEvent): void => listener(value.status);
      ipcRenderer.on(channel, callback);
      remove = () => ipcRenderer.removeListener(channel, callback);
    }).catch(() => undefined);
    return () => {
      disposed = true;
      remove?.();
      if (watchId) void ipcRenderer.invoke('editor.unwatch', watchId).catch(() => undefined);
    };
  },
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
    ipcRenderer.invoke('editor.gitStage', payload),  gitUnstage: (payload: GitPathsRequest): Promise<void> =>
    ipcRenderer.invoke('editor.gitUnstage', payload),
  gitDiscard: (payload: GitPathsRequest): Promise<void> =>
    ipcRenderer.invoke('editor.gitDiscard', payload),
  gitCommit: (payload: GitCommitRequest): Promise<GitCommitResult> =>
    ipcRenderer.invoke('editor.gitCommit', payload),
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
  },
  /**
   * 订阅主进程推送的 Dock 拖放打开请求；返回取消订阅函数。
   * 因果约束：必须先建立本订阅，再调用 notifyReady —— 否则主进程就绪时若队列里已有拖放路径，
   * 那一刻还没有监听者，这批路径就永远不会被投递到渲染层。
   */
  onOpenDropped(listener: (payload: OpenDroppedPayload) => void): () => void {
    const channel = 'editor.openDropped';
    const callback = (_event: Electron.IpcRendererEvent, value: OpenDroppedPayload): void => listener(value);
    ipcRenderer.on(channel, callback);
    return () => ipcRenderer.removeListener(channel, callback);
  },
  /** 告诉主进程渲染层已订阅完毕，可以投递缓存的拖放队列。 */
  notifyReady(): void {
    ipcRenderer.send('editor.rendererReady');
  },
  /** 上报当前窗口打开的工作区文件夹（null 表示没有文件夹），供主进程做多窗口路由。 */
  reportWorkspace(uri: string | null): void {
    ipcRenderer.send('editor.workspaceChanged', uri);
  },
  /** 窗口内拖入文件/文件夹：统一交给主进程分类并路由到窗口。 */
  openPaths(paths: string[]): Promise<void> {
    return ipcRenderer.invoke('editor.openPaths', paths);
  },
  /** 把拖入的 File 还原成磁盘路径（Electron 只在渲染层暴露 File 对象）。 */
  getPathForFile(file: File): string {
    return webUtils.getPathForFile(file);
  },
  /** 内存诊断：返回各 Electron 进程的 working set / private 内存明细（开发排查用）。 */
  getProcessMetrics(): Promise<ProcessMemoryMetric[]> {
    return ipcRenderer.invoke('editor.processMetrics');
  }
};

contextBridge.exposeInMainWorld('editorAPI', api);
