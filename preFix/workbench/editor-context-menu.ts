import type { EditorCommand } from '../editor/monaco-adapter';
import type { ContextMenuItem } from './ContextMenu';

// macOS 用符号、其它平台用文字；只影响展示，不参与触发。
function isMac(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');
}

function modifier(key: string): string {
  return isMac() ? `⌘${key}` : `Ctrl+${key}`;
}

function redoShortcut(): string {
  return isMac() ? '⇧⌘Z' : 'Ctrl+Shift+Z';
}

function replaceShortcut(): string {
  return isMac() ? '⌥⌘F' : 'Ctrl+H';
}

// 菜单只做「命令转发」：多光标、撤销栈、剪贴板语义全部由 Monaco 的注册动作保证，
// 这里不重复实现编辑逻辑，只决定顺序、分组与可用状态。
export function buildEditorMenu(
  run: (command: EditorCommand) => void,
  hasSelection: boolean,
  extensionActions: ContextMenuItem[] = []
): ContextMenuItem[] {
  const command = (
    id: EditorCommand,
    label: string,
    shortcut: string,
    disabled = false
  ): ContextMenuItem => ({
    id,
    label,
    shortcut,
    disabled,
    onSelect: () => run(id)
  });

  return [
    // 没有选中内容时剪切/复制无意义，按主流编辑器习惯置灰。
    command('editor.action.clipboardCutAction', '剪切', modifier('X'), !hasSelection),
    command('editor.action.clipboardCopyAction', '复制', modifier('C'), !hasSelection),
    command('editor.action.clipboardPasteAction', '粘贴', modifier('V')),
    { id: 'separator-selection', separator: true },
    command('editor.action.selectAll', '全选', modifier('A')),
    { id: 'separator-history', separator: true },
    command('undo', '撤销', modifier('Z')),
    command('redo', '重做', redoShortcut()),
    { id: 'separator-find', separator: true },
    command('actions.find', '查找', modifier('F')),
    // 替换直接用 Monaco 自带 find widget（点左侧箭头展开替换），不自建面板。
    command('editor.action.startFindReplaceAction', '替换', replaceShortcut()),
    // 扩展动作统一放在最后，并用分隔线与内置编辑命令分开。
    ...(extensionActions.length > 0 ? [{ id: 'separator-extensions', separator: true }, ...extensionActions] : [])
  ];
}
