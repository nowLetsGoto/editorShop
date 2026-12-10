import { BrowserWindow } from 'electron';
import { registerMainCallHandler, sendMainEventToHost } from '../extensions/host-supervisor';
import type { DebugService, DebugStartOptions } from './debug-service';

// 调试会话与「扩展宿主 / 渲染层」之间的接线：
// 宿主只能通过注册过的方法发起/操作会话，事件再原样广播回去。

export function installDebugBridge(service: DebugService): void {
  registerMainCallHandler('debugStart', async (args) => service.start(toStartOptions(args)));
  registerMainCallHandler('debugRequest', async (args) => {
    const sessionId = text(args.sessionId);
    const command = text(args.command);
    if (!sessionId || !command) throw new Error('调试请求参数无效');
    return service.request(sessionId, command, asRecord(args.arguments));
  });
  registerMainCallHandler('debugStop', async (args) => {
    const sessionId = text(args.sessionId);
    if (!sessionId) throw new Error('调试会话标识无效');
    await service.stop(sessionId);
    return { ok: true };
  });

  service.onEvent((event) => {
    sendToRenderer('editor.debugEvent', event);
    // 宿主侧只关心「会话结束了」：开始事件由 startDebugging 自己产生，不必再来一次。
    if (event.kind === 'terminated') {
      sendMainEventToHost({ kind: 'debugEvent', event: 'terminated', sessionId: event.sessionId });
    }
  });
}

function toStartOptions(args: Record<string, unknown>): DebugStartOptions {
  const adapter = asRecord(args.adapter);
  const command = text(adapter.command);
  if (!command) throw new Error('调试适配器缺少启动命令');
  const request = args.request === 'attach' ? 'attach' : 'launch';
  return {
    type: text(args.type) || 'unknown',
    name: text(args.name) || '调试会话',
    request,
    configuration: asRecord(args.configuration),
    adapter: {
      command,
      args: Array.isArray(adapter.args) ? adapter.args.filter((item): item is string => typeof item === 'string') : []
    },
    cwd: text(args.cwd) || undefined
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 4096) : '';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function sendToRenderer(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}
