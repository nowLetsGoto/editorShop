import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import crypto from 'node:crypto';
import {
  validateCopyEntryPathRequest,
  validateCreateEntryRequest,
  validateEntryRef,
  validateClipboardWrite,
  validateGitBlameRequest,
  validateGitCommitFilesRequest,
  validateGitCommitFileSidesRequest,
  validateGitCommitRequest,
  validateGitDiffRequest,
  validateGitFileDiffRequest,
  validateGitGraphRequest,
  validateGitLogRequest,
  validateGitPathsRequest,
  validateGitRevealRequest,
  validateGitRootRequest,
  validateGitShowRequest,
  validateGitWatchRequest,
  validateObject,
  validatePreferences,
  validateRenameEntryRequest,
  validateReplaceRequest,
  validateSaveRequest,
  validateSearchRequest,
  validateString,
  validateTerminalCreateRequest,
  validateTerminalResizeRequest,
  validateTerminalWriteRequest,
  validateTransferEntryRequest
} from './validators';
import { FileService } from '../services/file-service';
import { DirectoryService } from '../services/directory-service';
import { EntryService } from '../services/entry-service';
import { PreferencesService } from '../services/preferences-service';
import { SaveService } from '../services/save-service';
import { SearchService } from '../services/search-service';
import { ReplaceService } from '../services/replace-service';
import { TerminalService } from '../services/terminal-service';
import { WatchService } from '../services/watch-service';
import type { GitWatchService } from '../services/git-watch';
import type { IconThemeLoader } from '../icons/theme-loader';
import {
  commitGitChanges,
  discardGitPaths,
  readGitBlame,
  readGitCommitDiff,
  readGitCommitFileSides,
  readGitCommitFiles,
  readGitDiff,
  readGitFileDiff,
  readGitGraph,
  readGitLog,
  readGitStatus,
  revealGitPath,
  stageGitPaths,
  unstageGitPaths
} from '../services/git-service';
import { clipboardAdapter } from '../platform/clipboard';
import { dialogAdapter } from '../platform/dialog';
import { pathAdapter } from '../platform/path';
import { securityAdapter } from '../platform/security';
import { GrantRegistry } from '../grants/grant-registry';
import type { OpenSelection } from '../../shared/protocol';

interface WatchSubscription {
  ownerId: number;
  dispose: () => void;
}

export class IpcRouter {
  private readonly subscriptions = new Map<string, WatchSubscription>();
  private readonly watchedSenders = new Set<number>();
  // 终端会话的归属：窗口销毁时要把它开的 shell 一并回收，不能留孤儿进程。
  private readonly terminalOwners = new Map<string, number>();

  constructor(
    private readonly files: FileService,
    private readonly directories: DirectoryService,
    private readonly saves: SaveService,
    private readonly watches: WatchService,
    private readonly searches: SearchService,
    private readonly replaces: ReplaceService,
    private readonly entries: EntryService,
    private readonly preferences: PreferencesService,
    private readonly terminals: TerminalService,
    private readonly gitWatches: GitWatchService,
    private readonly grants: GrantRegistry,
    private readonly iconThemes: IconThemeLoader
  ) {}

  register(): void {
    ipcMain.handle('editor.chooseFiles', async (event) => {
      assertTrustedSender(event);
      return this.chooseFiles(event.sender);
    });

    ipcMain.handle('editor.chooseSaveTarget', async (event, initial: unknown) => {
      assertTrustedSender(event);
      if (initial !== undefined) validateString(initial);
      const uri = await dialogAdapter.chooseSaveTarget(typeof initial === 'string' ? initial : undefined);
      if (!uri) return null;
      // 授权归属发起对话框的窗口，窗口销毁时随其他会话资源一并回收。
      this.trackSender(event.sender);
      const selection = this.grants.grantForPath(uri, 'file', event.sender.id);
      return { uri: selection.uri, grantId: selection.grantId, expectedDisk: await this.files.stat(uri) };
    });

    ipcMain.handle('editor.readDocument', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateObject(payload);
      validateString(payload.id, 128);
      validateString(payload.uri);
      validateString(payload.grantId, 128);
      await this.grants.assert(payload.grantId, payload.uri, 'read');
      return this.files.open(payload.id, payload.uri);
    });

    ipcMain.handle('editor.readDirectory', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateObject(payload);
      validateString(payload.uri);
      validateString(payload.grantId, 128);
      if (payload.cursor !== undefined) validateString(payload.cursor, 32);
      await this.grants.assert(payload.grantId, payload.uri, 'read');
      return this.directories.page(payload.uri, typeof payload.cursor === 'string' ? payload.cursor : undefined);
    });

    ipcMain.handle('editor.save', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateSaveRequest(payload);
      await this.grants.assert(payload.target.grantId, payload.target.uri, 'write');
      return this.saves.save(payload);
    });

    ipcMain.handle('editor.stat', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateObject(payload);
      validateString(payload.uri);
      validateString(payload.grantId, 128);
      await this.grants.assert(payload.grantId, payload.uri, 'read');
      return this.files.stat(payload.uri);
    });

    ipcMain.handle('editor.watch', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateObject(payload);
      validateString(payload.documentId, 128);
      validateString(payload.uri);
      validateString(payload.grantId, 128);
      await this.grants.assert(payload.grantId, payload.uri, 'read');
      const watchId = crypto.randomUUID();
      const sender = event.sender;
      const unsubscribe = this.watches.subscribe(payload.documentId, payload.uri, (change) => {
        if (!sender.isDestroyed()) sender.send(`editor.external.${payload.documentId}`, change);
      });
      this.subscriptions.set(watchId, { ownerId: sender.id, dispose: unsubscribe });
      this.trackSender(sender);
      return watchId;
    });

    ipcMain.handle('editor.search', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateSearchRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return this.searches.search({
        searchId: payload.searchId,
        rootUri: payload.rootUri,
        options: payload.options
      });
    });

    ipcMain.handle('editor.cancelSearch', (event, payload: unknown) => {
      assertTrustedSender(event);
      validateObject(payload);
      validateString(payload.searchId, 128);
      this.searches.cancel(payload.searchId);
    });

    // 批量替换是真正的写盘操作：搜索只要 read 授权，这里必须 write。
    // 打开文件夹时签发的正是 write 授权，用户不需要再确认一次权限。
    ipcMain.handle('editor.replace', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateReplaceRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'write');
      return this.replaces.replace({
        replaceId: payload.replaceId,
        rootUri: payload.rootUri,
        options: payload.options,
        fileUris: payload.fileUris,
        excludeUris: payload.excludeUris
      });
    });

    ipcMain.handle('editor.readPreferences', (event) => {
      assertTrustedSender(event);
      return this.preferences.read();
    });

    ipcMain.handle('editor.writePreferences', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validatePreferences(payload);
      await this.preferences.write(payload);
    });

    // 图标主题：列表供设置页下拉，加载供渲染层解析。
    // 两者都不涉及文件授权——主题目录由主进程按固定 root 扫描，渲染层给不出任意路径。
    ipcMain.handle('editor.listIconThemes', (event) => {
      assertTrustedSender(event);
      return this.iconThemes.list();
    });

    ipcMain.handle('editor.loadIconTheme', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateString(payload, 256);
      // 加载失败返回 null：渲染层据此走内置矢量兜底，而不是让整个界面报错。
      return this.iconThemes.load(payload);
    });

    // 粘贴用：读取系统剪贴板。无入参、不涉及文件授权。
    ipcMain.handle('editor.readClipboardText', (event) => {
      assertTrustedSender(event);
      return { text: clipboardAdapter.readText() };
    });

    // 写剪贴板：只有 renderer 主动请求才写，用于「复制命令」「复制路径」这类显式动作。
    ipcMain.handle('editor.writeClipboardText', (event, payload: unknown) => {
      assertTrustedSender(event);
      validateClipboardWrite(payload);
      clipboardAdapter.writeText(payload.text);
    });

    // Git 读操作：只要求调用方持有该目录的 read 授权（write 授权天然满足）。
    ipcMain.handle('editor.gitStatus', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitRootRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      const status = await readGitStatus(payload.rootUri);
      // 顺手登记：紧接着由自己写入（暂存/提交）触发的监视事件重读到同样内容时会静默，
      // 不会把面板已经拿到的状态再推一遍。
      this.gitWatches.remember(payload.rootUri, status);
      return status;
    });

    /**
     * 订阅仓库变化：终端里跑的 git commit / git push 不经过本应用，
     * 光靠窗口焦点刷新不到（终端就在同一个窗口里，焦点从没离开）。
     * 主进程盯 `.git`，一变就重读状态并推回去。
     */
    ipcMain.handle('editor.gitWatch', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitWatchRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      const watchId = crypto.randomUUID();
      const sender = event.sender;
      const unsubscribe = this.gitWatches.subscribe(payload.rootUri, (status) => {
        if (!sender.isDestroyed()) sender.send(`editor.gitChanged.${watchId}`, { status });
      });
      this.subscriptions.set(watchId, { ownerId: sender.id, dispose: unsubscribe });
      this.trackSender(sender);
      return watchId;
    });

    ipcMain.handle('editor.gitDiff', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitDiffRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return readGitDiff(payload.rootUri, payload.path, payload.staged);
    });

    // 在 Finder 中定位：路径由主进程按仓库根解析，renderer 不传绝对路径。
    ipcMain.handle('editor.gitReveal', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitRevealRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return revealGitPath(payload.rootUri, payload.path);
    });

    // 文件的双侧内容：左侧是基线版本，右侧是改动后的版本，一次取回避免两边不同步。
    ipcMain.handle('editor.gitFileDiff', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitFileDiffRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return readGitFileDiff(payload.rootUri, payload.path, payload.staged);
    });

    ipcMain.handle('editor.gitLog', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitLogRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return readGitLog(payload.rootUri, payload.path, payload.limit);
    });

    ipcMain.handle('editor.gitBlame', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitBlameRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return (await readGitBlame(payload.rootUri, payload.fileUri, payload.line, payload.source, payload.revision)) ?? null;
    });

    ipcMain.handle('editor.gitShow', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitShowRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return readGitCommitDiff(payload.rootUri, payload.path, payload.hash);
    });

    ipcMain.handle('editor.gitGraph', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitGraphRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return readGitGraph(payload.rootUri, payload.limit);
    });

    ipcMain.handle('editor.gitCommitFiles', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitCommitFilesRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return readGitCommitFiles(payload.rootUri, payload.hash);
    });

    ipcMain.handle('editor.gitCommitFileSides', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitCommitFileSidesRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'read');
      return readGitCommitFileSides(payload.rootUri, payload.hash, payload.path);
    });

    // Git 写操作：暂存/提交/撤回都要 write 授权。打开文件夹时签发的就是 write 授权，
    // 所以这里直接用调用方手里的 grantId，不需要再向用户申请一次权限。
    ipcMain.handle('editor.gitStage', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitPathsRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'write');
      await stageGitPaths(payload.rootUri, payload.paths);
    });

    ipcMain.handle('editor.gitUnstage', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitPathsRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'write');
      await unstageGitPaths(payload.rootUri, payload.paths);
    });

    ipcMain.handle('editor.gitCommit', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitCommitRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'write');
      return commitGitChanges(payload.rootUri, payload.message, payload.stageAll ?? false);
    });

    // 撤回改动 = 用 HEAD 覆盖索引与工作区，属于破坏性写操作，同样要 write 授权。
    ipcMain.handle('editor.gitDiscard', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateGitPathsRequest(payload);
      await this.grants.assert(payload.grantId, payload.rootUri, 'write');
      await discardGitPaths(payload.rootUri, payload.paths);
    });

    ipcMain.handle('editor.createTerminal', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateTerminalCreateRequest(payload);
      await this.grants.assert(payload.grantId, payload.cwd, 'read');

      const sender = event.sender;
      this.trackSender(sender);
      const { id } = this.terminals.create(
        { cwd: payload.cwd, cols: payload.cols, rows: payload.rows, profile: payload.profile },
        {
          onData: (terminalId, chunk) => {
            if (!sender.isDestroyed()) sender.send(`editor.terminal.data.${terminalId}`, chunk);
          },
          onExit: (terminalId, code) => {
            this.terminalOwners.delete(terminalId);
            if (!sender.isDestroyed()) {
              sender.send(`editor.terminal.exit.${terminalId}`, { id: terminalId, code });
            }
          }
        }
      );
      this.terminalOwners.set(id, sender.id);
      return { id };
    });

    ipcMain.handle('editor.writeTerminal', (event, payload: unknown) => {
      assertTrustedSender(event);
      validateTerminalWriteRequest(payload);
      if (!this.hasTerminalAccess(event, payload.id)) return;
      this.terminals.write(payload.id, payload.data);
    });

    ipcMain.handle('editor.resizeTerminal', (event, payload: unknown) => {
      assertTrustedSender(event);
      validateTerminalResizeRequest(payload);
      if (!this.hasTerminalAccess(event, payload.id)) return;
      this.terminals.resize(payload.id, payload.cols, payload.rows);
    });

    ipcMain.handle('editor.disposeTerminal', (event, id: unknown) => {
      assertTrustedSender(event);
      validateString(id, 128);
      if (!this.hasTerminalAccess(event, id)) return;
      this.terminalOwners.delete(id);
      this.terminals.dispose(id);
    });

    ipcMain.handle('editor.revealEntry', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateEntryRef(payload);
      await this.grants.assert(payload.grantId, payload.uri, 'read');
      this.entries.reveal(payload.uri);
    });

    ipcMain.handle('editor.renameEntry', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateRenameEntryRequest(payload);
      await this.grants.assert(payload.grantId, payload.uri, 'write');
      return this.entries.rename(payload.uri, payload.newName);
    });

    ipcMain.handle('editor.createEntry', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateCreateEntryRequest(payload);
      await this.grants.assert(payload.grantId, payload.uri, 'write');
      return this.entries.create(payload.uri, payload.name, payload.kind);
    });

    ipcMain.handle('editor.trashEntry', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateEntryRef(payload);
      await this.grants.assert(payload.grantId, payload.uri, 'write');
      await this.entries.trash(payload.uri);
    });

    ipcMain.handle('editor.copyEntryPath', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateCopyEntryPathRequest(payload);
      await this.grants.assert(payload.grantId, payload.uri, 'read');
      // grant 已校验，但相对路径必须以 rootUri 为基准，仍复核一次归属（纵深防御）。
      if (!pathAdapter.inside(payload.rootUri, payload.uri)) throw new Error('路径不在当前文件夹内');
      return this.entries.copyPath(payload.uri, payload.rootUri, payload.mode);
    });

    ipcMain.handle('editor.transferEntry', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validateTransferEntryRequest(payload);
      await this.grants.assert(payload.grantId, payload.sourceUri, 'write');
      await this.grants.assert(payload.grantId, payload.targetDirectoryUri, 'write');
      return this.entries.transfer(payload.sourceUri, payload.targetDirectoryUri, payload.mode);
    });

    ipcMain.handle('editor.unwatch', (event, watchId: unknown) => {
      assertTrustedSender(event);
      validateString(watchId, 128);
      const subscription = this.subscriptions.get(watchId);
      if (subscription?.ownerId !== event.sender.id) throw new Error('无法释放其他窗口的文件监视器');
      subscription.dispose();
      this.subscriptions.delete(watchId);
    });
  }

  // 每个窗口只需登记一次销毁回调：文件监视与终端会话都靠它统一回收。
  private trackSender(sender: IpcMainInvokeEvent['sender']): void {
    if (this.watchedSenders.has(sender.id)) return;
    this.watchedSenders.add(sender.id);
    sender.once('destroyed', () => this.disposeSender(sender.id));
  }

  // 会话已结束时静默忽略（shell 可能刚退出，xterm 仍会补发写入）；跨窗口访问则明确拒绝。
  private hasTerminalAccess(event: IpcMainInvokeEvent, id: string): boolean {
    const owner = this.terminalOwners.get(id);
    if (owner === undefined) return false;
    if (owner !== event.sender.id) throw new Error('终端会话不属于当前窗口');
    return true;
  }

  private disposeSender(ownerId: number): void {
    for (const [watchId, subscription] of this.subscriptions) {
      if (subscription.ownerId !== ownerId) continue;
      subscription.dispose();
      this.subscriptions.delete(watchId);
    }
    for (const [terminalId, owner] of this.terminalOwners) {
      if (owner !== ownerId) continue;
      this.terminalOwners.delete(terminalId);
      this.terminals.dispose(terminalId);
    }
    this.watchedSenders.delete(ownerId);
    this.grants.revokeByOwner(ownerId);
  }

  /** 对话框可能一次选多个文件：每个路径各签发一份授权，渲染层据此逐个打开。 */
  private async chooseFiles(sender: IpcMainInvokeEvent['sender']): Promise<OpenSelection[]> {
    const uris = await dialogAdapter.chooseFiles();
    if (uris.length === 0) return [];
    this.trackSender(sender);
    return uris.map((uri) => this.grants.grantForPath(uri, 'file', sender.id));
  }
}

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  if (event.senderFrame !== event.sender.mainFrame || !securityAdapter.verifySender(event.senderFrame)) {
    throw new Error('不受信任的 IPC 调用来源');
  }
}
