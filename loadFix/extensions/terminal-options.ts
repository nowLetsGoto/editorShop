import { filePathFromUri } from './file-uri';
import { uriOf } from './language-results';

export interface TerminalOptions {
  name: string;
  cwd?: string;
}

/** `createTerminal` 允许传字符串名字或选项对象；这里统一成宿主需要的两个字段。 */
export function normalizeTerminalOptions(value: unknown, workspaceRoot: string | undefined): TerminalOptions {
  const fallback = '扩展终端';
  if (typeof value === 'string') return { name: value.trim().slice(0, 100) || fallback, cwd: workspaceRoot };
  if (!value || typeof value !== 'object') return { name: fallback, cwd: workspaceRoot };

  const options = value as { name?: unknown; cwd?: unknown };
  const uri = uriOf(options.cwd);
  return {
    name: typeof options.name === 'string' && options.name.trim() ? options.name.trim().slice(0, 100) : fallback,
    cwd: (uri ? filePathFromUri(uri) : undefined) ?? workspaceRoot
  };
}
