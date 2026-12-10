import { app, BrowserWindow } from 'electron';
import type { TerminalCreateOptions } from '../services/terminal-service';
import type { TerminalService } from '../services/terminal-service';
import { registerMainCallHandler, sendMainEventToHost } from './host-supervisor';

// 扩展终端与用户自己开的终端共用同一个 PTY 服务；
// 这里只负责三件事：按扩展请求建会话、把数据推给渲染层、退出时回传宿主。
export function installExtensionTerminalBridge(terminals: TerminalService): void {
  registerMainCallHandler('extensionTerminal.create', async (args) => {
    const name = typeof args.name === 'string' && args.name.trim() ? args.name.trim().slice(0, 100) : '扩展终端';
    const { id } = terminals.create(
      { cwd: resolveCwd(args.cwd), cols: 80, rows: 24, profile: 'default' } satisfies TerminalCreateOptions,
      {
        onData: (terminalId, chunk) => sendToRenderer(`editor.terminal.data.${terminalId}`, chunk),
        onExit: (terminalId, code) => {
          sendToRenderer(`editor.terminal.exit.${terminalId}`, { id: terminalId, code });
          // 宿主据此触发 onDidClose；渲染层据此关闭标签。
          sendMainEventToHost({ kind: 'terminalExit', id: terminalId, code });
        }
      }
    );
    sendToRenderer('editor.extensionTerminal', { id, name, action: 'create' });
    return { id };
  });

  registerMainCallHandler('extensionTerminal.write', async (args) => {
    const id = typeof args.id === 'string' ? args.id : '';
    const data = typeof args.data === 'string' ? args.data.slice(0, 100_000) : '';
    if (id && data) terminals.write(id, data);
  });

  registerMainCallHandler('extensionTerminal.show', async (args) => {
    if (typeof args.id === 'string') {
      sendToRenderer('editor.extensionTerminal', { id: args.id, name: '', action: 'show' });
    }
  });

  registerMainCallHandler('extensionTerminal.dispose', async (args) => {
    if (typeof args.id === 'string') terminals.dispose(args.id);
  });
}

// 扩展没给 cwd 时退回主目录：扩展本身就以用户权限运行，这里不做额外授权。
function resolveCwd(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') ? value : app.getPath('home');
}

function sendToRenderer(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}
