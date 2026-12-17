import { useEffect, useMemo, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { DirectoryEntry, EntryCreateKind } from '../../shared/protocol';
import { splitEntryPath } from '../../shared/entry-name';
import { editorAPI } from '../api/editor-api';
import { useLatest } from '../core/use-latest';
import { useT } from '../i18n/I18nProvider';
import { styles } from '../styles/workbench.stylex';
import { msg, raw, type Message } from '../i18n/translate';
import { ConfirmDialog } from './ConfirmDialog';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { childUri, createTargetDirectory, isSameOrInside, parentOf } from './entry-paths';
import { validateEntryName, validateEntryPath, type NameValidation } from './entry-name-validation';
import { ExplorerHeader } from './ExplorerHeader';
import { SidebarFooter } from './SidebarFooter';
import { ExplorerTitle } from './ExplorerTitle';
import { FileTree } from './FileTree';
import { buildTreeRows, locateDraftRow } from './file-tree-rows';
import { NameDialog } from './NameDialog';

interface MenuState { x: number; y: number; entry: DirectoryEntry; }
interface ClipboardState { mode: 'copy' | 'move'; uri: string; }
interface RenameState { uri: string; name: string; isDirectory: boolean; }
interface ConfirmState { uri: string; name: string; }
/** 正在行内新建的条目：记录类型与落点目录，输入框位置由 locateDraftRow 计算。 */
interface CreateDraft { kind: EntryCreateKind; directoryUri: string; /** 失败重试时恢复的已输入名称。 */ initialName?: string; }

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
  // 整个「文件」分区的展开态；收起后列表与标题栏动作一起隐藏。
  const [sectionOpen, setSectionOpen] = useState(true);
  // 「文件」分区是否展示（由标题栏「…」视图菜单控制，默认展示）：
  // 它与 sectionOpen 不同——隐藏时连分区标题一起消失，sectionOpen 只收起文件列表。
  const [filesVisible, setFilesVisible] = useState(true);
  // 当前定位到的条目：新建动作的落点基准，同时高亮展示。
  const [selected, setSelected] = useState<DirectoryEntry>();
  // 行内新建中的条目：非空时在树中对应位置渲染输入行，而不是弹窗。
  const [creating, setCreating] = useState<CreateDraft>();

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
    setSelected(undefined);
    setCreating(undefined);
    setSectionOpen(true);
    setFilesVisible(true);
    if (!rootUri || !grantId) return undefined;

    let cancelled = false;
    void editorAPI.readDirectory({ uri: rootUri, grantId }).then((page) => {
      if (!cancelled) setEntries(page.entries);
    }).catch((error: unknown) => {
      if (!cancelled) notify.current(errorMessage(error, msg('explorer.readDirFailed')));
    });
    return () => { cancelled = true; };
  }, [rootUri, grantId]);

  /**
   * 重读某个目录并写回状态：
   * - 根目录直接替换顶层条目；
   * - 子目录仅在已展开或显式要求 expand 时更新，默认不偷偷展开。
   */
  const refreshDirectory = async (parentUri: string, expand = false): Promise<void> => {
    if (!root) return;
    try {
      const page = await editorAPI.readDirectory({ uri: parentUri, grantId: root.grantId });
      if (parentUri === root.uri) {
        setEntries(page.entries);
      } else {
        setExpanded((current) => {
          if (!expand && !current.has(parentUri)) return current;
          return new Map(current).set(parentUri, page.entries);
        });
      }
    } catch (error) {
      onNotice(errorMessage(error, msg('explorer.refreshDirFailed')));
    }
  };

  /** 刷新文件区列表：根目录与当前展开的子目录一并重读，已被删除的目录丢弃展开态。 */
  const refreshTree = async (): Promise<void> => {
    if (!root) return;
    try {
      const page = await editorAPI.readDirectory({ uri: root.uri, grantId: root.grantId });
      setEntries(page.entries);
    } catch (error) {
      onNotice(errorMessage(error, msg('explorer.refreshDirFailed')));
      return;
    }
    const next = new Map<string, DirectoryEntry[]>();
    for (const uri of [...expanded.keys()]) {
      try {
        const child = await editorAPI.readDirectory({ uri, grantId: root.grantId });
        next.set(uri, child.entries);
      } catch {
        // 目录在磁盘上已消失/改名：丢弃它的展开态即可，其余列表不受影响。
      }
    }
    setExpanded(next);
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
      // 定位中的条目被改名时同步新 uri，后续新建仍落在正确的目录。
      setSelected((current) => (current?.uri === target.uri ? { ...current, uri: result.uri, name } : current));
    } catch (error) {
      onNotice(errorMessage(error, msg('explorer.renameFailed')));
    }
  };

  /** 取某个目录当前已知的子项（根目录来自 entries，子目录来自已展开缓存）。 */
  const siblingEntries = (directoryUri: string): readonly DirectoryEntry[] => {
    if (root && directoryUri === root.uri) return entries;
    return expanded.get(directoryUri) ?? [];
  };

  /** 同级是否已有同名条目（可排除正在改名的条目自身）。 */
  const hasSiblingName = (directoryUri: string, name: string, excludeUri?: string): boolean =>
    siblingEntries(directoryUri).some((entry) => entry.name === name && entry.uri !== excludeUri);

  /**
   * 新建名称校验：共享的多段路径规则 + 落点目录第一段的冲突检查。
   * 多段输入（a/b.ts）里，第一段若已存在必须是目录才能继续往下建；
   * 后续段由主进程落盘时查重（它知道磁盘上的真实状态）。
   */
  const validateCreateName = (name: string): NameValidation | null => {
    const issue = validateEntryPath(name, t);
    if (issue) return issue;
    if (!creating) return null;
    const segments = splitEntryPath(name);
    const first = siblingEntries(creating.directoryUri).find((entry) => entry.name === segments[0]);
    if (!first) return null;
    if (segments.length === 1 || first.type !== 'directory') {
      return { message: t('dialog.nameExists', { name: segments[0] }), severity: 'error' };
    }
    return null;
  };

  /** 重命名校验：共享规则 + 同级同名检查（排除被改名条目自己）。 */
  const validateRenameName = (name: string): NameValidation | null => {
    const issue = validateEntryName(name, t);
    if (issue) return issue;
    if (renaming && name !== renaming.name && hasSiblingName(parentOf(renaming.uri), name, renaming.uri)) {
      return { message: t('dialog.nameExists', { name }), severity: 'error' };
    }
    return null;
  };

  /**
   * 点击「新建」后进入行内输入态：
   * 先确保目标目录处于展开态（否则子级输入行无处可放），再交给 FileTree 渲染输入行。
   */
  const startCreate = async (kind: EntryCreateKind): Promise<void> => {
    if (!root) return;
    const directoryUri = createTargetDirectory(root.uri, selected);
    if (directoryUri !== root.uri && !expanded.has(directoryUri)) {
      try {
        const page = await editorAPI.readDirectory({ uri: directoryUri, grantId: root.grantId });
        setExpanded((current) => new Map(current).set(directoryUri, page.entries));
      } catch (error) {
        onNotice(errorMessage(error, msg('explorer.createFailed')));
        return;
      }
    }
    setCreating({ kind, directoryUri });
  };

  /** 行内输入提交（回车或失焦且非空）：落盘、逐级展开、选中；文件额外自动打开。 */
  const submitCreate = async (name: string): Promise<void> => {
    const draft = creating;
    setCreating(undefined);
    if (!root || !draft) return;
    try {
      const result = await editorAPI.createEntry({ uri: draft.directoryUri, grantId: root.grantId, name, kind: draft.kind });
      const segments = splitEntryPath(name);
      const leafName = segments[segments.length - 1] ?? name;

      // 从落点目录开始逐级展开每一段父目录，新条目才能在树里被看到。
      let currentUri = draft.directoryUri;
      for (const segment of segments.slice(0, -1)) {
        currentUri = childUri(currentUri, segment);
        const page = await editorAPI.readDirectory({ uri: currentUri, grantId: root.grantId });
        setExpanded((map) => new Map(map).set(currentUri, page.entries));
      }
      // 最后刷新新条目所在的目录（单段时就是落点目录），拿到包含它的最新列表。
      await refreshDirectory(currentUri, true);

      const entry: DirectoryEntry = { uri: result.uri, name: leafName, type: draft.kind };
      setSelected(entry);
      // 新建文件后直接打开（与 VS Code 一致）；目录保持展开 + 选中即可。
      if (draft.kind === 'file') onOpenFile(entry);
    } catch (error) {
      onNotice(errorMessage(error, msg('explorer.createFailed')));
      // 失败不丢已输入的名称：带着它重新进入行内输入，改完即可重试。
      setCreating({ ...draft, initialName: name });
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
      // 被删除的条目（或它内部）正是定位目标时清掉定位，避免新建落到已不存在的目录。
      setSelected((current) => (current && isSameOrInside(target.uri, current.uri) ? undefined : current));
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
    {
      id: 'rename',
      label: t('common.rename'),
      onSelect: () => setRenaming({
        uri: menu.entry.uri,
        name: menu.entry.name,
        isDirectory: menu.entry.type === 'directory'
      })
    },
    { id: 'delete', label: t('common.delete'), onSelect: () => requestDelete(menu.entry) }
  ] : [];

  // 行内输入行插在哪个位置：只有输入状态存在且目标目录在可见树里时才会渲染。
  const draftPlacement = creating
    ? locateDraftRow(rows, rootUri ?? '', creating.directoryUri, creating.kind === 'directory')
    : undefined;

  return (
    // 外层把资源管理器撑满侧栏高度：文件树较短时底部终端入口贴底，较长时文件树随侧栏滚动。
    <div {...stylex.props(styles.explorerPane)}>
      <ExplorerTitle
        options={[
          {
            id: 'files',
            label: t('explorer.filesSection'),
            visible: filesVisible,
            onToggle: () => {
              if (filesVisible) {
                setMenu(undefined);
                setCreating(undefined);
              }
              setFilesVisible((visible) => !visible);
            }
          }
        ]}
      />

      {filesVisible && (
        <>
          <ExplorerHeader
            open={sectionOpen}
            onToggle={() => {
              setMenu(undefined);
              setCreating(undefined);
              setSectionOpen((open) => !open);
            }}
            onNewFile={() => void startCreate('file')}
            onNewFolder={() => void startCreate('directory')}
            onRefresh={() => {
              setCreating(undefined);
              void refreshTree();
            }}
            onCollapse={() => {
              setCreating(undefined);
              setExpanded(new Map());
            }}
          />

          {sectionOpen && (
            <FileTree
              rows={rows}
              selectedUri={selected?.uri}
              draft={creating && draftPlacement ? {
                placement: draftPlacement,
                label: t('explorer.nameLabel'),
                initialName: creating.initialName,
                validate: validateCreateName,
                onSubmit: (name) => void submitCreate(name),
                onCancel: () => setCreating(undefined)
              } : undefined}
              onToggle={(entry) => {
                setSelected(entry);
                void toggleFolder(entry);
              }}
              onOpen={(entry) => {
                setSelected(entry);
                onOpenFile(entry);
              }}
              onContextMenu={(entry, position) => {
                setSelected(entry);
                setMenu({ ...position, entry });
              }}
              cutUri={clipboard?.mode === 'move' ? clipboard.uri : undefined}
            />
          )}
        </>
      )}

      {/* 没有打开文件夹时终端缺少已授权的 cwd，此时不渲染入口，避免出现点不动的按钮。 */}
      {root && (
        <SidebarFooter onOpenTerminal={() => onOpenTerminal(root.uri)} />
      )}

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(undefined)} />
      )}

      <NameDialog
        open={renaming !== undefined}
        title={t('dialog.renameTitle')}
        label={t('dialog.renameLabel')}
        initialName={renaming?.name ?? ''}
        isDirectory={renaming?.isDirectory ?? false}
        validate={renaming ? validateRenameName : undefined}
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
    </div>
  );
}

/**
 * 把主进程抛来的异常转成可重译的消息描述符：Error.message 是动态数据，用 raw 原样呈现；
 * 只有本地兜底文案需要走字典，因此 fallback 参数是 Message 而不是已翻译的字符串。
 */
function errorMessage(error: unknown, fallback: Message): Message {
  return error instanceof Error ? raw(error.message) : fallback;
}
