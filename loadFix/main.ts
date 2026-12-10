import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { createWindow, registerAssetProtocol } from './window';
import { registerWebviewProtocol, registerWebviewScheme } from './webview-protocol';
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
import { installExtensionTerminalBridge } from './extensions/terminal-bridge';
import { DebugService } from './debug/debug-service';
import { installDebugBridge } from './debug/debug-bridge';

function registerApplicationServices(): void {
  const files = new FileService();
  const directories = new DirectoryService();
  // 登录 shell 会由系统 rc 补全 PATH，GUI 进程继承的极简 PATH 不会影响终端里的命令。
  const terminals = new TerminalService(ptyFactory, process.env.SHELL ?? '/bin/zsh', process.env);
  // 调试服务要同时被 IPC 路由与扩展宿主使用，所以在装配路由之前先建好。
  const debug = new DebugService();
  const router = new IpcRouter(
    files,
    directories,
    new SaveService(files),
    new WatchService(),
    new SearchService(directories),
    new EntryService(shellAdapter, clipboardAdapter),
    new PreferencesService(path.join(app.getPath('userData'), 'preferences.json')),
    terminals,
    new GrantRegistry(),
    debug
  );
  router.register();
  installExtensionTerminalBridge(terminals);
  installDebugBridge(debug);
  // 退出时杀掉所有调试适配器，避免留下孤儿子进程。
  app.on('will-quit', () => debug.disposeAll());
}

// 自定义协议必须在 ready 之前声明特权。
registerWebviewScheme();

app.whenReady().then(() => {
  registerAssetProtocol();
  registerWebviewProtocol();
  registerApplicationServices();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
