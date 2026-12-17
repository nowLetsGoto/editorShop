import type { BrowserWindow, WebContents } from 'electron';
import type { OpenDroppedPayload } from '../../shared/protocol';
import { presentWindow } from '../window-presenter';
import type { WindowSnapshot } from './open-planner';

/** 新窗口相对锚点窗口的级联偏移，多个窗口不会完全重叠。 */
const CASCADE_STEP = 24;

interface WindowRecord {
  id: number;
  window: BrowserWindow;
  /** 渲染层是否已完成初始化握手；握手前载荷只能排队。 */
  ready: boolean;
  pending: OpenDroppedPayload[];
  /** 当前工作区文件夹（由渲染层上报）；空窗口复用的判断依据。 */
  workspaceUri?: string;
}

/**
 * 窗口生命周期管理器：维护所有窗口记录、聚焦关系、待投递载荷队列与级联定位。
 * 只负责“窗口”这一件事：不解析路径、不签发授权（那是 OpenRouter 的职责）。
 */
export class WindowManager {
  private readonly records = new Map<number, WindowRecord>();
  private focusedWindowId: number | undefined;

  constructor(
    private readonly createWindow: (position?: { x: number; y: number }) => BrowserWindow,
    private readonly present: (window: BrowserWindow) => void = presentWindow,
    private readonly onWindowClosed: (windowId: number) => void = () => undefined
  ) {}

  /** 保证有窗口可用：优先聚焦现有窗口，一个都没有时创建空窗口（启动/点 Dock 图标）。 */
  ensureWindow(): void {
    const existing = this.focusedRecord ?? windowRecordsFirst(this.records);
    if (existing) this.focusWindow(existing.id);
    else this.createWindowWith();
  }

  /** 创建新窗口并登记；payload 先入队，等该窗口握手后再投递。返回窗口 id。 */
  createWindowWith(payload?: OpenDroppedPayload): number {
    const window = this.createWindow(this.nextWindowPosition());
    const id = window.webContents.id;
    const record: WindowRecord = {
      id,
      window,
      ready: false,
      pending: payload ? [payload] : []
    };
    this.records.set(id, record);
    this.focusedWindowId = id;
    if (payload) this.applyWorkspacePayload(record, payload);
    window.on('closed', () => this.forget(id));
    window.on('focus', () => {
      this.focusedWindowId = id;
    });
    return id;
  }

  /** 返回仍存活的指定窗口 id；窗口不存在（或未指定）时新建一个空窗口。 */
  resolveWindow(windowId?: number): number {
    if (windowId !== undefined && this.records.has(windowId)) return windowId;
    return this.createWindowWith();
  }

  /** 渲染层握手：投递该窗口排队中的全部载荷并把它抬到用户眼前。 */
  markRendererReady(sender: WebContents): void {
    const record = this.records.get(sender.id);
    if (!record) return;
    record.ready = true;
    this.focusedWindowId = record.id;
    const queued = record.pending.splice(0);
    for (const payload of queued) sender.send('editor.openDropped', payload);
    if (queued.length > 0) this.present(record.window);
  }

  /**
   * 向指定窗口投递打开载荷：已握手则立即发送并置前，否则排队等握手。
   * 返回 false 表示窗口已不存在，调用方无需再尝试其他投递方式。
   */
  deliver(windowId: number, payload: OpenDroppedPayload): boolean {
    const record = this.records.get(windowId);
    if (!record) return false;
    this.applyWorkspacePayload(record, payload);
    if (record.ready && !record.window.webContents.isDestroyed()) {
      record.window.webContents.send('editor.openDropped', payload);
      this.focusedWindowId = windowId;
      this.present(record.window);
    } else {
      record.pending.push(payload);
    }
    return true;
  }

  focusWindow(windowId: number): void {
    const record = this.records.get(windowId);
    if (!record) return;
    this.focusedWindowId = windowId;
    this.present(record.window);
  }

  /** 渲染层上报当前工作区文件夹（null 表示没有文件夹）：用于空窗口复用与同目录聚焦。 */
  setWorkspace(sender: WebContents, workspaceUri: string | undefined): void {
    const record = this.records.get(sender.id);
    if (record) record.workspaceUri = workspaceUri;
  }

  /** 通过 IPC 的 sender 反查所属窗口记录。 */
  recordForSender(sender: WebContents): WindowRecord | undefined {
    return this.records.get(sender.id);
  }

  snapshot(): WindowSnapshot[] {
    return [...this.records.values()].map((record) => ({
      id: record.id,
      isEmpty: record.workspaceUri === undefined && record.pending.length === 0,
      workspaceUri: record.workspaceUri
    }));
  }

  get focusedId(): number | undefined {
    return this.focusedWindowId;
  }

  private get focusedRecord(): WindowRecord | undefined {
    return this.focusedWindowId !== undefined ? this.records.get(this.focusedWindowId) : undefined;
  }

  /** 新窗口相对当前锚点窗口向右下偏移一小步；没有锚点时交给系统默认位置。 */
  private nextWindowPosition(): { x: number; y: number } | undefined {
    const anchor = this.focusedRecord ?? [...this.records.values()].at(-1);
    if (!anchor) return undefined;
    const bounds = anchor.window.getBounds();
    return { x: bounds.x + CASCADE_STEP, y: bounds.y + CASCADE_STEP };
  }

  /** 目录载荷会把窗口变成文件夹工作区：入队时立刻记下，避免同批后续目录再次把它当空窗口。 */
  private applyWorkspacePayload(record: WindowRecord, payload: OpenDroppedPayload): void {
    const directory = payload.entries.find((entry) => entry.kind === 'directory');
    if (directory) record.workspaceUri = directory.uri;
  }

  private forget(id: number): void {
    this.records.delete(id);
    if (this.focusedWindowId === id) {
      this.focusedWindowId = [...this.records.keys()].at(-1);
    }
    this.onWindowClosed(id);
  }
}

function windowRecordsFirst(records: Map<number, WindowRecord>): WindowRecord | undefined {
  return records.values().next().value;
}
