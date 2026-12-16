import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { createWindow, registerAssetProtocol } from './window';
import { presentWindow } from './window-presenter';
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
import { securityAdapter } from './platform/security';
import { GrantRegistry } from './grants/grant-registry';
import { dropOpen } from './drop-open';

// 冷启动的 open-file 早于 app.ready，且不会重放：监听必须在模块顶层完成，晚于 whenReady 就丢事件。
dropOpen.registerEarly();

// 拖放与对话框选择共用同一份授权表，两条入口签发的 grant 才能被同一套 assert 校验。
const grants = new GrantRegistry();

// 主→渲染握手的入站通道：renderer 加载完成后报到，主进程才知道往哪里投递 OS 事件。
// 与 router 的 IPC 能力校验保持一致：只接受主框架、且 URL 可信的页面。
ipcMain.on('editor.rendererReady', (event) => {
  if (event.senderFrame !== event.sender.mainFrame || !securityAdapter.verifySender(event.senderFrame)) return;
  dropOpen.markRendererReady(event.sender);
});

/**
 * 保证有窗口可用并返回它：已有就复用，没有就新建。
 * 只做「拿到一个窗口」；要不要抬到前台由调用方按场景决定。
 */
function ensureWindow(): BrowserWindow {
  return BrowserWindow.getAllWindows()[0] ?? createWindow();
}

function registerApplicationServices(): void {
  const files = new FileService();
  const directories = new DirectoryService();
  // 登录 shell 会由系统 rc 补全 PATH，GUI 进程继承的极简 PATH 不会影响终端里的命令。
  const terminals = new TerminalService(ptyFactory, process.env.SHELL ?? '/bin/zsh', process.env);
  const router = new IpcRouter(
    files,
    directories,
    new SaveService(files),
    new WatchService(),
    new SearchService(directories),
    new EntryService(shellAdapter, clipboardAdapter),
    new PreferencesService(path.join(app.getPath('userData'), 'preferences.json')),
    terminals,
    grants
  );
  router.register();
  // 握手前 dropOpen 只排队；这里补上建授权与补窗口两个依赖。
  dropOpen.attach(grants, ensureWindow);
}

app.whenReady().then(() => {
  registerAssetProtocol();
  registerApplicationServices();
  createWindow();
  // 点 Dock 图标要能看见窗口：可能已最小化、被别的应用压住，或应用正被 Cmd+H 隐藏，
  // 所以「补窗口」和「抬前台」两件事一起做。
  app.on('activate', () => presentWindow(ensureWindow()));
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
