import { useEffect, useMemo, useState } from 'react';
import type { DirectoryEntry } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { useLatest } from '../core/use-latest';
import { useT } from '../i18n/I18nProvider';
import { msg, raw, type Message } from '../i18n/translate';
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
export function ExplorerPane({ root, onOpenFile, onOpenTerminal, onEntryMoved, onEntryRemoved, canRemoveEntry, onSaveAs, onNotice }: {
  root: { uri: string; grantId: string } | undefined;
  onOpenFile: (entry: DirectoryEntry) => void;
  onOpenTerminal: (directoryUri: string) => void;
  onEntryMoved: (fromUri: string, toUri: string) => void;
  onEntryRemoved: (uri: string) => void;
  /** 删除前的业务拦截；兼容已迁移到 Message 的调用方与仍在传纯文本的调用方。 */
  canRemoveEntry: (uri: string) => Message | string | undefined;
  onSaveAs: (entry: DirectoryEntry) => void;
  onNotice: (message: Message) => void;
}): JSX.Element {
  const t = useT();
  const [entries, setEntries] = useState<DirectoryEntry[]>([]);
  const [expanded, setExpanded] = useState<Map<string, DirectoryEntry[]>>(() => new Map());
  const [menu, setMenu] = useState<MenuState>();
  const [clipboard, setClipboard] = useState<ClipboardState>();
  const [renaming, setRenaming] = useState<RenameState>();
  const [confirming, setConfirming] = useState<ConfirmState>();

  const rows = useMemo(() => buildTreeRows(entries, expanded), [entries, expanded]);
  const rootUri = root?.uri;
  const grantId = root?.grantId;
  // 上游传的是内联箭头，每次渲染都是新引用。它只在读目录失败时用，
  // 不该因为 App 重渲染（例如打开文件）就重跑下面的 effect —— 那会清空展开态。
  const notify = useLatest(onNotice);

  // 仅在「根目录换了」时重读并重置展开态；组件自身重渲染不进入这里。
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
      if (!cancelled) notify.current(errorMessage(error, msg('explorer.readDirFailed')));
    });
    return () => { cancelled = true; };
  }, [rootUri, grantId]);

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
      onNotice(errorMessage(error, msg('explorer.refreshDirFailed')));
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
      onNotice(errorMessage(error, msg('explorer.readDirFailed')));
    }
  };

  const reveal = async (entry: DirectoryEntry): Promise<void> => {
    if (!root) return;
    try {
      await editorAPI.revealEntry({ uri: entry.uri, grantId: root.grantId });
    } catch (error) {
      onNotice(errorMessage(error, msg('explorer.revealInFinderFailed')));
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
      onNotice(errorMessage(error, msg('explorer.copyPathFailed')));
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
      onNotice(errorMessage(error, msg('explorer.pasteFailed')));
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
      onNotice(errorMessage(error, msg('explorer.renameFailed')));
    }
  };

  const requestDelete = (entry: DirectoryEntry): void => {
    const reason = canRemoveEntry(entry.uri);
    if (reason) {
      // 拦截原因可能是普通文本（旧调用方）或消息描述符，统一成 Message 再交给 Toast。
      onNotice(typeof reason === 'string' ? raw(reason) : reason);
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
      onNotice(errorMessage(error, msg('explorer.deleteFailed')));
    }
  };

  const menuItems: ContextMenuItem[] = menu ? [
    { id: 'reveal', label: t('common.revealInFinder'), onSelect: () => void reveal(menu.entry) },
    { id: 'terminal', label: t('menu.inIntegratedTerminal'), onSelect: () => openTerminal(menu.entry) },
    { id: 'cut', label: t('common.cut'), onSelect: () => setClipboard({ mode: 'move', uri: menu.entry.uri }) },
    { id: 'copy', label: t('common.copy'), onSelect: () => setClipboard({ mode: 'copy', uri: menu.entry.uri }) },
    ...(clipboard
      ? [{ id: 'paste', label: t('common.paste'), onSelect: () => void paste(menu.entry) }]
      : []),
    { id: 'copyPath', label: t('common.copyPath'), onSelect: () => void copyPath(menu.entry, 'absolute') },
    { id: 'copyRelativePath', label: t('common.copyRelativePath'), onSelect: () => void copyPath(menu.entry, 'relative') },
    // 另存为只对文件有意义；目录没有可保存的文档内容，因此不出现在目录的右键菜单里。
    ...(menu.entry.type === 'file'
      ? [{ id: 'saveAs', label: t('toolbar.saveAs'), onSelect: () => onSaveAs(menu.entry) }]
      : []),
    { id: 'rename', label: t('common.rename'), onSelect: () => setRenaming({ uri: menu.entry.uri, name: menu.entry.name }) },
    { id: 'delete', label: t('common.delete'), onSelect: () => requestDelete(menu.entry) }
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
        title={t('menu.deleteFile')}
        message={t('explorer.deleteConfirm', { name: confirming?.name ?? '' })}
        confirmLabel={t('menu.moveToTrash')}
        onConfirm={() => void submitDelete()}
        onCancel={() => setConfirming(undefined)}
      />
    </>
  );
}

/**
 * 把主进程抛来的异常转成可重译的消息描述符：Error.message 是动态数据，用 raw 原样呈现；
 * 只有本地兜底文案需要走字典，因此 fallback 参数是 Message 而不是已翻译的字符串。
 */
function errorMessage(error: unknown, fallback: Message): Message {
  return error instanceof Error ? raw(error.message) : fallback;
}
