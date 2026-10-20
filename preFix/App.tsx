import { useEffect, useMemo, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { defaultPreferences, type DirectoryEntry, type Preferences, type SaveSelection } from '../shared/protocol';
import type { SaveOutcome } from '../shared/document';
import { editorAPI } from './api/editor-api';
import { DocumentRegistry } from './core/document-registry';
import type { DocumentController } from './core/document-controller';
import { ActivityBar, type ActivityItem } from './workbench/ActivityBar';
import { ContextMenu, type ContextMenuItem } from './workbench/ContextMenu';
import { ExplorerPane } from './workbench/ExplorerPane';
import { SearchPanel } from './workbench/SearchPanel';
import { SettingsDialog } from './workbench/SettingsDialog';
import { TerminalPanel, type TerminalRequest } from './workbench/TerminalPanel';
import { SplitPane } from './workbench/SplitPane';
import { isSameOrInside } from './workbench/entry-paths';
import { IconFiles, IconPanel, IconSearch, IconSettings } from './workbench/icons';
import { Tabs, pickNextActiveUri } from './workbench/Tabs';
import { ConfirmDialog } from './workbench/ConfirmDialog';
import { EditorPane, type RevealTarget } from './workbench/EditorPane';
import { Toolbar } from './workbench/Toolbar';
import { StatusBar } from './workbench/StatusBar';
import { AccessibleDialog } from './ui/radix-boundary';
import { styles } from './styles/workbench.stylex';

const registry = new DocumentRegistry();
const documentGrants = new Map<string, string>();
const watchSubscriptions = new Map<string, { watchId: string; unsubscribe: () => void }>();

interface RootSelection {
  uri: string;
  grantId: string;
  kind: 'file' | 'directory';
}

export function App(): JSX.Element {
  const [documents, setDocuments] = useState<DocumentController[]>([]);
  const [activeUri, setActiveUri] = useState<string>();
  const [root, setRoot] = useState<RootSelection>();
  const [sidebarView, setSidebarView] = useState<'files' | 'search'>('files');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [reveal, setReveal] = useState<RevealTarget>();
  const [notice, setNotice] = useState<string>();
  const [closingDirty, setClosingDirty] = useState<string>();
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [settingsMenu, setSettingsMenu] = useState<{ x: number; y: number }>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [terminalRequest, setTerminalRequest] = useState<TerminalRequest>();
  const revealNonce = useRef(0);
  const terminalNonce = useRef(0);

  const active = useMemo(
    () => documents.find((candidate) => candidate.uri === activeUri),
    [documents, activeUri]
  );

  useEffect(() => {
    const unsubscribe = documents.map((controller) =>
      controller.subscribe(() => setDocuments(registry.all()))
    );
    return () => unsubscribe.forEach((dispose) => dispose());
  }, [documents]);

  useEffect(() => () => {
    for (const subscription of watchSubscriptions.values()) {
      subscription.unsubscribe();
      void editorAPI.unwatch(subscription.watchId);
    }
    watchSubscriptions.clear();
  }, []);

  // 偏好只影响显示与编辑选项；读取失败时沿用内置默认值即可，不必打断启动。
  useEffect(() => {
    void editorAPI.readPreferences().then(setPreferences).catch(() => undefined);
  }, []);

  const updatePreferences = (next: Preferences): void => {
    setPreferences(next);
    void editorAPI.writePreferences(next).catch((error: unknown) => {
      setNotice(errorMessage(error, '设置保存失败'));
    });
  };

  const openDocument = async (uri: string, grantId: string): Promise<void> => {
    const result = await editorAPI.readDocument({ id: crypto.randomUUID(), uri, grantId });
    const controller = registry.open(result);
    documentGrants.set(controller.id, grantId);
    setDocuments(registry.all());
    setActiveUri(controller.uri);

    await watchDocument(controller, grantId);
  };

  const watchDocument = async (controller: DocumentController, grantId: string): Promise<void> => {
    if (watchSubscriptions.has(controller.id)) return;
    const unsubscribe = editorAPI.onExternal(controller.id, () => {
      setNotice(controller.dirty
        ? '磁盘文件已变化。当前未保存内容已保留；保存时将检查冲突。'
        : '磁盘文件已变化，请确认是否需要重新打开。');
    });
    try {
      const watchId = await editorAPI.watch({ documentId: controller.id, uri: controller.uri, grantId });
      watchSubscriptions.set(controller.id, { watchId, unsubscribe });
    } catch {
      unsubscribe();
      setNotice('无法监控文件变化；保存前仍会复核磁盘版本。');
    }
  };

  const openFile = async (): Promise<void> => {
    try {
      const selection = await editorAPI.chooseFile();
      if (!selection) return;
      setRoot({ uri: selection.uri, grantId: selection.grantId, kind: 'file' });
      await openDocument(selection.uri, selection.grantId);
    } catch (error) {
      setNotice(errorMessage(error, '打开文件失败'));
    }
  };

  const openFolder = async (): Promise<void> => {
    try {
      const selection = await editorAPI.chooseFolder();
      if (!selection) return;
      // 目录内容由 ExplorerPane 自己读取，这里只切根。
      setRoot({ uri: selection.uri, grantId: selection.grantId, kind: 'directory' });
    } catch (error) {
      setNotice(errorMessage(error, '打开文件夹失败'));
    }
  };

  const persist = async (document: DocumentController, target: SaveSelection): Promise<void> => {
    const collision = registry.get(target.uri);
    if (collision && collision !== document) {
      setNotice('目标文件已在另一个标签中打开。请先切换到该标签或选择其他目标。');
      return;
    }

    const snapshot = {
      text: document.value,
      revision: document.currentRevision,
      meta: { ...document.meta }
    };
    document.setSaving(true);

    try {
      const outcome: SaveOutcome = await editorAPI.save({
        operationId: crypto.randomUUID(),
        documentId: document.id,
        text: snapshot.text,
        revision: snapshot.revision,
        meta: snapshot.meta,
        target: { uri: target.uri, grantId: target.grantId, expectedDisk: target.expectedDisk }
      });

      if (outcome.state === 'committed') {
        const identityChanged = target.uri !== document.uri;
        if (identityChanged) {
          const subscription = watchSubscriptions.get(document.id);
          subscription?.unsubscribe();
          if (subscription) void editorAPI.unwatch(subscription.watchId).catch(() => undefined);
          watchSubscriptions.delete(document.id);
          registry.migrateIdentity(document, target.uri);
        }
        document.acknowledgeSave(outcome.capturedRev, snapshot.text, outcome.actualDisk, snapshot.meta, target.uri);
        documentGrants.set(document.id, target.grantId);
        if (identityChanged) await watchDocument(document, target.grantId);
        setActiveUri(target.uri);
        if (outcome.durability === 'limited') setNotice('文件已写入，但目录耐久性未能确认。');
      } else if (outcome.state === 'commit-unknown') {
        setNotice('保存完成状态未知。请检查磁盘文件后再决定是否重试，系统不会自动覆盖。');
      } else {
        setNotice(outcome.error.message);
      }
    } catch (error) {
      setNotice(errorMessage(error, '保存失败；文档仍保留在编辑器中。'));
    } finally {
      document.setSaving(false);
      setDocuments(registry.all());
    }
  };

  const save = async (): Promise<void> => {
    if (!active) return;
    const grantId = documentGrants.get(active.id) ?? root?.grantId;
    if (!grantId) {
      setNotice('请重新选择有写入权限的文件位置后再保存。');
      return;
    }

    await persist(active, {
      uri: active.uri,
      grantId,
      expectedDisk: active.diskStamp
    });
  };

  const saveAs = async (): Promise<void> => {
    if (!active) return;
    try {
      const target = await editorAPI.chooseSaveTarget(active.uri);
      if (target) await persist(active, target);
    } catch (error) {
      setNotice(errorMessage(error, '另存失败；原文档仍保持打开。'));
    }
  };

  const handleOpenFile = async (entry: DirectoryEntry): Promise<void> => {
    if (!root || entry.type !== 'file') return;
    try {
      await openDocument(entry.uri, root.grantId);
    } catch (error) {
      setNotice(errorMessage(error, '打开文件失败'));
    }
  };

  // 重命名成功后把已打开文档的身份迁到新路径，否则标签仍指向旧路径、保存会写回不存在的文件。
  const handleEntryMoved = async (fromUri: string, toUri: string): Promise<void> => {
    const document = registry.get(fromUri);
    if (!document) return;
    try {
      registry.migrateIdentity(document, toUri);
    } catch (error) {
      setNotice(errorMessage(error, '文件已重命名，但标签无法迁移'));
      return;
    }

    // migrateIdentity 只换 map 的键，controller 自身的 uri 必须同步，否则 activeUri 查不到它。
    document.uri = toUri;
    const subscription = watchSubscriptions.get(document.id);
    subscription?.unsubscribe();
    if (subscription) void editorAPI.unwatch(subscription.watchId).catch(() => undefined);
    watchSubscriptions.delete(document.id);
    const grantId = documentGrants.get(document.id);
    if (grantId) await watchDocument(document, grantId);
    setActiveUri(toUri);
    setDocuments(registry.all());
  };

  // 关闭标签与删除条目共用：解监视、清授权、从注册表移除，并把活动标签挪到合适位置。
  const closeDocuments = (predicate: (document: DocumentController) => boolean): void => {
    const activeIndex = documents.findIndex((document) => document.uri === activeUri);
    const closing = documents.filter(predicate);
    if (closing.length === 0) return;

    for (const document of closing) {
      const subscription = watchSubscriptions.get(document.id);
      subscription?.unsubscribe();
      if (subscription) void editorAPI.unwatch(subscription.watchId).catch(() => undefined);
      watchSubscriptions.delete(document.id);
      documentGrants.delete(document.id);
      registry.close(document.uri);
    }

    const remaining = registry.all();
    setDocuments(remaining);
    if (closing.some((document) => document.uri === activeUri)) {
      setActiveUri(pickNextActiveUri(activeIndex, remaining.map((document) => document.uri)));
    }
  };

  const requestCloseTab = (uri: string): void => {
    const document = registry.get(uri);
    if (!document) return;
    // 有未保存修改时不能静默丢弃，先让用户确认。
    if (document.dirty) {
      setClosingDirty(uri);
      return;
    }
    closeDocuments((candidate) => candidate.uri === uri);
  };

  // 删除成功后关闭该路径（含其下所有文件）已打开的文档。
  const handleEntryRemoved = (uri: string): void => {
    closeDocuments((document) => isSameOrInside(uri, document.uri));
  };

  // 有未保存修改的文档（含被删目录下的文件）不允许直接删除。
  const canRemoveEntry = (uri: string): string | undefined => {
    const hasDirty = registry.all().some((document) => isSameOrInside(uri, document.uri) && document.dirty);
    return hasDirty ? '该文件在编辑器中有未保存修改，请先保存或关闭后再删除' : undefined;
  };

  const openSearchResult = async (uri: string, line: number, column: number): Promise<void> => {
    if (!root) return;
    try {
      await openDocument(uri, root.grantId);
      revealNonce.current += 1;
      setReveal({ uri, line, column, nonce: revealNonce.current });
    } catch (error) {
      setNotice(errorMessage(error, '打开文件失败'));
    }
  };

  const activityItems: ActivityItem[] = [
    {
      id: 'toggle',
      label: sidebarCollapsed ? '展开侧边栏' : '收起侧边栏',
      icon: <IconPanel />,
      active: !sidebarCollapsed,
      onSelect: () => setSidebarCollapsed((current) => !current)
    },
    {
      id: 'search',
      label: '搜索',
      icon: <IconSearch />,
      active: sidebarView === 'search' && !sidebarCollapsed,
      onSelect: () => {
        setSidebarView('search');
        setSidebarCollapsed(false);
      }
    },
    {
      id: 'files',
      label: '资源管理器',
      icon: <IconFiles />,
      active: sidebarView === 'files' && !sidebarCollapsed,
      onSelect: () => {
        setSidebarView('files');
        setSidebarCollapsed(false);
      }
    }
  ];

  // 设置入口固定在活动栏左下角；菜单锚在这个按钮的位置上。
  const footerItems: ActivityItem[] = [
    {
      id: 'settings',
      label: '设置',
      icon: <IconSettings />,
      active: false,
      onSelect: (element) => {
        const rect = element.getBoundingClientRect();
        setSettingsMenu({ x: rect.left, y: rect.top });
      }
    }
  ];

  const settingsMenuItems: ContextMenuItem[] = [
    { id: 'settings', label: '设置', onSelect: () => setSettingsOpen(true) },
    {
      id: 'theme',
      label: '主题',
      // 父项只负责展开子菜单，本身没有动作。
      submenu: [
        {
          id: 'theme-default',
          label: '默认主题（当前）',
          onSelect: () => updatePreferences({ ...preferences, theme: 'default' })
        }
      ]
    }
  ];

  return (
    <div {...stylex.props(styles.root)}>
      <Toolbar
        onOpenFile={() => void openFile()}
        onOpenFolder={() => void openFolder()}
        onSave={() => void save()}
        onSaveAs={() => void saveAs()}
        onFind={() => window.dispatchEvent(new CustomEvent('editor.find'))}
      />
      <div {...stylex.props(styles.body)}>
        <ActivityBar items={activityItems} footerItems={footerItems} />
        <SplitPane
          collapsed={sidebarCollapsed}
          onCollapsedChange={setSidebarCollapsed}
          left={(
            <aside {...stylex.props(styles.sidebar)}>
              {sidebarView === 'search' ? (
                root?.kind === 'directory' ? (
                  <SearchPanel
                    rootUri={root.uri}
                    grantId={root.grantId}
                    onOpen={(uri, line, column) => void openSearchResult(uri, line, column)}
                  />
                ) : (
                  <p {...stylex.props(styles.sidebarHint)}>请先打开一个文件夹</p>
                )
              ) : (
                <ExplorerPane
                  root={root?.kind === 'directory' ? { uri: root.uri, grantId: root.grantId } : undefined}
                  onOpenFile={(entry) => void handleOpenFile(entry)}
                  onOpenTerminal={(directoryUri) => {
                    terminalNonce.current += 1;
                    setTerminalRequest({ cwd: directoryUri, nonce: terminalNonce.current });
                  }}
                  onEntryMoved={(from, to) => void handleEntryMoved(from, to)}
                  onEntryRemoved={handleEntryRemoved}
                  canRemoveEntry={canRemoveEntry}
                  onNotice={setNotice}
                />
              )}
            </aside>
          )}
          right={(
            <main {...stylex.props(styles.main)}>
              <Tabs
                documents={documents}
                activeUri={activeUri}
                onSelect={setActiveUri}
                onClose={requestCloseTab}
              />
              <EditorPane document={active} reveal={reveal} preferences={preferences} />
              <TerminalPanel
                root={root?.kind === 'directory' ? { uri: root.uri, grantId: root.grantId } : undefined}
                request={terminalRequest}
                fontSize={preferences.fontSize}
                onClose={() => setTerminalRequest(undefined)}
                onNotice={setNotice}
              />
            </main>
          )}
        />
      </div>
      <StatusBar document={active} />
      <ConfirmDialog
        open={closingDirty !== undefined}
        title="关闭文件"
        message={`「${closingDirty?.split(/[\\/]/).pop() ?? ''}」有未保存修改，关闭后将丢失。确定关闭吗？`}
        confirmLabel="关闭"
        onConfirm={() => {
          const uri = closingDirty;
          setClosingDirty(undefined);
          if (uri) closeDocuments((document) => document.uri === uri);
        }}
        onCancel={() => setClosingDirty(undefined)}
      />
      <AccessibleDialog
        open={notice !== undefined}
        title="编辑器提示"
        onOpenChange={(open) => { if (!open) setNotice(undefined); }}
      >
        <p>{notice}</p>
      </AccessibleDialog>
      {settingsMenu && (
        <ContextMenu
          x={settingsMenu.x}
          y={settingsMenu.y}
          items={settingsMenuItems}
          onClose={() => setSettingsMenu(undefined)}
        />
      )}
      <SettingsDialog
        open={settingsOpen}
        preferences={preferences}
        onChange={updatePreferences}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
