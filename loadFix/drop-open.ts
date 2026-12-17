import { app } from 'electron';

/**
 * macOS Dock/Finder 拖放协调器：只负责把系统 open-file 事件合并成路径批次。
 *
 * 两个时序约束必须在这里保证：
 * 1. open-file 必须在模块顶层注册（早于 app.whenReady）：冷启动时系统会在 ready 之前派发，
 *    晚注册就再也收不到这批事件——事件既不缓存也不重放，文件会直接丢掉。
 * 2. 同一 run loop 内一次拖 N 项会触发 N 次 open-file，微批合并成一次 onPaths 调用，
 *    由 OpenRouter 统一规划窗口，避免逐个条目竞争窗口状态。
 */
export class DropOpenCoordinator {
  /** 待提交的路径队列；start 之前只进不出，冷启动事件也不会丢。 */
  private pending: string[] = [];
  /** 微批定时器：同一 run loop 内多次 open-file 只排一次 flush。 */
  private timer: ReturnType<typeof setTimeout> | undefined;
  private onPaths: ((paths: string[]) => void | Promise<void>) | undefined;

  /** 注册系统级 open-file 监听；调用方必须在 app.whenReady() 之前调用本方法。 */
  registerEarly(): void {
    app.on('open-file', (event, filePath) => {
      // 不吞掉事件的话 macOS 会继续默认打开流程，可能重复派发甚至弹出系统提示。
      event.preventDefault();
      this.pending.push(filePath);
      this.scheduleFlush();
    });
  }

  /** 开始投递：释放启动前排队的路径，之后到达的事件也会按微批合并后交给 onPaths。 */
  start(onPaths: (paths: string[]) => void | Promise<void>): void {
    this.onPaths = onPaths;
    this.scheduleFlush();
  }

  /** 同一 run loop 内连续事件只保留一个定时器，合并为一批投递。 */
  private scheduleFlush(): void {
    if (!this.onPaths || this.pending.length === 0) return;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.flush();
    }, 0);
  }

  private flush(): void {
    const handler = this.onPaths;
    if (!handler || this.pending.length === 0) return;
    const paths = this.pending;
    // 先取走：flush 期间新到的 open-file 进入新队列，由下一轮 timer 处理，不重复也不丢失。
    this.pending = [];
    void Promise.resolve(handler(paths)).catch((error) => {
      // 这是系统事件回调链路，异常只记录，不能让未处理的 rejection 冒到顶层打断应用。
      console.error('[drop-open] 打开拖放路径失败:', error);
    });
  }
}

/** 全局唯一协调器：OS 事件与待投递队列都只能有一份。 */
export const dropOpen = new DropOpenCoordinator();
