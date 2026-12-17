import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
  defaultPreferences,
  type BlameSource,
  type DirectoryEntry,
  type GitBlameLine,
  type GitCommitSummary,
  type GitChangeKind,
  type GitRootRequest,
  type OpenDroppedPayload,
  type OpenSelection,
  type Preferences,
  type SaveSelection
} from '../shared/protocol';
import { COMMANDS } from '../shared/commands';
import type { OpenResult, SaveOutcome } from '../shared/document';
import { editorAPI } from './api/editor-api';
import { DocumentRegistry } from './core/document-registry';
import { createId } from './core/id';
import { useLatest } from './core/use-latest';
import type { CommandEntry } from './core/command-list';
import type { DocumentController } from './core/document-controller';
import { ActivityBar, type ActivityItem } from './workbench/ActivityBar';
import { ExplorerPane } from './workbench/ExplorerPane';
import { CommandPalette } from './workbench/CommandPalette';
import { GitPanel } from './workbench/GitPanel';
import { DiffPane } from './workbench/DiffPane';
import { DiffWorkspace, type DiffWorkspaceStatus } from './workbench/DiffWorkspace';
import {
  buildCommitDiffSession,
  buildTabs,
  diffTabUri,
  isCurrentDiffRequest,
  isSameDiffTarget,
  requiresDirtyDiffSwitchConfirmation,
  shouldCloseSessionDocument,
  type DiffSession
} from './workbench/diff-session';
import { useGit } from './git/use-git';
import { changeCount, absolutePath, fileName, relativePath } from './workbench/git-panel-model';
import { SearchPanel } from './workbench/SearchPanel';
import { SettingsPage } from './workbench/SettingsPage';
import { SETTINGS_URI } from './workbench/tab-uris';
import type { TerminalRequest } from './workbench/TerminalPanel';
import { SplitPane } from './workbench/SplitPane';
import { isSameOrInside } from './workbench/entry-paths';
import { IconFiles, IconSearch, IconSettings, IconSourceControl } from './workbench/icons';
import { Tabs, type TabItem } from './workbench/Tabs';
import { EditorGroups } from './workbench/EditorGroups';
import {
  activateTab,
  activeGroup,
  allUris,
  closeTab,
  createInitialLayout,
  findGroupWithUri,
  focusGroup,
  focusUri,
  openUri,
  openUriInGroup,
  removeUris,
  replaceUri,
  splitGroup,
  type EditorLayoutState
} from './workbench/editor-layout';
import { documentModels } from './editor/document-model-pool';
import { clearViewStatesForDocument } from './workbench/view-state-store';
import { IconThemeProvider, useIconThemeLoader } from './workbench/IconThemeProvider';
import type { IconThemeSummary } from '../shared/icon-theme';
import { ConfirmDialog } from './workbench/ConfirmDialog';
import { EditorPane, type RevealTarget } from './workbench/EditorPane';
import { mainLayoutMode } from './workbench/main-layout';
import { DocumentWatchManager } from './workbench/document-watch-manager';
import { decideExternalChange, deletedNotice } from './workbench/external-change';
import { StatusToast, type ToastMessage } from './workbench/StatusToast';
import { raw, resolve, tCount, zhT } from './i18n/translate';
import { useT } from './i18n/I18nProvider';
import { StatusBar } from './workbench/StatusBar';
import { AccessibleDialog } from './ui/radix-boundary';
import { styles } from './styles/workbench.stylex';
import { themeClasses } from './styles/themes.stylex';
import { useTheme } from './theme/use-theme';

// 终端与 xterm 只在用户第一次打开集成终端时才加载：空窗口/未用终端的窗口不再解析 xterm。
const TerminalPanel = lazy(() =>
  import('./workbench/TerminalPanel').then((module) => ({ default: module.TerminalPanel }))
);

const registry = new DocumentRegistry();
const documentGrants = new Map<string, string>();
const documentWatchManager = new DocumentWatchManager({
  onExternal: (documentId, listener) => editorAPI.onExternal(documentId, listener),
  watch: (request) => editorAPI.watch(request),
  unwatch: (watchId) => editorAPI.unwatch(watchId)
});

interface RootSelection {
  uri: string;
  grantId: string;
  kind: 'file' | 'directory';
}

// 命令面板只列内置命令：id 沿用 shared 的约定，标题取自 i18n 字典。
const BUILTIN_COMMANDS: CommandEntry[] = [
  { command: COMMANDS.openFile, title: zhT('toolbar.openFile') },
  { command: COMMANDS.openFolder, title: zhT('toolbar.openFolder') },
  { command: COMMANDS.newWindow, title: zhT('window.new'), keybinding: 'meta+shift+n' },
  { command: COMMANDS.save, title: zhT('common.save') },
  { command: COMMANDS.saveAs, title: zhT('toolbar.saveAs') },
  { command: COMMANDS.find, title: zhT('common.find'), keybinding: 'meta+f' },
  { command: COMMANDS.splitEditor, title: zhT('editor.split'), keybinding: 'meta+\\' }
];

export function App(): JSX.Element {
  const t = useT();
  const [documents, setDocuments] = useState<DocumentController[]>([]);
  const [layout, setLayout] = useState<EditorLayoutState>(createInitialLayout);
  const [root, setRoot] = useState<RootSelection>();
  type SidebarView = 'files' | 'search' | 'git';
  const [sidebarView, setSidebarView] = useState<SidebarView>('files');
  // 命令面板：⌘⇧P / Ctrl+Shift+P 打开。
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [reveal, setReveal] = useState<RevealTarget>();
  const [notice, setNotice] = useState<string>();
  const [toast, setToast] = useState<ToastMessage>();
  const [closingDirty, setClosingDirty] = useState<string>();
  const [closingGroupId, setClosingGroupId] = useState<string>();
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  // 图标主题：id 来自偏好，数据由主进程按 id 加载。加载失败时保持 undefined，
  // 所有图标自动走内置矢量兜底——图标缺失不该影响编辑，更不该报错打断用户。
  const iconTheme = useIconThemeLoader(preferences.iconTheme, editorAPI.loadIconTheme);
  // 可用主题列表供设置页下拉。主题文件在应用运行期间不会变，因此只在挂载时取一次。
  const [iconThemes, setIconThemes] = useState<IconThemeSummary[]>([]);
  useEffect(() => {
    let active = true;
    void editorAPI.listIconThemes()
      .then((list) => { if (active) setIconThemes(list); })
      // 取不到列表不阻塞启动：下拉会退化成只剩当前值，图标本身仍走兜底。
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  // 设置页签是否出现在标签栏由布局派生：任一编辑组包含它即视为打开。
  const settingsOpen = useMemo(() => allUris(layout).includes(SETTINGS_URI), [layout]);
  const [terminalRequest, setTerminalRequest] = useState<TerminalRequest>();
  // 首次打开终端后懒加载模块保持挂载，保留 xterm 会话实例与滚动历史。
  const [terminalMounted, setTerminalMounted] = useState(false);

  // 写操作串行化：连点会同时起两个 git 进程抢 index.lock，表现为莫名的「操作失败」。
  const [gitBusy, setGitBusy] = useState(false);
  // 「提交时暂存所有更改」：默认开启，让「写信息 → 提交」一步到位；
  // 用户一旦手动取消暂存某个文件，就说明他想排除它，这里随之关闭，避免提交时又把它加回来。
  const [stageAllOnCommit, setStageAllOnCommit] = useState(true);
  const [diffTarget, setDiffTarget] = useState<{ path: string; title: string; subtitle: string; reveal?: boolean }>();
  // 文件差异工作区成对展示两侧；路径变化时先转 loading，绝不沿用上一份正文。
  const [diffSession, setDiffSession] = useState<DiffSession>();
  const [diffWorkspaceStatus, setDiffWorkspaceStatus] = useState<DiffWorkspaceStatus | 'idle'>('idle');
  const [diffWorkspacePath, setDiffWorkspacePath] = useState('');
  const [diffWorkspaceError, setDiffWorkspaceError] = useState<string>();
  const [pendingDiffRequest, setPendingDiffRequest] = useState<{ path: string; staged: boolean }>();
  // 待确认撤回的文件路径：有值即打开确认框，确认后清空再执行。
  const [discardingPaths, setDiscardingPaths] = useState<string[]>();
  const [diffText, setDiffText] = useState('');
  const [diffError, setDiffError] = useState<string>();
  const [history, setHistory] = useState<GitCommitSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const revealNonce = useRef(0);
  const gitBusyRef = useRef(false);
  const terminalNonce = useRef(0);
  const diffNonce = useRef(0);
  const diffSessionNonce = useRef(0);
  const toastNonce = useRef(0);
  // 提交图跟着 Git 状态一起刷新：提交/暂存/撤回后 status 会变，图也就跟着变。
  const [gitRefreshKey, setGitRefreshKey] = useState(0);

  const currentGroup = activeGroup(layout);
  const activeUri = currentGroup.activeUri;
  const active = useMemo(
    () => documents.find((candidate) => candidate.uri === activeUri),
    [documents, activeUri]
  );
  // 主题解析（含跟随系统）与 Monaco 同步都收在 useTheme 里；这里只拿实际生效的主题挂外壳样式。
  const resolvedTheme = useTheme(preferences.theme);

  // 主题变量与 data-theme 同步到 <html>：Radix Dialog 通过 Portal 渲染在 body 下，
  // 只挂在应用根 div 上时弹窗读不到覆盖后的变量与亮色选择器，会回退成默认深色。
  // 三套主题类互斥：先清掉其它主题类，再挂当前主题类。
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.style.colorScheme = resolvedTheme === 'light' ? 'light' : 'dark';
    for (const theme of Object.values(themeClasses)) {
      const className = stylex.props(theme).className;
      if (className) root.classList.remove(...className.split(' '));
    }
    const activeClassName = stylex.props(themeClasses[resolvedTheme]).className;
    if (activeClassName) root.classList.add(...activeClassName.split(' '));
  }, [resolvedTheme]);

  // 只把「已打开的文件夹」当作仓库根；单文件模式下没有仓库概念。
  const gitRoot = useMemo(
    () => (root?.kind === 'directory' ? { uri: root.uri, grantId: root.grantId } : undefined),
    [root?.uri, root?.grantId, root?.kind]
  );
  const git = useGit(gitRoot);

  // 切换仓库时把「提交时暂存所有更改」复位成默认值：上个仓库的手动取消不该延续过来。
  useEffect(() => {
    setStageAllOnCommit(true);
  }, [gitRoot?.uri]);

  // Git 状态每次刷新都让提交图重新拉一次：提交、暂存、撤回之后图要跟上。
  useEffect(() => {
    setGitRefreshKey((value) => value + 1);
  }, [git.status]);

  // git 的路径基准是仓库根，不是用户打开的目录；打开子目录时两者不同。
  const activePath = useMemo(() => {
    if (!active) return undefined;
    const base = git.status?.repoRoot ?? gitRoot?.uri;
    return base ? relativePath(base, active.uri) : undefined;
  }, [active?.uri, git.status?.repoRoot, gitRoot?.uri]);

  useEffect(() => {
    const unsubscribe = documents.map((controller) =>
      controller.subscribe(() => setDocuments(registry.all()))
    );
    return () => unsubscribe.forEach((dispose) => dispose());
  }, [documents]);

  useEffect(() => () => {
    documentWatchManager.dispose();
  }, []);

  // 主进程据此判断本窗口是否为空窗口、当前打开的是哪个文件夹（同目录去重、空窗口复用）。
  useEffect(() => {
    editorAPI.reportWorkspace(root?.uri ?? null);
  }, [root?.uri]);

  // 窗口标题带当前文件夹名：同时打开多个文件夹窗口时，Dock/窗口切换里才区分得出来。
  useEffect(() => {
    document.title = root ? `${fileName(root.uri)} — ${t('app.title')}` : t('app.title');
  }, [root?.uri, t]);

  // 偏好只影响显示与编辑选项；读取失败时沿用内置默认值即可，不必打断启动。
  useEffect(() => {
    void editorAPI.readPreferences().then(setPreferences).catch(() => undefined);
  }, []);

  const updatePreferences = (next: Preferences): void => {
    setPreferences(next);
    void editorAPI.writePreferences(next).catch((error: unknown) => {
      setNotice(errorMessage(error, t('notice.settingsSaveFailed')));
    });
  };

  /** 普通打开前的公共重置：放弃旧差异请求，收起单文件差异浮层。 */
  const beginNormalOpen = (): void => {
    diffSessionNonce.current += 1;
    setDiffWorkspaceStatus('idle');
    setDiffTarget(undefined);
  };

  /** 读盘并登记单个文档（已打开则复用），返回可编辑的 DocumentController。 */
  const readAndRegisterDocument = async (uri: string, grantId: string): Promise<DocumentController> => {
    const existing = registry.get(uri);
    if (existing) {
      documentGrants.set(existing.id, grantId);
      return existing;
    }
    const result = await editorAPI.readDocument({ id: createId(), uri, grantId });
    const controller = registry.open(result, t);
    documentGrants.set(controller.id, grantId);
    await watchDocument(controller, grantId);
    return controller;
  };

  /**
   * 批量打开多个文件：逐个读盘并登记，单个失败不影响其他文件；
   * 全部追加到目标编辑组（默认当前活动组），只激活首个成功项，其余作为后台标签。
   */
  const openDocuments = async (
    selections: OpenSelection[],
    options: { activateFirst?: boolean; groupId?: string } = {}
  ): Promise<DocumentController[]> => {
    if (selections.length === 0) return [];
    beginNormalOpen();
    const opened: DocumentController[] = [];
    for (const selection of selections) {
      try {
        opened.push(await readAndRegisterDocument(selection.uri, selection.grantId));
      } catch {
        // 单个文件读取失败只计入失败数，不阻断同批其余文件。
      }
    }
    if (opened.length < selections.length) {
      setNotice(t('notice.openFilesFailed', { count: selections.length - opened.length }));
    }
    if (opened.length === 0) return [];
    setDocuments(registry.all());
    setLayout((current) => {
      // 目标组在写回时再解析：读盘期间用户可能已聚焦/收起了某个组，避免把标签放进已不存在的组。
      const targetGroupId = options.groupId ?? current.activeGroupId;
      return opened.reduce(
        (next, controller, index) => openUri(next, controller.uri, {
          groupId: targetGroupId,
          activate: index === 0 && options.activateFirst !== false
        }),
        current
      );
    });
    return opened;
  };

  /** 普通打开单个文件并激活它：文件树、搜索定位、另存为入口共用。 */
  const openDocument = async (
    uri: string,
    grantId: string,
    options: { activate?: boolean; groupId?: string } = {}
  ): Promise<DocumentController> => {
    beginNormalOpen();
    const controller = await readAndRegisterDocument(uri, grantId);
    setDocuments(registry.all());
    setLayout((current) => openUri(current, controller.uri, {
      groupId: options.groupId ?? current.activeGroupId,
      activate: options.activate !== false
    }));
    return controller;
  };

  // 只用于「告知」的消息走右下角提示条，不弹模态框挡住用户正在做的事。
  const showToast = (text: string): void => {
    toastNonce.current += 1;
    setToast({ id: toastNonce.current, text: raw(text) });
  };

  /**
   * 把主进程投递的一批打开条目落到当前窗口：
   * 目录条目设置本窗口工作区根，文件条目批量作为标签打开；打开新工作区/文件时结束旧 diff 会话。
   */
  const applyDroppedPayload = async (payload: OpenDroppedPayload): Promise<void> => {
    if (payload.entries.length === 0) return;
    closeDiffSession();
    const directory = payload.entries.find((entry) => entry.kind === 'directory');
    if (directory) {
      setRoot({ uri: directory.uri, grantId: directory.grantId, kind: 'directory' });
    }
    const files = payload.entries.filter((entry) => entry.kind === 'file');
    if (files.length > 0) {
      await openDocuments(files.map((entry) => ({ uri: entry.uri, grantId: entry.grantId })));
    }
  };

  // 订阅只建立一次，但回调用到的 t / showToast / applyDroppedPayload 会随语言与状态更新。
  // 用 useLatest 提升成稳定引用，避免闭包冻结在挂载那一刻（与下方 keyHandler 同一手法）。
  const openDropped = useLatest({
    apply: applyDroppedPayload,
    notice: setNotice,
    toast: showToast,
    t
  });

  useEffect(() => {
    // 必须先订阅、再握手：主进程收到 rendererReady 才投递冷启动时缓存的拖放路径，
    // 顺序颠倒会让第一批拖放没有监听者而永久丢失。
    const unsubscribe = editorAPI.onOpenDropped((payload) => {
      const handlers = openDropped.current;
      void handlers.apply(payload).catch((error: unknown) => {
        handlers.notice(errorMessage(error, handlers.t('notice.openDroppedFailed')));
      });
      if (payload.ignoredCount > 0) {
        handlers.toast(handlers.t('notice.droppedIgnored', { count: payload.ignoredCount }));
      }
    });
    editorAPI.notifyReady();
    return unsubscribe;
  }, []);

  const watchDocument = async (controller: DocumentController, grantId: string): Promise<void> => {
    const request = { documentId: controller.id, uri: controller.uri, grantId };
    await documentWatchManager.watch(
      request,
      () => registry.get(controller.uri) === controller && documentGrants.get(controller.id) === grantId,
      () => void applyExternalChange(controller, grantId),
      () => showToast(t('notice.watchFailed'))
    );
  };

  /**
   * 磁盘变化先看内容再看印记：fs.watch 在 macOS 上连读取都可能触发，
   * 照单全收就会出现「切换文件时弹窗说文件已变化」。
   * 内容没变直接忽略；干净文档静默重载；有未保存内容才提示，且提示不打断切换。
   */
  const applyExternalChange = async (controller: DocumentController, grantId: string): Promise<void> => {
    const isCurrent = (): boolean => registry.get(controller.uri) === controller;
    if (!isCurrent()) return;

    let snapshot: OpenResult;
    try {
      snapshot = await editorAPI.readDocument({ id: controller.id, uri: controller.uri, grantId });
    } catch {
      if (!isCurrent()) return;
      const gone = await editorAPI
        .stat({ uri: controller.uri, grantId })
        .then((stamp) => !stamp.exists)
        .catch(() => false);
      showToast(gone ? deletedNotice(t) : t('notice.readLatestFailed'));
      return;
    }
    if (!isCurrent()) return;

    const decision = decideExternalChange({
      dirty: controller.dirty,
      knownText: controller.savedValue,
      currentText: snapshot.text
    }, t);
    if (decision.kind === 'ignore') return;
    if (decision.kind === 'notify') {
      showToast(decision.message);
      return;
    }
    controller.reloadFromDisk(snapshot.text, snapshot.disk, snapshot.meta);
  };

  // 一次可选择多个文件：全部打开为标签，但不会替换当前工作区文件夹（root 只由打开文件夹决定）。
  const openFile = async (): Promise<void> => {
    try {
      const selections = await editorAPI.chooseFiles();
      if (selections.length === 0) return;
      await openDocuments(selections);
    } catch (error) {
      setNotice(errorMessage(error, t('notice.openFileFailed')));
    }
  };

  // 打开文件夹交给主进程按多窗口规则路由：空窗口复用，已有工作区的窗口会新开窗口。
  const openFolder = async (): Promise<void> => {
    try {
      await editorAPI.chooseFolder();
    } catch (error) {
      setNotice(errorMessage(error, t('notice.openFolderFailed')));
    }
  };

  // 新建一个空窗口，不附带任何打开请求。
  const createNewWindow = async (): Promise<void> => {
    try {
      await editorAPI.newWindow();
    } catch (error) {
      setNotice(errorMessage(error, t('window.new')));
    }
  };

  const persist = async (document: DocumentController, target: SaveSelection): Promise<void> => {
    // 二进制文档没有可写回的文本；放行会用空串覆盖磁盘上的原文件。
    if (document.isBinary) {
      setNotice(t('document.binaryReadOnly'));
      return;
    }
    const collision = registry.get(target.uri);
    if (collision && collision !== document) {
      setNotice(t('notice.duplicateTab'));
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
        operationId: createId(),
        documentId: document.id,
        text: snapshot.text,
        revision: snapshot.revision,
        meta: snapshot.meta,
        target: { uri: target.uri, grantId: target.grantId, expectedDisk: target.expectedDisk }
      });

      if (outcome.state === 'committed') {
        const previousUri = document.uri;
        const identityChanged = target.uri !== previousUri;
        if (identityChanged) {
          documentWatchManager.close(document.id);
          registry.migrateIdentity(document, target.uri, t);
        }
        document.acknowledgeSave(outcome.capturedRev, snapshot.text, outcome.actualDisk, snapshot.meta, target.uri);
        documentGrants.set(document.id, target.grantId);
        if (identityChanged) await watchDocument(document, target.grantId);
        // 另存为后身份变化：把每个编辑组里的旧标签、活动标签统一迁到新 uri 并聚焦。
        setLayout((current) => {
          const migrated = identityChanged ? replaceUri(current, previousUri, target.uri) : current;
          return focusUri(migrated, target.uri);
        });
        if (outcome.durability === 'limited') setNotice(t('notice.durabilityLimited'));
        // 保存会改变工作区状态，顺手刷新一次，面板与状态栏不必等用户手动点刷新。
        git.refresh();
      } else if (outcome.state === 'commit-unknown') {
        setNotice(t('notice.saveUnknown'));
      } else {
        setNotice(outcome.error.message);
      }
    } catch (error) {
      setNotice(errorMessage(error, t('notice.saveFailed')));
    } finally {
      document.setSaving(false);
      setDocuments(registry.all());
    }
  };

  const save = async (): Promise<void> => {
    if (!active) return;
    const grantId = documentGrants.get(active.id) ?? root?.grantId;
    if (!grantId) {
      setNotice(t('notice.chooseWritableTarget'));
      return;
    }

    await persist(active, {
      uri: active.uri,
      grantId,
      expectedDisk: active.diskStamp
    });
  };

  // 另存为：把指定文档写到用户新选的位置；不传参时默认作用于当前活动文档。
  const saveAs = async (document: DocumentController | undefined = active): Promise<void> => {
    if (!document) return;
    try {
      const target = await editorAPI.chooseSaveTarget(document.uri);
      if (target) await persist(document, target);
    } catch (error) {
      setNotice(errorMessage(error, t('notice.saveAsFailed')));
    }
  };

  // 文件树右键「另存为」：始终作用于被右键的文件；尚未打开时先打开再另存，
  // 避免右键 A 文件却把当前活动文档 B 另存出去的语义错位。
  const saveEntryAs = async (entry: DirectoryEntry): Promise<void> => {
    if (!root || entry.type !== 'file') return;
    let document = registry.get(entry.uri);
    if (!document) {
      try {
        document = await openDocument(entry.uri, root.grantId);
      } catch (error) {
        setNotice(errorMessage(error, t('notice.openFileFailed')));
        return;
      }
    }
    await saveAs(document);
  };

  // 失焦自动保存：主流编辑器的默认行为，省掉「改完忘了存 → Git 面板看不到改动」。
  // 只存 dirty 的文档；失败照常走 notice，不静默吞掉。
  const autoSaveOnBlur = async (document: DocumentController): Promise<void> => {
    if (preferences.autoSave !== 'onBlur') return;
    if (!document.dirty || document.saving) return;
    const grantId = documentGrants.get(document.id) ?? root?.grantId;
    if (!grantId) return;
    await persist(document, { uri: document.uri, grantId, expectedDisk: document.diskStamp });
  };

  const handleOpenFile = async (entry: DirectoryEntry): Promise<void> => {
    if (!root || entry.type !== 'file') return;
    try {
      await openDocument(entry.uri, root.grantId);
    } catch (error) {
      setNotice(errorMessage(error, t('notice.openFileFailed')));
    }
  };

  // 重命名成功后把已打开文档的身份迁到新路径，否则标签仍指向旧路径、保存会写回不存在的文件。
  const handleEntryMoved = async (fromUri: string, toUri: string): Promise<void> => {
    const document = registry.get(fromUri);
    if (!document) return;
    try {
      registry.migrateIdentity(document, toUri, t);
    } catch (error) {
      setNotice(errorMessage(error, t('notice.renameTabFailed')));
      return;
    }

    // migrateIdentity 只换 map 的键，controller 自身的 uri 必须同步，否则标签查不到它。
    document.uri = toUri;
    documentWatchManager.close(document.id);
    const grantId = documentGrants.get(document.id);
    if (grantId) await watchDocument(document, grantId);
    // 所有编辑组里指向旧路径的标签一起迁移，避免分屏中的另一侧还拿着旧 uri。
    setLayout((current) => focusUri(replaceUri(current, fromUri, toUri), toUri));
    setDocuments(registry.all());
  };

  // 关闭标签与删除条目共用：解监视、清授权、从注册表移除、释放共享模型，并从所有编辑组摘掉标签。
  const closeDocuments = (predicate: (document: DocumentController) => boolean): void => {
    const closing = documents.filter(predicate);
    if (closing.length === 0) return;

    const closingUris = closing.map((document) => document.uri);
    const session = diffSession;
    const closesSession = Boolean(session && closing.some((document) => document.uri === session.modifiedUri));

    for (const document of closing) {
      documentWatchManager.close(document.id);
      documentGrants.delete(document.id);
      registry.close(document.uri);
      clearViewStatesForDocument(document.id);
      documentModels.release(document.id);
    }

    // 会话的「改动后」就是这份真实文档：文档关掉，会话也随之结束，否则会留下孤儿页签。
    if (closesSession && session) {
      diffSessionNonce.current += 1;
      setDiffSession(undefined);
      setDiffWorkspaceStatus('idle');
      setDiffWorkspaceError(undefined);
    }

    const remaining = registry.all();
    setDocuments(remaining);
    setLayout((current) => removeUris(current, (uri) =>
      closingUris.includes(uri) ||
      Boolean(session && closesSession && (uri === session.originalUri || uri === session.modifiedUri))
    ));
  };

  const closeOwnedSessionDocument = (session: DiffSession): void => {
    const document = registry.get(session.modifiedUri);
    if (!document || !shouldCloseSessionDocument(session.documentOwnership, document.dirty)) return;
    closeDocuments((candidate) => candidate === document);
  };

  // 关掉会话里的任一侧都等于结束整个会话，所以「改动后」那份真实文档同样要过未保存检查：
  // 不能因为点的是「改动前」就把右侧的修改静默丢掉。
  const sessionTabTarget = (uri: string): DocumentController | undefined => {
    const document = registry.get(uri);
    if (document || !diffSession) return document;
    const inSession = uri === diffSession.originalUri || uri === diffSession.modifiedUri;
    return inSession ? registry.get(diffSession.modifiedUri) : undefined;
  };

  // 切换活动页签时必须同步双栏工作区的可见性：落在会话页签上才展示双栏，否则收起。
  // 点页签、关页签、聚焦编辑组都走这一条判断，避免多处各写一份而漏掉其中一条。
  const updateDiffVisibilityForUri = (uri: string | undefined): void => {
    setDiffWorkspaceStatus(
      diffSession && (uri === diffSession.originalUri || uri === diffSession.modifiedUri) ? 'ready' : 'idle'
    );
  };

  const activateUriInGroup = (groupId: string, uri: string): void => {
    setDiffTarget(undefined);
    setLayout((current) => activateTab(current, groupId, uri));
    updateDiffVisibilityForUri(uri);
  };

  // 点击组内任意区域切换活动组；同时按该组当前标签决定是否展示差异工作区。
  const handleFocusGroup = (groupId: string): void => {
    setLayout((current) => focusGroup(current, groupId));
    const target = layout.groups.find((group) => group.id === groupId);
    if (target) updateDiffVisibilityForUri(target.activeUri);
  };

  // 打开设置页签：已存在则聚焦，否则追加到当前活动组末尾，不会重复创建。
  const openSettingsTab = (): void => {
    setDiffTarget(undefined);
    const existing = findGroupWithUri(layout, SETTINGS_URI);
    if (existing) {
      activateUriInGroup(existing.id, SETTINGS_URI);
      return;
    }
    setLayout((current) => openUri(current, SETTINGS_URI));
    updateDiffVisibilityForUri(SETTINGS_URI);
  };

  // 在单组内关闭一个标签；若该 uri 不再被任何其他组引用，则走完整文档关闭流程。
  const closeTabInGroup = (groupId: string, uri: string): void => {
    const stillOpenElsewhere = layout.groups.some(
      (group) => group.id !== groupId && group.tabs.includes(uri)
    );
    const document = registry.get(uri);
    if (stillOpenElsewhere || !document) {
      const next = closeTab(layout, groupId, uri);
      setLayout(next);
      if (groupId === next.activeGroupId) {
        const group = next.groups.find((candidate) => candidate.id === groupId);
        updateDiffVisibilityForUri(group?.activeUri);
      }
      return;
    }
    closeDocuments((candidate) => candidate.uri === uri);
  };

  const requestCloseTab = (groupId: string, uri: string): void => {
    // 设置页签不是文档：只在当前组摘掉页签，不走未保存检查与文档关闭流程。
    if (uri === SETTINGS_URI) {
      closeTabInGroup(groupId, uri);
      return;
    }
    const guarded = sessionTabTarget(uri);
    // 有未保存修改时不能静默丢弃，先让用户确认；确认后只关闭该组里的这个标签。
    if (guarded?.dirty) {
      setClosingDirty(guarded.uri);
      setClosingGroupId(groupId);
      return;
    }
    // 快照页签不对应任何文档：关掉它就等于结束整个会话，两个页签一起消失。
    if (diffSession && (uri === diffSession.originalUri || uri === diffSession.modifiedUri)) {
      closeDiffSession();
      return;
    }
    if (!guarded) {
      closeTabInGroup(groupId, uri);
      return;
    }
    closeTabInGroup(groupId, uri);
  };

  // 删除成功后关闭该路径（含其下所有文件）已打开的文档。
  const handleEntryRemoved = (uri: string): void => {
    closeDocuments((document) => isSameOrInside(uri, document.uri));
  };

  // 有未保存修改的文档（含被删目录下的文件）不允许直接删除。
  const canRemoveEntry = (uri: string): string | undefined => {
    const hasDirty = registry.all().some((document) => isSameOrInside(uri, document.uri) && document.dirty);
    return hasDirty ? t('notice.dirtyDeleteBlocked') : undefined;
  };

  // 搜索面板的替换会写盘：把这些有未保存修改的文档路径交给它，
  // 由主进程在写盘前排除，否则编辑器里的改动会在下一次自动保存时覆盖替换结果。
  const dirtyUris = useMemo(
    () => documents.filter((document) => document.dirty).map((document) => document.uri),
    [documents]
  );

  const openSearchResult = async (uri: string, line: number, column: number): Promise<void> => {
    if (!root) return;
    try {
      await openDocument(uri, root.grantId);
      revealNonce.current += 1;
      setReveal({ uri, line, column, nonce: revealNonce.current });
    } catch (error) {
      setNotice(errorMessage(error, t('notice.openFileFailed')));
    }
  };

  // 集成终端只接受「用户已授权目录」作为 cwd；Git 面板要执行的 git config --global
  // 与 git init 都在这个目录里跑，所以直接用打开的文件夹，不用仓库根（可能在其上层）。
  const openTerminalAt = (directoryUri: string): void => {
    terminalNonce.current += 1;
    setTerminalMounted(true);
    setTerminalRequest({ cwd: directoryUri, nonce: terminalNonce.current });
  };

  // 暂存与提交前先把仓库内的未保存文档落盘：否则 git 收进索引的是磁盘上的旧内容，
  // 用户会以为刚改的代码进了这次提交。任何一份保存失败就整体中止，绝不提交半新半旧的快照。
  const saveDirtyDocuments = async (): Promise<boolean> => {
    const base = git.status?.repoRoot ?? gitRoot?.uri;
    if (!base) return true;
    for (const document of registry.all()) {
      if (!document.dirty || !isSameOrInside(base, document.uri)) continue;
      const grantId = documentGrants.get(document.id) ?? root?.grantId;
      if (!grantId) {
        setNotice(t('notice.gitDirtyNoGrant', { name: fileName(document.uri) }));
        return false;
      }
      await persist(document, { uri: document.uri, grantId, expectedDisk: document.diskStamp });
      // persist 把失败原因写成提示而不是抛出，这里用 dirty 是否清除来判断是否真的写成功。
      if (document.dirty) return false;
    }
    return true;
  };

  // 所有写操作的唯一入口：串行化 + 统一报错 + 统一刷新。
  // 授权直接用 gitRoot.grantId——用户打开文件夹时拿到的就是 write 授权，无需二次申请。
  // 各调用点只描述「做什么」，不再各自重复授权与忙碌判断（否则四处都要抄一遍，改一处漏三处）。
  // 用 ref 而不是 state 做闸门：同一帧内的连点看到的是旧 state，挡不住第二个请求。
  const runGitWrite = async <T,>(
    action: (request: GitRootRequest) => Promise<T>,
    failure: string
  ): Promise<T | undefined> => {
    if (gitBusyRef.current || !gitRoot) return undefined;
    gitBusyRef.current = true;
    setGitBusy(true);
    try {
      const result = await action({ rootUri: gitRoot.uri, grantId: gitRoot.grantId });
      git.refresh();
      return result;
    } catch (error) {
      setNotice(errorMessage(error, failure));
      return undefined;
    } finally {
      gitBusyRef.current = false;
      setGitBusy(false);
    }
  };

  const stagePaths = (paths: string[]): void => {
    void (async () => {
      if (!(await saveDirtyDocuments())) return;
      await runGitWrite((request) => editorAPI.gitStage({ ...request, paths }), t('notice.stageFailed'));
    })();
  };

  const unstagePaths = (paths: string[]): void => {
    void runGitWrite(async (root) => {
      await editorAPI.gitUnstage({ ...root, paths });
      // 主动取消暂存 = 要把文件排除在本次提交外，关掉「全部暂存」免得提交时又加回来。
      setStageAllOnCommit(false);
    }, t('notice.unstageFailed'));
  };

  // 撤回是破坏性操作：先弹确认框（由下面的 ConfirmDialog 承接），确认后才真正执行。
  // 行级与分组级共用同一条路：分组只是把多个路径一次传进来。
  // 不先保存未保存文档——撤回的语义就是丢弃工作区内容，先保存再丢弃没有意义。
  const discardPaths = (paths: string[]): void => {
    void runGitWrite((request) => editorAPI.gitDiscard({ ...request, paths }), t('notice.discardFailed'));
  };

  const commitChanges = async (message: string): Promise<boolean> => {
    if (!(await saveDirtyDocuments())) return false;
    const result = await runGitWrite(
      (root) => editorAPI.gitCommit({ ...root, message, stageAll: stageAllOnCommit }),
      t('notice.commitFailed')
    );
    if (!result) return false;
    setNotice(t('notice.committed', { hash: result.hash.slice(0, 7) }));
    return true;
  };

  /** 从布局里摘掉会话虚拟页签；真实「改动后」文档若仍打开则保留为普通标签。 */
  const removeSessionTabs = (session: DiffSession | undefined): void => {
    if (!session) return;
    setLayout((current) => removeUris(current, (uri) =>
      uri === session.originalUri || (session.modifiedUri.startsWith('diff://') && uri === session.modifiedUri)
    ));
  };

  /** 把会话两侧页签放进同一编辑组并激活指定一侧；复用已打开的真实文档所在组，避免重复标签。 */
  const presentDiffSession = (session: DiffSession, targetUri: string): void => {
    setDiffTarget(undefined);
    setDiffWorkspaceStatus('ready');
    setLayout((current) => {
      const groupId = findGroupWithUri(current, session.modifiedUri)?.id ?? current.activeGroupId;
      let next = openUriInGroup(current, groupId, session.modifiedUri, { activate: false });
      next = openUriInGroup(next, groupId, session.originalUri, { activate: false });
      return activateTab(next, groupId, targetUri);
    });
  };

  // 点开一个改动文件：左侧「改动前」永远是只读快照；右侧「改动后」在未暂存时
  // 直接打开磁盘上的这份文件，于是继续编辑、保存、外部变更监控全部复用既有链路。
  const loadDiff = async (path: string, staged: boolean): Promise<void> => {
    if (!gitRoot || !root) return;
    const previousSession = diffSession;
    if (previousSession) {
      closeOwnedSessionDocument(previousSession);
      removeSessionTabs(previousSession);
    }
    const requestId = ++diffSessionNonce.current;
    const base = git.status?.repoRoot ?? gitRoot.uri;
    const fileUri = `${base}/${path}`;
    const originalUri = diffTabUri('original', path);
    const changeKind: GitChangeKind | undefined = git.status?.changes.find(
      (change) => change.path === path && change.staged === staged
    )?.kind;

    setDiffSession(undefined);
    setDiffWorkspaceStatus('loading');
    setDiffWorkspacePath(path);
    setDiffWorkspaceError(undefined);
    setDiffTarget(undefined);

    try {
      const diff = await editorAPI.gitFileDiff({ rootUri: gitRoot.uri, grantId: gitRoot.grantId, path, staged });
      if (diffSessionNonce.current !== requestId) return;

      let modifiedUri = diffTabUri('modified', path);
      let editable = false;
      let documentOwnership: DiffSession['documentOwnership'] = 'none';
      if (!staged && diff.editable) {
        try {
          let document = registry.get(fileUri);
          if (document) {
            documentOwnership = 'reused';
          } else {
            const result = await editorAPI.readDocument({ id: createId(), uri: fileUri, grantId: root.grantId });
            if (diffSessionNonce.current !== requestId) return;
            const concurrentlyOpened = registry.get(fileUri);
            if (concurrentlyOpened) {
              document = concurrentlyOpened;
              documentOwnership = 'reused';
            } else {
              document = registry.open(result, t);
              documentOwnership = 'session';
            }
          }
          modifiedUri = fileUri;
          editable = true;
          documentGrants.set(document.id, root.grantId);
          setDocuments(registry.all());
          void watchDocument(document, root.grantId);
        } catch {
          // 无法读取工作区实体时保留双栏，并显示不可用状态，不以 Git 快照冒充可编辑文件。
        }
      }

      if (diffSessionNonce.current !== requestId) {
        if (documentOwnership === 'session') {
          closeOwnedSessionDocument({
            path,
            staged,
            title: fileName(path),
            originalUri,
            modifiedUri: fileUri,
            diff,
            editable: true,
            documentOwnership,
            requestId
          });
        }
        return;
      }
      const session: DiffSession = {
        path,
        staged,
        changeKind,
        title: fileName(path),
        originalUri,
        modifiedUri,
        diff,
        editable,
        documentOwnership,
        requestId
      };
      setDiffSession(session);
      setDiffWorkspaceStatus('ready');
      setDiffWorkspacePath(path);
      presentDiffSession(session, editable ? fileUri : originalUri);
      if (diff.truncated) setNotice(t('notice.diffTruncated'));
    } catch (error) {
      if (diffSessionNonce.current !== requestId) return;
      setDiffSession(undefined);
      setDiffWorkspaceStatus('error');
      setDiffWorkspaceError(errorMessage(error, t('notice.openChangeFailed')));
    }
  };

  // 提交图里点开某个提交的文件：两侧都是历史快照，只读，与工作区差异走同一套双栏。
  const openCommitFileDiff = async (hash: string, path: string): Promise<void> => {
    if (!gitRoot) return;
    const previousSession = diffSession;
    if (previousSession) {
      closeOwnedSessionDocument(previousSession);
      removeSessionTabs(previousSession);
    }
    const requestId = ++diffSessionNonce.current;

    setDiffSession(undefined);
    setDiffWorkspaceStatus('loading');
    setDiffWorkspacePath(path);
    setDiffWorkspaceError(undefined);
    setDiffTarget(undefined);

    try {
      const diff = await editorAPI.gitCommitFileSides({ rootUri: gitRoot.uri, grantId: gitRoot.grantId, hash, path });
      if (diffSessionNonce.current !== requestId) return;
      const session = buildCommitDiffSession({ hash, path, diff, requestId });
      setDiffSession(session);
      setDiffWorkspaceStatus('ready');
      setDiffWorkspacePath(path);
      presentDiffSession(session, session.originalUri);
      if (diff.truncated) setNotice(t('notice.diffTruncated'));
    } catch (error) {
      if (diffSessionNonce.current !== requestId) return;
      setDiffSession(undefined);
      setDiffWorkspaceStatus('error');
      setDiffWorkspaceError(errorMessage(error, t('notice.openCommitChangeFailed')));
    }
  };

  // dirty 工作区文档切换/关闭前复用现有确认框；取消确认时旧 pair 不变。
  const openDiff = async (path: string, staged: boolean): Promise<void> => {
    if (!gitRoot || !root) return;
    if (diffSession && isSameDiffTarget(diffSession, path, staged)) {
      setDiffTarget(undefined);
      setDiffWorkspaceStatus('ready');
      setLayout((current) => focusUri(current, diffSession.editable ? diffSession.modifiedUri : diffSession.originalUri));
      return;
    }
    const rightDocument = diffSession?.editable ? registry.get(diffSession.modifiedUri) : undefined;
    if (diffSession && rightDocument && requiresDirtyDiffSwitchConfirmation(diffSession, rightDocument.dirty, path, staged)) {
      setDiffTarget(undefined);
      setPendingDiffRequest({ path, staged });
      setClosingDirty(rightDocument.uri);
      setClosingGroupId(undefined);
      return;
    }
    await loadDiff(path, staged);
  };

  // 结束会话：只关闭本会话新开的文档；确认丢弃时 allowDirty 才能关闭 dirty 文档。
  const closeDiffSession = (allowDirty = false): void => {
    const session = diffSession;
    diffSessionNonce.current += 1;
    setDiffSession(undefined);
    setDiffWorkspaceStatus('idle');
    setDiffWorkspaceError(undefined);
    setPendingDiffRequest(undefined);
    if (session) {
      // 先摘掉虚拟页签；布局 reducer 会把焦点自动回退到组内剩余标签或相邻组。
      removeSessionTabs(session);
      const document = registry.get(session.modifiedUri);
      if (document && session.documentOwnership === 'session' && (allowDirty || !document.dirty)) {
        closeDocuments((candidate) => candidate === document);
      }
    }
  };

  // 会话内容会随暂存/取消暂存/保存失效：状态一刷新就重取标色；
  // 对应条目已经换组（例如刚被暂存）则结束会话，免得页签里留着过期内容。
  // 历史提交的会话不在工作区变更列表里，天然「查不到」，不能按这条规则收掉。
  useEffect(() => {
    const session = diffSession;
    if (!session || session.commitHash || !gitRoot || !git.status) return undefined;
    const alive = git.status.changes.some((change) => change.path === session.path && change.staged === session.staged);
    if (!alive) {
      if (diffSessionNonce.current === session.requestId) diffSessionNonce.current += 1;
      setDiffSession(undefined);
      setDiffWorkspaceStatus('idle');
      setDiffWorkspaceError(undefined);
      removeSessionTabs(session);
      closeOwnedSessionDocument(session);
      return undefined;
    }
    let cancelled = false;
    const requestId = session.requestId;
    void editorAPI
      .gitFileDiff({ rootUri: gitRoot.uri, grantId: gitRoot.grantId, path: session.path, staged: session.staged })
      .then((diff) => {
        if (!cancelled) setDiffSession((current) => (
          current && isCurrentDiffRequest(current, requestId) ? { ...current, diff } : current
        ));
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [git.status, gitRoot?.uri, gitRoot?.grantId, diffSession?.originalUri, diffSession?.path, diffSession?.staged]);

  const openCommitDiff = (hash: string): void => {
    if (!gitRoot || !activePath) return;
    diffNonce.current += 1;
    const nonce = diffNonce.current;
    setDiffTarget({ path: activePath, title: fileName(activePath), subtitle: hash.slice(0, 7) });
    setDiffText(t('notice.readingCommit'));
    setDiffError(undefined);
    void editorAPI
      .gitShow({ rootUri: gitRoot.uri, grantId: gitRoot.grantId, path: activePath, hash })
      .then((result) => {
        if (nonce !== diffNonce.current) return;
        setDiffText(result.text.length > 0 ? result.text : t('notice.commitNoChange'));
      })
      .catch((error: unknown) => {
        if (nonce !== diffNonce.current) return;
        setDiffText('');
        setDiffError(errorMessage(error, t('notice.readCommitFailed')));
      });
  };

  // 当前文件的历史：只在「换文件 / 状态刷新」时拉一次，不做轮询。
  useEffect(() => {
    if (!gitRoot || !activePath) {
      setHistory([]);
      setHistoryLoading(false);
      return undefined;
    }
    let cancelled = false;
    setHistoryLoading(true);
    void editorAPI
      .gitLog({ rootUri: gitRoot.uri, grantId: gitRoot.grantId, path: activePath, limit: 20 })
      .then((result) => { if (!cancelled) setHistory(result.commits); })
      .catch(() => { if (!cancelled) setHistory([]); })
      .finally(() => { if (!cancelled) setHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [gitRoot?.uri, gitRoot?.grantId, activePath, git.status]);

  // 只读快照的 blame 都针对「正在看的那份内容」：暂存查索引，历史提交查那个提交。
  // 两者都用同一个路径（diffWorkspacePath），只是 source 不同。
  const repoBase = git.status?.repoRoot ?? gitRoot?.uri;
  const snapshotBlameUri = useMemo(
    () => (repoBase && diffWorkspacePath ? absolutePath(repoBase, diffWorkspacePath) : undefined),
    [repoBase, diffWorkspacePath]
  );

  // 行内 blame：光标行变化时由编辑器调用；关掉开关就返回 undefined，装饰随之清空。
  // source 决定读哪份内容：可编辑编辑器取工作区，暂存快照取索引，历史提交取 revision。
  const blameProvider = useMemo(() => {
    if (!gitRoot || !preferences.gitBlameInline) return undefined;
    return async (line: number, source: BlameSource = 'worktree', revision?: string): Promise<GitBlameLine | null> => {
      const fileUri = source === 'worktree' ? active?.uri : snapshotBlameUri;
      if (!fileUri) return null;
      return editorAPI.gitBlame({ rootUri: gitRoot.uri, grantId: gitRoot.grantId, fileUri, line, source, revision });
    };
  }, [gitRoot?.uri, gitRoot?.grantId, preferences.gitBlameInline, active?.uri, snapshotBlameUri]);

  /** 在指定组右侧拆分：默认把该组当前活动标签复制过去，两侧共享 model 实时同步。 */
  const splitActiveEditor = (groupId: string = layout.activeGroupId): void => {
    const result = splitGroup(layout, groupId);
    setLayout(result.layout);
    setDiffTarget(undefined);
    const created = result.layout.groups.find((group) => group.id === result.groupId);
    updateDiffVisibilityForUri(created?.activeUri);
  };

  // 快捷键订阅只建一次：分屏/新建窗口动作依赖最新布局，用 useLatest 提升成稳定引用避免闭包过期。
  const splitAction = useLatest(splitActiveEditor);
  const newWindowAction = useLatest(createNewWindow);
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLocaleLowerCase() === 'p') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLocaleLowerCase() === 'n') {
        event.preventDefault();
        void newWindowAction.current();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key === '\\') {
        event.preventDefault();
        splitAction.current();
      }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // 命令面板的唯一入口：关掉面板，再按内置命令 id 派发到对应动作。
  const runBuiltinCommand = (command: string): void => {
    setPaletteOpen(false);
    switch (command) {
      case COMMANDS.openFile:
        void openFile();
        return;
      case COMMANDS.openFolder:
        void openFolder();
        return;
      case COMMANDS.newWindow:
        void createNewWindow();
        return;
      case COMMANDS.save:
        void save();
        return;
      case COMMANDS.saveAs:
        void saveAs();
        return;
      case COMMANDS.find:
        window.dispatchEvent(new CustomEvent('editor.find'));
        return;
      case COMMANDS.splitEditor:
        splitActiveEditor();
        return;
      default:
        return;
    }
  };

  // 活动栏各入口共用同一套开关语义：点未激活项 = 打开，点当前项 = 收起。
  // 不再单独放一个「收起侧栏」按钮，避免同一能力有两个入口。
  const showSidebarView = (view: SidebarView): void => {
    const alreadyOpen = !sidebarCollapsed && sidebarView === view;
    setSidebarView(view);
    setSidebarCollapsed(alreadyOpen);
  };

  const activityItems: ActivityItem[] = [
    {
      id: 'files',
      label: t('activityBar.explorer'),
      icon: <IconFiles />,
      active: sidebarView === 'files' && !sidebarCollapsed,
      onSelect: () => showSidebarView('files')
    },
    {
      id: 'search',
      label: t('common.search'),
      icon: <IconSearch />,
      active: sidebarView === 'search' && !sidebarCollapsed,
      onSelect: () => showSidebarView('search')
    },
    {
      id: 'git',
      label: t('common.sourceControl'),
      icon: <IconSourceControl />,
      active: sidebarView === 'git' && !sidebarCollapsed,
      // 徽标是未提交文件数：有改动时才出现，避免常驻噪音。
      badge: changeCount(git.status),
      onSelect: () => showSidebarView('git')
    }
  ];

  // 设置入口固定在活动栏左下角：点击直接在右侧主区域打开（或激活）设置页签。
  const footerItems: ActivityItem[] = [
    {
      id: 'settings',
      label: t('common.settings'),
      icon: <IconSettings />,
      active: activeUri === SETTINGS_URI,
      onSelect: () => openSettingsTab()
    }
  ];

  const tabItems = useMemo(
    () => buildTabs(documents, diffSession, t, settingsOpen),
    [documents, diffSession, t, settingsOpen]
  );
  const tabItemsByUri = useMemo(
    () => new Map(tabItems.map((item) => [item.uri, item])),
    [tabItems]
  );

  // 每组只渲染自己标签列表里的标签，标题/脏标记继续复用 buildTabs 的统一产物。
  const itemsForGroup = (groupId: string): TabItem[] => {
    const group = layout.groups.find((candidate) => candidate.id === groupId);
    if (!group) return [];
    return group.tabs
      .map((uri) => tabItemsByUri.get(uri))
      .filter((item): item is TabItem => item !== undefined);
  };

  // 单个编辑组的内容：标签栏（带拆分按钮）+ 设置页/差异浮层/编辑器。
  const renderGroup = (groupId: string): JSX.Element => {
    const group = layout.groups.find((candidate) => candidate.id === groupId);
    const groupActiveUri = group?.activeUri;
    const document = groupActiveUri ? registry.get(groupActiveUri) : undefined;
    const isActiveGroup = groupId === layout.activeGroupId;
    return (
      <>
        <Tabs
          items={itemsForGroup(groupId)}
          activeUri={groupActiveUri}
          groupLabel={t('editor.groupLabel')}
          onSelect={(uri) => activateUriInGroup(groupId, uri)}
          onClose={(uri) => requestCloseTab(groupId, uri)}
          onSplit={() => splitActiveEditor(groupId)}
        />
        {groupActiveUri === SETTINGS_URI ? (
          <SettingsPage
            preferences={preferences}
            onChange={updatePreferences}
            // 图标主题列表由 App 取好后注入：设置页本身不发 IPC。
            iconThemes={iconThemes}
            // 模型增删的反馈走非阻塞 Toast：设置页不该因为一次保存而弹窗打断。
            onNotice={showToast}
          />
        ) : isActiveGroup && diffTarget ? (
          <DiffPane
            title={diffTarget.title}
            subtitle={diffTarget.subtitle}
            text={diffError ? t('notice.diffReadFailed', { error: diffError }) : diffText}
            fontSize={preferences.fontSize}
            revealFirstHunk={diffTarget.reveal}
            onClose={() => { setDiffTarget(undefined); setDiffError(undefined); }}
          />
        ) : document ? (
          <EditorPane
            document={document}
            groupId={groupId}
            reveal={reveal}
            preferences={preferences}
            blame={blameProvider}
            onBlur={(blurred) => void autoSaveOnBlur(blurred)}
          />
        ) : (
          <div role="status" {...stylex.props(styles.editorGroupEmpty)}>{t('editor.groupEmpty')}</div>
        )}
      </>
    );
  };

  // 双栏工作区只在没有单文件浮层时占据主区。
  const diffWorkspaceVisible = diffWorkspaceStatus !== 'idle' && !diffTarget;
  const mainMode = mainLayoutMode(diffWorkspaceVisible);
  const mainLayoutStyle = mainMode === 'diff-workspace' ? styles.mainDiffWorkspace : undefined;
  const closesReusedDiffDocument = Boolean(
    closingDirty && diffSession?.modifiedUri === closingDirty && diffSession.documentOwnership !== 'session'
  );

  return (
    // 图标主题 Provider 包在最外层：文件树、标签页、Git 面板都在它下面，
    // 只在这一处注入，三个渲染点自动拿到同一个主题，不会出现「一部分换了一部分没换」。
    <IconThemeProvider theme={iconTheme}>
      {/* data-theme 供无法走 StyleX 的全局 CSS 做亮色适配（见 styles/global.css）。 */}
      <div
        {...stylex.props(styles.root, themeClasses[resolvedTheme], resolvedTheme === 'light' && styles.rootLight)}
        data-theme={resolvedTheme}
        // 窗口内拖入文件/文件夹：阻止 Electron 默认导航，把真实路径交给主进程统一路由（与 Dock 拖放同一链路）。
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) event.preventDefault();
        }}
        onDrop={(event) => {
          if (event.dataTransfer.files.length === 0) return;
          event.preventDefault();
          const paths = Array.from(event.dataTransfer.files)
            .map((file) => editorAPI.getPathForFile(file))
            .filter((path) => path.length > 0);
          if (paths.length === 0) return;
          void editorAPI.openPaths(paths).catch((error: unknown) => {
            setNotice(errorMessage(error, t('notice.openDroppedFailed')));
          });
        }}
      >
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
                    dirtyUris={dirtyUris}
                    onOpen={(uri, line, column) => void openSearchResult(uri, line, column)}
                  />
                ) : (
                  <p {...stylex.props(styles.sidebarHint)}>{t('app.openFolderFirst')}</p>
                )
              ) : sidebarView === 'git' ? (
                <GitPanel
                  rootUri={gitRoot?.uri}
                  status={git.status}
                  error={git.error}
                  loading={git.loading}
                  activePath={activePath}
                  history={history}
                  historyLoading={historyLoading}
                  blameInline={preferences.gitBlameInline}
                  busy={gitBusy}
                  stageAllOnCommit={stageAllOnCommit}
                  onToggleStageAll={setStageAllOnCommit}
                  onRefresh={git.refresh}
                  onOpenDiff={(path, staged) => void openDiff(path, staged)}
                  onOpenCommitFile={(hash, path) => void openCommitFileDiff(hash, path)}
                  refreshKey={gitRefreshKey}
                  root={gitRoot}
                  onStage={stagePaths}
                  onUnstage={unstagePaths}
                  onDiscard={(path) => setDiscardingPaths([path])}
                  onDiscardAll={(paths) => setDiscardingPaths(paths)}
                  onCommit={commitChanges}
                  onOpenCommit={openCommitDiff}
                  onOpenTerminal={() => { if (gitRoot) openTerminalAt(gitRoot.uri); }}
                  onToggleBlame={(value) => updatePreferences({ ...preferences, gitBlameInline: value })}
                  onReveal={(path) => {
                    if (!gitRoot) return;
                    void editorAPI
                      .gitReveal({ rootUri: gitRoot.uri, grantId: gitRoot.grantId, path })
                      .catch((error: unknown) => setNotice(errorMessage(error, t('notice.revealInFinderFailed'))));
                  }}
                />
              ) : (
                <ExplorerPane
                  root={root?.kind === 'directory' ? { uri: root.uri, grantId: root.grantId } : undefined}
                  onOpenFile={(entry) => void handleOpenFile(entry)}
                  onOpenTerminal={openTerminalAt}
                  onEntryMoved={(from, to) => void handleEntryMoved(from, to)}
                  onEntryRemoved={handleEntryRemoved}
                  canRemoveEntry={canRemoveEntry}
                  onSaveAs={(entry) => void saveEntryAs(entry)}
                  onNotice={(message) => setNotice(resolve(message, t))}
                />
              )}
            </aside>
          )}
          right={(
            <main {...stylex.props(styles.main, mainLayoutStyle)}>
              {diffWorkspaceVisible ? (
                <DiffWorkspace
                  session={diffSession}
                  status={diffWorkspaceStatus}
                  path={diffWorkspacePath}
                  title={fileName(diffWorkspacePath)}
                  error={diffWorkspaceError}
                  document={diffSession?.editable ? registry.get(diffSession.modifiedUri) : undefined}
                  preferences={preferences}
                  blame={blameProvider}
                  onEditorBlur={(document) => void autoSaveOnBlur(document)}
                  onClose={() => {
                    if (diffSession) {
                      const groupId = findGroupWithUri(layout, diffSession.originalUri)?.id ?? layout.activeGroupId;
                      requestCloseTab(groupId, diffSession.originalUri);
                    } else {
                      closeDiffSession();
                    }
                  }}
                />
              ) : (
                <EditorGroups
                  layout={layout}
                  renderGroup={renderGroup}
                  onFocusGroup={handleFocusGroup}
                />
              )}
              {/* 底部面板在每一块渲染区之外：看差异工作区时终端照旧可用；首次使用才加载 xterm。 */}
              {terminalMounted && (
                <Suspense fallback={null}>
                  <TerminalPanel
                    root={root?.kind === 'directory' ? { uri: root.uri, grantId: root.grantId } : undefined}
                    request={terminalRequest}
                    fontSize={preferences.fontSize}
                    onClose={() => setTerminalRequest(undefined)}
                    onNotice={setNotice}
                  />
                </Suspense>
              )}
            </main>
          )}
        />
      </div>
      <StatusBar
        document={active}
        git={git.status}
        onOpenGit={() => showSidebarView('git')}
        onOpenCommands={() => setPaletteOpen(true)}
      />
      <CommandPalette
        open={paletteOpen}
        commands={BUILTIN_COMMANDS}
        onRun={runBuiltinCommand}
        onClose={() => setPaletteOpen(false)}
      />
      <StatusToast toast={toast} onDismiss={() => setToast(undefined)} />
      <ConfirmDialog
        open={discardingPaths !== undefined}
        title={t('dialog.discardTitle')}
        message={discardingPaths && discardingPaths.length > 1
          ? tCount(t, 'dialog.discardMany', discardingPaths.length)
          : t('dialog.discardOne', { name: fileName(discardingPaths?.[0] ?? '') })}
        confirmLabel={t('dialog.discardTitle')}
        onConfirm={() => {
          const paths = discardingPaths;
          setDiscardingPaths(undefined);
          if (paths && paths.length > 0) discardPaths(paths);
        }}
        onCancel={() => setDiscardingPaths(undefined)}
      />
      <ConfirmDialog
        open={closingDirty !== undefined}
        title={t('dialog.closeFileTitle')}
        message={closesReusedDiffDocument
          ? t('dialog.closeDiffDirty', { name: closingDirty?.split(/[\\/]/).pop() ?? '' })
          : t('dialog.closeDirty', { name: closingDirty?.split(/[\\/]/).pop() ?? '' })}
        confirmLabel={t('common.close')}
        onConfirm={() => {
          const uri = closingDirty;
          const groupId = closingGroupId;
          const queuedDiff = pendingDiffRequest;
          setClosingDirty(undefined);
          setClosingGroupId(undefined);
          setPendingDiffRequest(undefined);
          if (!uri) return;
          // 会话里的文件关掉即结束整个 pair；明确确认后允许关闭会话新开的 dirty 文档。
          if (diffSession && (uri === diffSession.originalUri || uri === diffSession.modifiedUri)) {
            closeDiffSession(true);
          } else if (queuedDiff) {
            // 切换 diff 前放弃旧右侧文档：需要关闭整份文档及其所有组内标签。
            closeDocuments((document) => document.uri === uri);
          } else if (groupId) {
            // 用户只是关闭某个编辑组里的标签：其他组若还有该文档的视图就保留。
            closeTabInGroup(groupId, uri);
          } else {
            closeDocuments((document) => document.uri === uri);
          }
          if (queuedDiff) void loadDiff(queuedDiff.path, queuedDiff.staged);
        }}
        onCancel={() => {
          setClosingDirty(undefined);
          setClosingGroupId(undefined);
          setPendingDiffRequest(undefined);
        }}
      />
      <AccessibleDialog
        open={notice !== undefined}
        title={t('app.editorNoticeTitle')}
        onOpenChange={(open) => { if (!open) setNotice(undefined); }}
      >
        <p>{notice}</p>
      </AccessibleDialog>
      </div>
    </IconThemeProvider>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
