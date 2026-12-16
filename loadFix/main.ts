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
import { ReplaceService } from './services/replace-service';
import { EntryService } from './services/entry-service';
import { TerminalService } from './services/terminal-service';
import { WatchService } from './services/watch-service';
import { GitWatchService } from './services/git-watch';
import { readGitStatus, resolveGitDirectories } from './services/git-service';
import { clipboardAdapter } from './platform/clipboard';
import { ptyFactory } from './platform/pty';
import { shellAdapter } from './platform/shell';
import { securityAdapter } from './platform/security';
import { GrantRegistry } from './grants/grant-registry';
import { dropOpen } from './drop-open';
import { IconThemeLoader } from './icons/theme-loader';
import { registerIconProtocol, registerIconScheme } from './icons/icon-protocol';

// 冷启动的 open-file 早于 app.ready，且不会重放：监听必须在模块顶层完成，晚于 whenReady 就丢事件。
dropOpen.registerEarly();

// 自定义协议的注册必须先于 app.ready，与 window.ts 里的 app:// 同一条时序约束。
registerIconScheme();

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
  // 仓库目录监视：终端里的 git commit/push 不经过本应用，只能靠盯 .git 发现改动。
  // 只在有窗口订阅时建立，最后一个订阅者离开即关闭，空闲时不持有任何句柄。
  const gitWatches = new GitWatchService({
    resolveDirectories: resolveGitDirectories,
    readStatus: readGitStatus
  });

  // 图标主题的两个 root：用户目录可覆盖同名内置主题，两者走同一套加载器。
  // 内置资源随包发布到 dist/renderer 下（Vite 把 public/ 原样复制过去）。
  const iconThemes = new IconThemeLoader({
    user: path.join(app.getPath('userData'), 'icon-themes'),
    builtin: path.join(app.getAppPath(), 'dist/renderer/icon-themes')
  });
  registerIconProtocol(iconThemes);

  const router = new IpcRouter(
    files,
    directories,
    new SaveService(files),
    new WatchService(),
    new SearchService(directories),
    new ReplaceService(directories),
    new EntryService(shellAdapter, clipboardAdapter),
    // 偏好服务需要感知可用主题，才能在读取时把已失效的 iconTheme 归一为默认值。
    new PreferencesService(path.join(app.getPath('userData'), 'preferences.json'), () => iconThemes.list()),
    terminals,
    gitWatches,
    grants,
    iconThemes
  );
  router.register();
  // 握手前 dropOpen 只排队；这里补上建授权与补窗口两个依赖。
  dropOpen.attach(grants, ensureWindow);
  // 退出时统一关掉仓库监视器：fs.watch 句柄不关会让进程退不干净。
  app.on('before-quit', () => gitWatches.disposeAll());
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
