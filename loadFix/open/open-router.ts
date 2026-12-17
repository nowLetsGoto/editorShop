import fs from 'node:fs/promises';
import type { GrantRegistry, GrantKind } from '../grants/grant-registry';
import type { OpenDroppedPayload } from '../../shared/protocol';
import { planOpenRequests, type OpenEntry } from './open-planner';
import type { WindowManager } from './window-manager';

export type StatKind = (uri: string) => Promise<GrantKind | null>;

interface OpenRouterOptions {
  grants: GrantRegistry;
  windows: WindowManager;
  /** 测试注入点：默认用真实 fs.stat 判定条目类型。 */
  statKind?: StatKind;
}

/**
 * 打开路由器：把来自 Dock/Finder、窗口内拖放与「打开文件夹」的路径统一分类、
 * 按 OpenPlanner 的决策签发授权，再投递给目标窗口或创建新窗口。
 */
export class OpenRouter {
  private readonly grants: GrantRegistry;
  private readonly windows: WindowManager;
  private readonly statKind: StatKind;

  constructor(options: OpenRouterOptions) {
    this.grants = options.grants;
    this.windows = options.windows;
    this.statKind = options.statKind ?? statPathKind;
  }

  /**
   * @param paths 原始路径列表（可包含文件、目录与无效条目）
   * @param sourceWindowId 触发本次打开的窗口（窗口内拖放/打开文件夹时传入）；决定文件标签落到哪个窗口
   */
  async handlePaths(paths: string[], sourceWindowId?: number): Promise<void> {
    const { entries, ignoredCount } = await classifyPaths(paths, this.statKind);
    if (entries.length === 0) return;

    const steps = planOpenRequests(entries, this.windows.snapshot(), {
      focusedWindowId: sourceWindowId ?? this.windows.focusedId
    });

    let ignoredToReport = ignoredCount;
    for (const step of steps) {
      if (step.action === 'focus') {
        this.windows.focusWindow(step.windowId);
        continue;
      }
      // 授权绑定到接收载荷的窗口：窗口关闭时由 WindowManager 的通知统一回收。
      const windowId = this.windows.resolveWindow(step.windowId);
      const payload: OpenDroppedPayload = {
        entries: step.entries.map((entry) => {
          const granted = this.grants.grantForPath(entry.uri, entry.kind, windowId);
          return { uri: granted.uri, grantId: granted.grantId, kind: entry.kind };
        }),
        ignoredCount: ignoredToReport
      };
      // 忽略计数只报给第一批，避免同一批拖放弹出多条相同提示。
      ignoredToReport = 0;
      this.windows.deliver(windowId, payload);
    }
  }
}

/** 去重、判类型，并把读不到或非常规条目（管道/设备节点）计入忽略数。 */
async function classifyPaths(
  paths: string[],
  statKind: StatKind
): Promise<{ entries: OpenEntry[]; ignoredCount: number }> {
  const entries: OpenEntry[] = [];
  const seen = new Set<string>();
  let ignoredCount = 0;

  for (const uri of paths) {
    if (seen.has(uri)) continue;
    seen.add(uri);
    const kind = await statKind(uri);
    if (!kind) {
      ignoredCount += 1;
      continue;
    }
    entries.push({ uri, kind });
  }
  return { entries, ignoredCount };
}

async function statPathKind(uri: string): Promise<GrantKind | null> {
  try {
    const stats = await fs.stat(uri);
    if (stats.isFile()) return 'file';
    if (stats.isDirectory()) return 'directory';
    return null;
  } catch (error) {
    console.error('[open-router] 无法读取打开条目:', uri, error);
    return null;
  }
}
