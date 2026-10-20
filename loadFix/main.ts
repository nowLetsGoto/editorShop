import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { createWindow, registerAssetProtocol } from './window';
import { IpcRouter } from './ipc/router';
import { FileService } from './services/file-service';
import { DirectoryService } from './services/directory-service';
import { PreferencesService } from './services/preferences-service';
import { SaveService } from './services/save-service';
import { SearchService } from './services/search-service';
import { EntryService } from './services/entry-service';
import { TerminalService } from './services/terminal-service';
import { WatchService } from './services/watch-service';
import { clipboardAdapter } from './platform/clipboard';
import { ptyFactory } from './platform/pty';
import { shellAdapter } from './platform/shell';
import { GrantRegistry } from './grants/grant-registry';

function registerApplicationServices(): void {
  const files = new FileService();
  const directories = new DirectoryService();
  const router = new IpcRouter(
    files,
    directories,
    new SaveService(files),
    new WatchService(),
    new SearchService(directories),
    new EntryService(shellAdapter, clipboardAdapter),
    new PreferencesService(path.join(app.getPath('userData'), 'preferences.json')),
    // 登录 shell 会由系统 rc 补全 PATH，GUI 进程继承的极简 PATH 不会影响终端里的命令。
    new TerminalService(ptyFactory, process.env.SHELL ?? '/bin/zsh', process.env),
    new GrantRegistry()
  );
  router.register();
}

app.whenReady().then(() => {
  registerAssetProtocol();
  registerApplicationServices();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
