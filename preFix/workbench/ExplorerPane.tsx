import { useEffect, useMemo, useState } from 'react';
import type { DirectoryEntry } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { ConfirmDialog } from './ConfirmDialog';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { isSameOrInside, parentOf } from './entry-paths';
import { FileTree } from './FileTree';
import { buildTreeRows } from './file-tree-rows';
import { RenameDialog } from './RenameDialog';

interface MenuState { x: number; y: number; entry: DirectoryEntry; }
interface ClipboardState { mode: 'copy' | 'move'; uri: string; }
interface RenameState { uri: string; name: string; }
interface ConfirmState { uri: string; name: string; }

// 文件树的状态与副作用都收在这里：App 只负责打开文件、迁移/关闭文档等跨区域编排。
export function ExplorerPane({ root, onOpenFile, onOpenTerminal, onEntryMoved, onEntryRemoved, canRemoveEntry, onNotice, extensionActions }: {
  root: { uri: string; grantId: string } | undefined;
  onOpenFile: (entry: DirectoryEntry) => void;
  onOpenTerminal: (directoryUri: string) => void;
  onEntryMoved: (fromUri: string, toUri: string) => void;
  onEntryRemoved: (uri: string) => void;
  canRemoveEntry: (uri: string) => string | undefined;
  onNotice: (message: string) => void;
  /** 扩展通过 menus.explorer/context 贡献的动作，按被点的条目求值。 */
  extensionActions?: (entry: DirectoryEntry) => ContextMenuItem[];
}): JSX.Element {
  const [entries, setEntries] = useState<DirectoryEntry[]>([]);
  const [expanded, setExpanded] = useState<Map<string, DirectoryEntry[]>>(() => new Map());
  const [menu, setMenu] = useState<MenuState>();
  const [clipboard, setClipboard] = useState<ClipboardState>();
  const [renaming, setRenaming] = useState<RenameState>();
  const [confirming, setConfirming] = useState<ConfirmState>();

  const rows = useMemo(() => buildTreeRows(entries, expanded), [entries, expanded]);
  const rootUri = root?.uri;
  const grantId = root?.grantId;

  // 根目录变化时重新读取；展开态与临时 UI 状态一并清空，避免残留到新文件夹。
  useEffect(() => {
    setEntries([]);
    setExpanded(new Map());
    setMenu(undefined);
    setRenaming(undefined);
    setConfirming(undefined);
    if (!rootUri || !grantId) return undefined;

    let cancelled = false;
    void editorAPI.readDirectory({ uri: rootUri, grantId }).then((page) => {
      if (!cancelled) setEntries(page.entries);
    }).catch((error: unknown) => {
      if (!cancelled) onNotice(errorMessage(error, '读取目录失败'));
    });
    return () => { cancelled = true; };
  }, [rootUri, grantId, onNotice]);

  const refreshDirectory = async (parentUri: string): Promise<void> => {
    if (!root) return;
    try {
      const page = await editorAPI.readDirectory({ uri: parentUri, grantId: root.grantId });
      if (parentUri === root.uri) {
        setEntries(page.entries);
      } else {
        setExpanded((current) => (current.has(parentUri) ? new Map(current).set(parentUri, page.entries) : current));
      }
    } catch (error) {
      onNotice(errorMessage(error, '刷新目录失败'));
    }
  };

  const toggleFolder = async (entry: DirectoryEntry): Promise<void> => {
    if (!root) return;
    if (expanded.has(entry.uri)) {
      setExpanded((current) => {
        const next = new Map(current);
        next.delete(entry.uri);
        return next;
      });
      return;
    }
    try {
      const page = await editorAPI.readDirectory({ uri: entry.uri, grantId: root.grantId });
      setExpanded((current) => new Map(current).set(entry.uri, page.entries));
    } catch (error) {
      onNotice(errorMessage(error, '读取目录失败'));
    }
  };

  const reveal = async (entry: DirectoryEntry): Promise<void> => {
    if (!root) return;
    try {
      await editorAPI.revealEntry({ uri: entry.uri, grantId: root.grantId });
    } catch (error) {
      onNotice(errorMessage(error, '无法在 Finder 中显示'));
    }
  };

  // 文件就用它所在的目录，目录就用它自己——与主流编辑器的行为一致。
  const openTerminal = (entry: DirectoryEntry): void => {
    onOpenTerminal(entry.type === 'directory' ? entry.uri : parentOf(entry.uri));
  };

  const copyPath = async (entry: DirectoryEntry, mode: 'absolute' | 'relative'): Promise<void> => {    if (!root) return;
    try {
      await editorAPI.copyEntryPath({ uri: entry.uri, grantId: root.grantId, rootUri: root.uri, mode });
    } catch (error) {
      onNotice(errorMessage(error, '复制路径失败'));
    }
  };

  const paste = async (entry: DirectoryEntry): Promise<void> => {
    if (!root || !clipboard) return;
    // 右键目录就粘进它，右键文件就粘到它所在目录。
    const targetDirectoryUri = entry.type === 'directory' ? entry.uri : parentOf(entry.uri);
    try {
      await editorAPI.transferEntry({
        sourceUri: clipboard.uri,
        targetDirectoryUri,
        grantId: root.grantId,
        mode: clipboard.mode
      });
      await refreshDirectory(targetDirectoryUri);
      if (clipboard.mode === 'move') setClipboard(undefined);
    } catch (error) {
      onNotice(errorMessage(error, '粘贴失败'));
    }
  };

  const submitRename = async (name: string): Promise<void> => {
    const target = renaming;
    setRenaming(undefined);
    if (!root || !target) return;
    try {
      const result = await editorAPI.renameEntry({ uri: target.uri, grantId: root.grantId, newName: name });
      // 新目录默认收起，旧 uri 的展开态要丢掉，否则会指向不存在的路径。
      setExpanded((current) => {
        if (!current.has(target.uri)) return current;
        const next = new Map(current);
        next.delete(target.uri);
        return next;
      });
      await refreshDirectory(parentOf(target.uri));
      onEntryMoved(target.uri, result.uri);
    } catch (error) {
      onNotice(errorMessage(error, '重命名失败'));
    }
  };

  const requestDelete = (entry: DirectoryEntry): void => {
    const reason = canRemoveEntry(entry.uri);
    if (reason) {
      onNotice(reason);
      return;
    }
    setConfirming({ uri: entry.uri, name: entry.name });
  };

  const submitDelete = async (): Promise<void> => {
    const target = confirming;
    setConfirming(undefined);
    if (!root || !target) return;
    try {
      await editorAPI.trashEntry({ uri: target.uri, grantId: root.grantId });
      setExpanded((current) => {
        const next = new Map(current);
        for (const key of [...next.keys()]) {
          if (isSameOrInside(target.uri, key)) next.delete(key);
        }
        return next;
      });
      await refreshDirectory(parentOf(target.uri));
      onEntryRemoved(target.uri);
    } catch (error) {
      onNotice(errorMessage(error, '删除失败'));
    }
  };

  // 扩展动作统一放最后，并用分隔线与内置文件操作分开。
  const extensionMenuItems = (entry: DirectoryEntry): ContextMenuItem[] => {
    const actions = extensionActions?.(entry) ?? [];
    return actions.length > 0 ? [{ id: 'separator-extensions', separator: true }, ...actions] : [];
  };

  const menuItems: ContextMenuItem[] = menu ? [
    { id: 'reveal', label: '在 Finder 中显示', onSelect: () => void reveal(menu.entry) },
    { id: 'terminal', label: '在集成终端中打开', onSelect: () => openTerminal(menu.entry) },
    { id: 'cut', label: '剪切', onSelect: () => setClipboard({ mode: 'move', uri: menu.entry.uri }) },
    { id: 'copy', label: '复制', onSelect: () => setClipboard({ mode: 'copy', uri: menu.entry.uri }) },
    ...(clipboard
      ? [{ id: 'paste', label: '粘贴', onSelect: () => void paste(menu.entry) }]
      : []),
    { id: 'copyPath', label: '复制路径', onSelect: () => void copyPath(menu.entry, 'absolute') },
    { id: 'copyRelativePath', label: '复制相对路径', onSelect: () => void copyPath(menu.entry, 'relative') },
    { id: 'rename', label: '重命名', onSelect: () => setRenaming({ uri: menu.entry.uri, name: menu.entry.name }) },
    { id: 'delete', label: '删除', onSelect: () => requestDelete(menu.entry) },
    ...extensionMenuItems(menu.entry)
  ] : [];

  return (
    <>
      <FileTree
        rows={rows}
        onToggle={(entry) => void toggleFolder(entry)}
        onOpen={onOpenFile}
        onContextMenu={(entry, position) => setMenu({ ...position, entry })}
        cutUri={clipboard?.mode === 'move' ? clipboard.uri : undefined}
      />

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(undefined)} />
      )}

      <RenameDialog
        open={renaming !== undefined}
        initialName={renaming?.name ?? ''}
        onSubmit={(name) => void submitRename(name)}
        onCancel={() => setRenaming(undefined)}
      />

      <ConfirmDialog
        open={confirming !== undefined}
        title="删除文件"
        message={`确定把「${confirming?.name ?? ''}」移到废纸篓吗？`}
        confirmLabel="移到废纸篓"
        onConfirm={() => void submitDelete()}
        onCancel={() => setConfirming(undefined)}
      />
    </>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
