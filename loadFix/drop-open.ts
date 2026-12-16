import { app, BrowserWindow, type WebContents } from 'electron';
import fs from 'node:fs/promises';
import { presentWindow } from './window-presenter';
import type { GrantKind, GrantRegistry } from './grants/grant-registry';
import type { OpenDroppedPayload } from '../shared/protocol';

/**
 * macOS Dock 拖放打开协调器：接管 open-file，把路径转成已授权载荷推给渲染层。
 *
 * 四个由系统时序决定、必须写在这里的细节：
 * 1. open-file 必须在模块顶层注册（早于 app.whenReady）：冷启动时系统会在 ready 之前派发，
 *    晚注册就再也收不到这批事件——事件既不缓存也不重放，文件会直接丢掉。
 * 2. 必须等渲染层握手（editor.rendererReady）才能投递：收到事件时主进程只有路径，
 *    还没有可发送的 WebContents；因此先入队，握手后再 flush。
 * 3. 一次拖 N 项会触发 N 次 open-file，而本编辑器是单根模型（一次只打开一个文件/文件夹），
 *    所以只给第一个有效条目建授权，其余计入 ignoredCount，让 UI 能提示忽略了多项。
 * 4. 投递前必须把窗口抬到前台：拖放可能发生在应用被 Cmd+H 隐藏、最小化或被别的窗口压住时，
 *    否则文件虽已打开，用户却看不到任何变化，只能再点一次 Dock 图标——那正是「拖了没反应」的由来。
 */
export class DropOpenCoordinator {
  /** 待投递的路径队列；握手前只进不出，冷启动事件也不会丢。 */
  private pending: string[] = [];
  /** 微批定时器：同一 run loop 内多次 open-file 只排一次 flush。 */
  private timer: ReturnType<typeof setTimeout> | undefined;
  private grants: GrantRegistry | undefined;
  private ensureWindow: (() => void) | undefined;
  private sender: WebContents | undefined;

  /** 注册系统级 open-file 监听；调用方必须在 app.whenReady() 之前调用本方法。 */
  registerEarly(): void {
    app.on('open-file', (event, filePath) => {
      // 不吞掉事件的话 macOS 会继续默认打开流程，可能重复派发甚至弹出系统提示。
      event.preventDefault();
      this.pending.push(filePath);
      this.scheduleFlush();
    });
  }

  /** 注入建授权与补窗口的依赖（窗口/渲染就绪属于主进程职责，不塞进 IpcRouter）。 */
  attach(grants: GrantRegistry, ensureWindow: () => void): void {
    this.grants = grants;
    this.ensureWindow = ensureWindow;
  }

  /** 记录已完成握手的渲染层，并立刻尝试投递排队中的拖放。 */
  markRendererReady(sender: WebContents): void {
    this.sender = sender;
    void this.flush();
  }

  /** 清掉旧定时器再设新的：把同一 run loop 内的 N 次 open-file 合并成一次 flush。 */
  private scheduleFlush(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, 0);
  }

  /** 判类型、为首个有效条目建授权并推送；没有接收方时队列原样保留。 */
  private async flush(): Promise<void> {
    if (this.pending.length === 0 || !this.grants) return;

    // 握手是投递闸门：渲染层还没就绪（冷启动早期）或窗口已被关掉时，路径只能留在队列。
    // 窗口全关时补建一个，用户才能看见应用起来；已有窗口说明只是渲染层在重载，别多事。
    // 无论哪种，本条路径都留到下一次握手，由那次 flush 真正投递——不丢，也不会重复建授权。
    if (!this.sender || this.sender.isDestroyed()) {
      if (this.ensureWindow && BrowserWindow.getAllWindows().length === 0) this.ensureWindow();
      return;
    }

    const sender = this.sender;
    const paths = this.pending;
    // 先取走：flush 期间新到的 open-file 进入新队列，由下一轮 timer 处理，不重复也不丢失。
    this.pending = [];

    const { selected, ignoredCount } = await this.pickFirstOpenable(paths);
    if (!selected) return;

    try {
      const { uri, grantId } = this.grants.grantForPath(selected.uri, selected.kind);
      // 等待 stat 期间窗口可能已销毁，发送前再确认一次，避免对已释放的 WebContents 发消息。
      if (sender.isDestroyed()) return;
      // 先把窗口送到用户眼前再投递：拖放常发生在应用被隐藏、最小化或被压住时，
      // 不置前的话文件确实打开了，界面上却看不出任何变化，用户只能再点一次 Dock 图标。
      // 取不到窗口（极端时序下已销毁）不影响打开，因此不阻断 send。
      presentWindowOf(sender);
      sender.send('editor.openDropped', { uri, grantId, kind: selected.kind, ignoredCount } satisfies OpenDroppedPayload);
    } catch (error) {
      // 建授权或 IPC 异常只记录：这是系统事件回调，不能让异常冒到顶层打断应用。
      console.error('[drop-open] 投递拖放条目失败:', error);
    }
  }

  /**
   * 从一批路径里挑出唯一要打开的条目，并把其余计入 ignoredCount。
   * 单根模型只认第一个有效条目；单条 stat 失败或非常规条目（管道、设备节点）只跳过自己，
   * 既不能阻断同批其他路径，也不能让异常冒到系统事件回调的顶层。
   */
  private async pickFirstOpenable(paths: string[]): Promise<{ selected: SelectedEntry | null; ignoredCount: number }> {
    let selected: SelectedEntry | null = null;
    let ignoredCount = 0;

    for (const uri of paths) {
      const kind = await statKind(uri);
      // 第一个有效条目占位，之后的所有条目（无论有效与否）都归入忽略计数。
      if (!kind || selected) {
        ignoredCount += 1;
        continue;
      }
      selected = { uri, kind };
    }
    return { selected, ignoredCount };
  }
}

type SelectedEntry = { uri: string; kind: GrantKind };

/** 判定条目类型；读不到（刚被删除、无权限）或既非文件也非目录时返回 null，由调用方计入忽略。 */
async function statKind(uri: string): Promise<GrantKind | null> {
  try {
    const stats = await fs.stat(uri);
    if (stats.isFile()) return 'file';
    if (stats.isDirectory()) return 'directory';
    return null;
  } catch (error) {
    console.error('[drop-open] 无法读取拖放条目:', uri, error);
    return null;
  }
}

/** 由 WebContents 反查所属窗口并置前；窗口已销毁时静默跳过——纯展示副作用，不该影响打开。 */
function presentWindowOf(sender: WebContents): void {
  const window = BrowserWindow.fromWebContents(sender);
  if (window) presentWindow(window);
}

/** 全局唯一协调器：OS 事件与待投递队列都只能有一份。 */
export const dropOpen = new DropOpenCoordinator();
