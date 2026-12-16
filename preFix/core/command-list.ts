// 命令面板的数据契约与纯工具：只描述「有哪些内置命令、怎么筛选、怎么显示快捷键」。
// 这里不依赖扩展宿主、不碰 DOM，也不引用任何运行时状态。

/** 命令面板条目：一条可由面板触发的内置命令。 */
export interface CommandEntry {
  command: string;
  title: string;
  /** 原始组合键写法，如 'meta+f'。 */
  keybinding?: string;
}

/** 按标题或命令 id 筛选；空查询返回原数组，保持引用稳定。 */
export function filterCommands(entries: CommandEntry[], query: string): CommandEntry[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return entries;
  return entries.filter((entry) => `${entry.title} ${entry.command}`.toLocaleLowerCase().includes(needle));
}

/** 组合键别名归一化：`cmd`/`command` 统一成 `meta`。 */
function normalizeCombo(value: string): string {
  return value
    .toLocaleLowerCase()
    .split('+')
    .map((part) => (part === 'cmd' || part === 'command' ? 'meta' : part))
    .join('+');
}

/** `meta+f` → `⌘F`：修饰键按 macOS 习惯排序，别名与 normalizeCombo 保持一致。 */
export function formatKeybinding(value: string): string {
  const symbols: Record<string, string> = { ctrl: '⌃', alt: '⌥', shift: '⇧', meta: '⌘' };
  const order = ['ctrl', 'alt', 'shift', 'meta'];
  const parts = normalizeCombo(value).split('+');
  const key = parts.pop() ?? '';
  return `${order.filter((part) => parts.includes(part)).map((part) => symbols[part]).join('')}${key.toLocaleUpperCase()}`;
}
