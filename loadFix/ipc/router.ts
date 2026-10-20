import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import crypto from 'node:crypto';
import {
  validateCopyEntryPathRequest,
  validateEntryRef,
  validateObject,
  validatePreferences,
  validateRenameEntryRequest,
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
import { TerminalService } from '../services/terminal-service';
import { WatchService } from '../services/watch-service';
import { clipboardAdapter } from '../platform/clipboard';
import { dialogAdapter } from '../platform/dialog';
import { pathAdapter } from '../platform/path';
import { securityAdapter } from '../platform/security';
import { GrantRegistry } from '../grants/grant-registry';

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
    private readonly entries: EntryService,
    private readonly preferences: PreferencesService,
    private readonly terminals: TerminalService,
    private readonly grants: GrantRegistry
  ) {}

  register(): void {
    ipcMain.handle('editor.chooseFile', (event) => {
      assertTrustedSender(event);
      return this.choose('file');
    });

    ipcMain.handle('editor.chooseFolder', (event) => {
      assertTrustedSender(event);
      return this.choose('folder');
    });

    ipcMain.handle('editor.chooseSaveTarget', async (event, initial: unknown) => {
      assertTrustedSender(event);
      if (initial !== undefined) validateString(initial);
      const uri = await dialogAdapter.chooseSaveTarget(typeof initial === 'string' ? initial : undefined);
      if (!uri) return null;
      const grant = this.grants.create(uri, 'write', 'file');
      return { uri, grantId: grant.id, expectedDisk: await this.files.stat(uri) };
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

    ipcMain.handle('editor.readPreferences', (event) => {
      assertTrustedSender(event);
      return this.preferences.read();
    });

    ipcMain.handle('editor.writePreferences', async (event, payload: unknown) => {
      assertTrustedSender(event);
      validatePreferences(payload);
      await this.preferences.write(payload);
    });

    // 粘贴用：读取系统剪贴板。无入参、不涉及文件授权。
    ipcMain.handle('editor.readClipboardText', (event) => {
      assertTrustedSender(event);
      return { text: clipboardAdapter.readText() };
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
  }

  private async choose(kind: 'file' | 'folder'): Promise<{ grantId: string; uri: string } | null> {
    const uri = kind === 'file' ? await dialogAdapter.chooseFile() : await dialogAdapter.chooseFolder();
    if (!uri) return null;
    const grant = this.grants.create(uri, 'write', kind === 'file' ? 'file' : 'directory');
    return { grantId: grant.id, uri };
  }
}

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  if (event.senderFrame !== event.sender.mainFrame || !securityAdapter.verifySender(event.senderFrame)) {
    throw new Error('不受信任的 IPC 调用来源');
  }
}
