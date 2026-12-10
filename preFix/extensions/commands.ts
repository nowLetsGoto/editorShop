import type { DeclarativeBundle, ExtensionMenuContribution, ExtensionRuntimeState } from '../../shared/protocol';
import { evaluateWhen, platformContext, type WhenContext } from './when-clause';

// 命令面板与快捷键的数据源：只做「清单 + 运行态 → 可执行条目」的纯推导，不碰 DOM。

export interface CommandEntry {
  command: string;
  title: string;
  extensionId: string;
  /** 已按平台选好的组合键，用于在面板里显示。 */
  keybinding?: string;
  active: boolean;
}

export type Platform = 'mac' | 'other';

export function commandEntries(
  bundles: Record<string, DeclarativeBundle>,
  runtime: Record<string, ExtensionRuntimeState>,
  platform: Platform,
  context: Record<string, unknown> = {}
): CommandEntry[] {
  const entries: CommandEntry[] = [];
  for (const bundle of Object.values(bundles)) {
    const bindings = new Map<string, string>();
    for (const binding of bundle.keybindings) {
      bindings.set(binding.command, platform === 'mac' ? binding.mac ?? binding.key : binding.key);
    }
    for (const command of bundle.commands) {
      if (!isPaletteVisible(bundle, command.command, context)) continue;
      entries.push({
        command: command.command,
        title: command.title,
        extensionId: bundle.id,
        keybinding: bindings.get(command.command),
        active: runtime[bundle.id]?.status === 'active'
      });
    }
  }
  return entries.sort((left, right) => left.title.localeCompare(right.title));
}

/** 文件扩展名（含点）；没有扩展名返回空串。resourceExtname 用它求值。 */
export function extnameOf(uri: string): string {
  const name = uri.split('/').pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot) : '';
}

/** 某个菜单槽位下、when 成立的动作；标题取自 commands 声明。 */
export function menuActions(
  bundles: Record<string, DeclarativeBundle>,
  menu: ExtensionMenuContribution['menu'],
  context: Record<string, unknown>
): Array<{ command: string; title: string }> {
  const actions: Array<{ command: string; title: string }> = [];
  for (const bundle of Object.values(bundles)) {
    const titles = new Map(bundle.commands.map((item) => [item.command, item.title]));
    for (const item of bundle.menus) {
      if (item.menu !== menu) continue;
      if (!evaluateWhen(item.when, withPlatform(context))) continue;
      const title = titles.get(item.command);
      if (title) actions.push({ command: item.command, title });
    }
  }
  return actions;
}

export function viewTitleActions(
  bundles: Record<string, DeclarativeBundle>,
  viewId: string
): Array<{ command: string; title: string }> {
  return menuActions(bundles, 'view/title', { view: viewId });
}

export function filterCommands(entries: CommandEntry[], query: string): CommandEntry[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return entries;
  return entries.filter((entry) => `${entry.title} ${entry.command}`.toLocaleLowerCase().includes(needle));
}

/** 把 KeyboardEvent 归一化成 `meta+shift+p` 这种形式。 */
export function comboOf(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): string {
  const parts: string[] = [];
  if (event.metaKey) parts.push('meta');
  if (event.ctrlKey) parts.push('ctrl');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  parts.push(event.key.toLocaleLowerCase());
  return parts.join('+');
}

/** 清单里的组合键写法与事件归一化结果对齐；`cmd`/`command` 统一成 `meta`。 */
export function normalizeCombo(value: string): string {
  return value
    .toLocaleLowerCase()
    .split('+')
    .map((part) => (part === 'cmd' || part === 'command' ? 'meta' : part))
    .join('+');
}

/** 当前平台下，这个组合键对应哪条扩展命令。 */
export function commandForCombo(
  bundles: Record<string, DeclarativeBundle>,
  combo: string,
  platform: Platform
): string | undefined {
  for (const bundle of Object.values(bundles)) {
    for (const binding of bundle.keybindings) {
      const key = platform === 'mac' ? binding.mac ?? binding.key : binding.key;
      if (normalizeCombo(key) === combo) return binding.command;
    }
  }
  return undefined;
}

/** `cmd+shift+h` → `⇧⌘H`：修饰键按 macOS 习惯排序，别名与 normalizeCombo 保持一致。 */
export function formatKeybinding(value: string): string {
  const symbols: Record<string, string> = { ctrl: '⌃', alt: '⌥', shift: '⇧', meta: '⌘' };
  const order = ['ctrl', 'alt', 'shift', 'meta'];
  const parts = normalizeCombo(value).split('+');
  const key = parts.pop() ?? '';
  return `${order.filter((part) => parts.includes(part)).map((part) => symbols[part]).join('')}${key.toLocaleUpperCase()}`;
}

// 平台标志是每个菜单共用的基础上下文，调用方只需要补自己的键。
function withPlatform(context: Record<string, unknown>): WhenContext {
  return { ...platformContext(), ...context };
}

// 没有 commandPalette 条目 = 默认可见；有则任一 when 成立即显示。
function isPaletteVisible(
  bundle: DeclarativeBundle,
  command: string,
  context: Record<string, unknown>
): boolean {
  const entries = bundle.menus.filter((menu) => menu.menu === 'commandPalette' && menu.command === command);
  if (entries.length === 0) return true;
  const merged = withPlatform(context);
  return entries.some((menu) => evaluateWhen(menu.when, merged));
}
