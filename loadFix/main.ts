import { app, ipcMain, type WebContents, type WebFrameMain } from 'electron';
import path from 'node:path';
import { createWindow, registerAssetProtocol, registerSessionPolicy } from './window';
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
import { dialogAdapter } from './platform/dialog';
import { ptyFactory } from './platform/pty';
import { shellAdapter } from './platform/shell';
import { securityAdapter } from './platform/security';
import { GrantRegistry } from './grants/grant-registry';
import { dropOpen } from './drop-open';
import { IconThemeLoader } from './icons/theme-loader';
import { registerIconProtocol, registerIconScheme } from './icons/icon-protocol';
import { WindowManager } from './open/window-manager';
import { OpenRouter } from './open/open-router';
import type { ProcessMemoryMetric } from '../shared/protocol';

const MAX_OPEN_PATHS = 100;
const MAX_PATH_LENGTH = 4096;

// 冷启动的 open-file 早于 app.ready，且不会重放：监听必须在模块顶层完成，晚于 whenReady 就丢事件。
dropOpen.registerEarly();

// 自定义协议的注册必须先于 app.ready，与 window.ts 里的 app:// 同一条时序约束。
registerIconScheme();

// 拖放、对话框与窗口内拖入共用同一份授权表，多条入口签发的 grant 才能被同一套 assert 校验。
const grants = new GrantRegistry();
// 多窗口基础设施在模块顶层装配：IPC 处理器注册后就可能收到握手，必须先有实例。
const windowManager = new WindowManager(
  (position) => createWindow(position),
  undefined,
  (windowId) => grants.revokeByOwner(windowId)
);
const openRouter = new OpenRouter({ grants, windows: windowManager });

// 主→渲染握手的入站通道：每个窗口加载完成后报到，主进程据此投递该窗口排队的打开请求。
ipcMain.on('editor.rendererReady', (event) => {
  if (!isTrustedSender(event.sender, event.senderFrame)) return;
  windowManager.markRendererReady(event.sender);
});

// 渲染层打开/切换文件夹后上报工作区根：主进程用它判断空窗口复用与同目录聚焦。
ipcMain.on('editor.workspaceChanged', (event, uri: unknown) => {
  if (!isTrustedSender(event.sender, event.senderFrame)) return;
  const workspaceUri = typeof uri === 'string' && uri.length > 0 && uri.length <= MAX_PATH_LENGTH ? uri : undefined;
  windowManager.setWorkspace(event.sender, workspaceUri);
});

// 窗口内拖入文件/文件夹：渲染层取出真实路径后交给与 OS 拖放相同的打开路由器。
ipcMain.handle('editor.openPaths', async (event, paths: unknown) => {
  if (!isTrustedSender(event.sender, event.senderFrame)) throw new Error('不受信任的 IPC 调用来源');
  if (!isOpenPaths(paths)) throw new Error('无效的打开路径');
  const sourceWindowId = windowManager.recordForSender(event.sender)?.id;
  await openRouter.handlePaths(paths, sourceWindowId);
});

// 「打开文件夹」与拖入文件夹走同一套窗口规划：空窗口复用，已有工作区的窗口则新开窗口。
ipcMain.handle('editor.chooseFolder', async (event) => {
  if (!isTrustedSender(event.sender, event.senderFrame)) throw new Error('不受信任的 IPC 调用来源');
  const uri = await dialogAdapter.chooseFolder();
  if (!uri) return;
  await openRouter.handlePaths([uri], windowManager.recordForSender(event.sender)?.id);
});

// 「新建窗口」命令：只创建一个空窗口，不附带任何打开请求。
ipcMain.handle('editor.newWindow', (event) => {
  if (!isTrustedSender(event.sender, event.senderFrame)) throw new Error('不受信任的 IPC 调用来源');
  const windowId = windowManager.createWindowWith();
  windowManager.focusWindow(windowId);
});

// 内存诊断：按 Electron 进程粒度返回 working set 峰值/当前值，便于对比优化前后各进程开销。
ipcMain.handle('editor.processMetrics', (event): ProcessMemoryMetric[] => {
  if (!isTrustedSender(event.sender, event.senderFrame)) throw new Error('不受信任的 IPC 调用来源');
  return app.getAppMetrics().map((metric) => ({
    pid: metric.pid,
    type: metric.type,
    workingSetSize: metric.memory.workingSetSize,
    peakWorkingSetSize: metric.memory.peakWorkingSetSize,
    privateBytes: metric.memory.privateBytes
  }));
});

function isOpenPaths(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_OPEN_PATHS &&
    value.every((item) => typeof item === 'string' && item.length > 0 && item.length <= MAX_PATH_LENGTH);
}

/** 与 IpcRouter 相同的来源校验：只接受可信主框架页面，拒绝子框架与其他来源。 */
function isTrustedSender(sender: WebContents, senderFrame: WebFrameMain | null): boolean {
  return senderFrame === sender.mainFrame && securityAdapter.verifySender(senderFrame);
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
  // 内置资源随包发布到 dist/renderer 下（Vite 把 public/ 原样复制到 dist/renderer）。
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
  // 退出时统一关掉仓库监视器：fs.watch 句柄不关会让进程退不干净。
  app.on('before-quit', () => gitWatches.disposeAll());
}

app.whenReady().then(() => {
  registerAssetProtocol();
  registerSessionPolicy();
  registerApplicationServices();
  // 先建好初始空窗口，再开始消费启动前缓存的 open-file：多目录拖入时它会复用来打开第一个目录。
  windowManager.ensureWindow();
  dropOpen.start((paths) => openRouter.handlePaths(paths));
  // 点 Dock 图标：有窗口时显示并聚焦最后一个，没有窗口时补建一个空窗口。
  app.on('activate', () => windowManager.ensureWindow());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
