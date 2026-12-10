import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
  defaultPreferences,
  type BlameSource,
  type DirectoryEntry,
  type ExtensionTextEdit,
  type ExtensionStatusItem,
  type GitBlameLine,
  type GitCommitSummary,
  type GitChangeKind,
  type GitRootRequest,
  type Preferences,
  type SaveSelection
} from '../shared/protocol';
import type { ExtensionSummary } from './extensions/market-catalog';
import { useExtensionMarket } from './extensions/use-extension-market';
import { useExtensionSettings } from './extensions/use-extension-settings';
import type { OpenResult, SaveOutcome } from '../shared/document';
import { editorAPI } from './api/editor-api';
import { DocumentRegistry } from './core/document-registry';
import { createId } from './core/id';
import type { DocumentController } from './core/document-controller';
import { ActivityBar, type ActivityItem } from './workbench/ActivityBar';
import { ContextMenu, type ContextMenuItem } from './workbench/ContextMenu';
import { ExplorerPane } from './workbench/ExplorerPane';
import { ExtensionsPanel } from './workbench/ExtensionsPanel';
import { ExtensionDetails } from './workbench/ExtensionDetails';
import { ExtensionConfigPanel } from './workbench/ExtensionConfigPanel';
import { ExtensionMonogram, monogramTone } from './workbench/ExtensionMonogram';
import { CommandPalette } from './workbench/CommandPalette';
import { WebviewPanel, type ExtensionWebview } from './workbench/WebviewPanel';
import { ExtensionRequestDialog, type PendingExtensionRequest } from './workbench/ExtensionRequestDialog';
import { ExtensionViewsPanel } from './workbench/ExtensionViewsPanel';
import { commandEntries, commandForCombo, comboOf, extnameOf, menuActions, type CommandEntry } from './extensions/commands';
import { extensionContainers } from './extensions/extension-policy';
import { refreshThemes } from './extensions/declarative-host';
import { ensureLanguageProviders } from './extensions/language-bridge';
import { installDiagnosticsBridge } from './extensions/diagnostics-bridge';
import { applyExtensionEdits } from './extensions/edits-bridge';
import { installDecorationsBridge } from './extensions/decorations-bridge';
import { languageFor } from './editor/language';
import { GitPanel } from './workbench/GitPanel';
import { DiffPane } from './workbench/DiffPane';
import { DiffWorkspace, type DiffWorkspaceStatus } from './workbench/DiffWorkspace';
import {
  buildCommitDiffSession,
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
import { SettingsDialog } from './workbench/SettingsDialog';
import { TerminalPanel, type TerminalRequest } from './workbench/TerminalPanel';
import { DebugToolbar } from './workbench/DebugToolbar';
import { pathToUri, uriToPath } from './workbench/debug-model';
import { useDebugSession } from './workbench/use-debug-session';
import { SplitPane } from './workbench/SplitPane';
import { isSameOrInside } from './workbench/entry-paths';
import { IconExtensions, IconFiles, IconSearch, IconSettings, IconSourceControl } from './workbench/icons';
import { Tabs, pickNextActiveUri } from './workbench/Tabs';
import { ConfirmDialog } from './workbench/ConfirmDialog';
import { EditorPane, type RevealTarget } from './workbench/EditorPane';
import { mainLayoutMode } from './workbench/main-layout';
import { extensionTabId, extensionTabUri, mainTabs } from './workbench/main-tabs';
import { DocumentWatchManager } from './workbench/document-watch-manager';
import { decideExternalChange, DELETED_NOTICE } from './workbench/external-change';
import { StatusToast, type ToastMessage } from './workbench/StatusToast';
import { raw } from './i18n/translate';
import { Toolbar } from './workbench/Toolbar';
import { StatusBar } from './workbench/StatusBar';
import { AccessibleDialog } from './ui/radix-boundary';
import { styles } from './styles/workbench.stylex';

const registry = new DocumentRegistry();
const documentGrants = new Map<string, string>();
// 无断点时返回同一个空数组：保证传给编辑器的引用稳定，不会每渲染都触发装饰重算。
const EMPTY_BREAKPOINTS: number[] = [];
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

// 内置命令：command id 用 VS Code 的约定，扩展与用户都不必再记一套名字。
const BUILTIN_COMMANDS: CommandEntry[] = [
  { command: 'editor.action.formatDocument', title: '格式化文档', extensionId: '', keybinding: 'shift+alt+f', active: true }
];

export function App(): JSX.Element {
  const [documents, setDocuments] = useState<DocumentController[]>([]);
  const [activeUri, setActiveUri] = useState<string>();
  const [root, setRoot] = useState<RootSelection>();
  type SidebarView = 'files' | 'search' | 'extensions-market' | 'git'
    | `extension:${string}` // 扩展声明的活动栏容器（树视图）
    | `extension-config:${string}`; // 已安装扩展的配置抽屉
  const [sidebarView, setSidebarView] = useState<SidebarView>('files');
  const [selectedExtension, setSelectedExtension] = useState<ExtensionSummary>();
  // 待确认「执行扩展代码」的扩展；确认前不会激活。
  const [trustingExtension, setTrustingExtension] = useState<ExtensionSummary>();
  // 扩展通过宿主写进状态栏的项，按扩展 id 分组覆盖。
  const [extensionItems, setExtensionItems] = useState<ExtensionStatusItem[]>([]);
  // 命令面板：⌘⇧P / Ctrl+Shift+P 打开。
  const [paletteOpen, setPaletteOpen] = useState(false);
  // 扩展 Webview 面板：同一时间只显示一个，和扩展详情页一样占主区。
  const [webview, setWebview] = useState<ExtensionWebview>();
  // 扩展发起的交互请求（QuickPick / InputBox / 带按钮的消息框）。
  const [extensionRequest, setExtensionRequest] = useState<PendingExtensionRequest>();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [reveal, setReveal] = useState<RevealTarget>();
  const [notice, setNotice] = useState<string>();
  const [toast, setToast] = useState<ToastMessage>();
  const [closingDirty, setClosingDirty] = useState<string>();
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences);
  const [settingsMenu, setSettingsMenu] = useState<{ x: number; y: number }>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [terminalRequest, setTerminalRequest] = useState<TerminalRequest>();

  // 扩展创建的终端：转成面板能消费的 adopt 请求，和用户手动开终端互不干扰。
  const [extensionTerminal, setExtensionTerminal] = useState<{
    id: string;
    name: string;
    action: 'create' | 'show';
    nonce: number;
  }>();
  // 暂存/提交的写授权只申请一次，用户拒绝后本次会话不再重复打开系统确认框。
  // 授权按目录签发，所以切换文件夹时必须一起清空，否则会拿上一个仓库的授权去操作新仓库。
  const [gitWriteGrantId, setGitWriteGrantId] = useState<string>();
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

  const active = useMemo(
    () => documents.find((candidate) => candidate.uri === activeUri),
    [documents, activeUri]
  );

  // 只把「已打开的文件夹」当作仓库根；单文件模式下没有仓库概念。
  const gitRoot = useMemo(
    () => (root?.kind === 'directory' ? { uri: root.uri, grantId: root.grantId } : undefined),
    [root?.uri, root?.grantId, root?.kind]
  );
  const git = useGit(gitRoot);
  // 当前打开的插件配置抽屉：sidebarView 里 `extension-config:<id>` 表示选中了哪个扩展。
  const configExtensionId = sidebarView.startsWith('extension-config:')
    ? sidebarView.slice('extension-config:'.length)
    : undefined;
  // 扩展设置的数据与写入都在这里：设置对话框与侧栏抽屉共用同一份数据源。
  // 打开设置（或任一插件抽屉）时才拉取，关掉后不再重试——重开时 hook 会自动 reload。
  const extensionSettings = useExtensionSettings(settingsOpen || configExtensionId !== undefined);

  useEffect(() => {
    setGitWriteGrantId(undefined);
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

  // 扩展设置的写入失败要用同一套提示（对话框里没有位置放错误条）。
  const updateExtensionSetting = (id: string, key: string, value: unknown): void => {
    void extensionSettings.update(id, key, value).catch((error: unknown) => {
      setNotice(errorMessage(error, '扩展设置保存失败'));
    });
  };

  const openDocument = async (uri: string, grantId: string): Promise<void> => {
    diffSessionNonce.current += 1;
    setDiffWorkspaceStatus('idle');
    const result = await editorAPI.readDocument({ id: createId(), uri, grantId });
    const controller = registry.open(result);
    documentGrants.set(controller.id, grantId);
    setDocuments(registry.all());
    setActiveUri(controller.uri);
    setDiffTarget(undefined);

    await watchDocument(controller, grantId);
  };

  // 只用于「告知」的消息走右下角提示条，不弹模态框挡住用户正在做的事。
  const showToast = (text: string): void => {
    toastNonce.current += 1;
    setToast({ id: toastNonce.current, text: raw(text) });
  };

  /**
   * 跳到调试位置：适配器给的可能是文件系统路径，也可能是 file:// 标识，先统一成路径。
   * 已打开的文件直接跳；在当前工作区内就先打开再跳；都不满足就明确告知，不静默失败。
   */
  const revealDebugLocation = (path: string, line: number, column: number): void => {
    const uri = uriToPath(path);
    const jump = (): void => {
      revealNonce.current += 1;
      setReveal({ uri, line, column: Math.max(0, column - 1), nonce: revealNonce.current });
    };
    if (registry.get(uri)) {
      // 差异视图占着主区时先退出来（与点标签栏同一条路径），否则跳转发生在看不见的地方。
      setDiffTarget(undefined);
      setDiffWorkspaceStatus('idle');
      setActiveUri(uri);
      jump();
      return;
    }
    if (root?.kind === 'directory' && isSameOrInside(root.uri, uri)) {
      void openDocument(uri, root.grantId)
        .then(jump)
        .catch((error: unknown) => setNotice(errorMessage(error, '无法打开调试位置')));
      return;
    }
    showToast(`调试位置不在当前工作区：${uri}`);
  };

  const debug = useDebugSession({ onReveal: revealDebugLocation });

  // 断点按文件归集：编辑器只拿到当前文件的那些行。
  const activeBreakpoints = useMemo(
    () => (active ? debug.breakpoints[pathToUri(active.uri)] ?? EMPTY_BREAKPOINTS : EMPTY_BREAKPOINTS),
    [active?.uri, debug.breakpoints]
  );

  // 执行行只在「选中的栈帧正是当前文件」时标出，别的文件不该出现高亮。
  const executionLine = useMemo(() => {
    if (!active || debug.state.status !== 'stopped') return undefined;
    const frame = debug.state.frames.find((item) => item.id === debug.state.selectedFrameId);
    return frame && uriToPath(frame.sourcePath) === active.uri ? frame.line : undefined;
  }, [active?.uri, debug.state.status, debug.state.frames, debug.state.selectedFrameId]);

  const toggleBreakpoint = useCallback((line: number): void => {
    if (active) debug.toggleBreakpoint(active.uri, line);
    // active 的内容不影响回调语义，只有 uri 决定断点归属。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.uri, debug.toggleBreakpoint]);

  const watchDocument = async (controller: DocumentController, grantId: string): Promise<void> => {
    const request = { documentId: controller.id, uri: controller.uri, grantId };
    await documentWatchManager.watch(
      request,
      () => registry.get(controller.uri) === controller && documentGrants.get(controller.id) === grantId,
      () => void applyExternalChange(controller, grantId),
      () => showToast('无法监控文件变化；保存前仍会复核磁盘版本。')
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
      showToast(gone ? DELETED_NOTICE : '无法读取磁盘上的最新内容；保存前会再次核对。');
      return;
    }
    if (!isCurrent()) return;

    const decision = decideExternalChange({
      dirty: controller.dirty,
      knownText: controller.savedValue,
      currentText: snapshot.text
    });
    if (decision.kind === 'ignore') return;
    if (decision.kind === 'notify') {
      showToast(decision.message);
      return;
    }
    controller.reloadFromDisk(snapshot.text, snapshot.disk, snapshot.meta);
  };

  const openFile = async (): Promise<void> => {
    try {
      const selection = await editorAPI.chooseFile();
      if (!selection) return;
      closeDiffSession();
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
      closeDiffSession();
      setRoot({ uri: selection.uri, grantId: selection.grantId, kind: 'directory' });
    } catch (error) {
      setNotice(errorMessage(error, '打开文件夹失败'));
    }
  };

  // reason: 1=手动 2=延迟自动 3=失焦自动（与 TextDocumentSaveReason 一致）。
  const persist = async (document: DocumentController, target: SaveSelection, reason: 1 | 2 | 3 = 1): Promise<void> => {
    const collision = registry.get(target.uri);
    if (collision && collision !== document) {
      setNotice('目标文件已在另一个标签中打开。请先切换到该标签或选择其他目标。');
      return;
    }

    // 保存前给扩展一次改正文的机会（格式化 / ESLint fix），等它改完再取快照。
    await editorAPI
      .notifyWillSave({ uri: document.uri, text: document.value, reason })
      .catch(() => undefined);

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
        const identityChanged = target.uri !== document.uri;
        if (identityChanged) {
          documentWatchManager.close(document.id);
          registry.migrateIdentity(document, target.uri);
        }
        document.acknowledgeSave(outcome.capturedRev, snapshot.text, outcome.actualDisk, snapshot.meta, target.uri);
        documentGrants.set(document.id, target.grantId);
        if (identityChanged) await watchDocument(document, target.grantId);
        setActiveUri(target.uri);
        if (outcome.durability === 'limited') setNotice('文件已写入，但目录耐久性未能确认。');
        // 保存后通知扩展：lint / 上传 / 生成产物这类工作都挂在这里。
        void editorAPI
          .notifyDocumentSaved({ uri: target.uri, text: snapshot.text, reason })
          .catch(() => undefined);
        // 保存会改变工作区状态，顺手刷新一次，面板与状态栏不必等用户手动点刷新。
        git.refresh();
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

  // 失焦自动保存：主流编辑器的默认行为，省掉「改完忘了存 → Git 面板看不到改动」。
  // 只存 dirty 的文档；失败照常走 notice，不静默吞掉。
  const autoSaveOnBlur = async (document: DocumentController): Promise<void> => {
    if (preferences.autoSave !== 'onBlur') return;
    if (!document.dirty || document.saving) return;
    const grantId = documentGrants.get(document.id) ?? root?.grantId;
    if (!grantId) return;
    // 失焦保存用 FocusOut，扩展可据此区分「用户按了保存」和「切走自动存」。
    await persist(document, { uri: document.uri, grantId, expectedDisk: document.diskStamp }, 3);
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
    documentWatchManager.close(document.id);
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
      documentWatchManager.close(document.id);
      documentGrants.delete(document.id);
      registry.close(document.uri);
    }

    // 会话的「改动后」就是这份真实文档：文档关掉，会话也随之结束，否则会留下孤儿页签。
    if (diffSession && closing.some((document) => document.uri === diffSession.modifiedUri)) {
      diffSessionNonce.current += 1;
      setDiffSession(undefined);
      setDiffWorkspaceStatus('idle');
      setDiffWorkspaceError(undefined);
    }

    const remaining = registry.all();
    setDocuments(remaining);
    if (closing.some((document) => document.uri === activeUri)) {
      setActiveUri(pickNextActiveUri(activeIndex, remaining.map((document) => document.uri)));
    }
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
  // 点页签和关页签都走这一条路径，避免两处各写一份判断而漏掉其中一条。
  const activateUri = (uri: string | undefined): void => {
    setActiveUri(uri);
    setDiffWorkspaceStatus(
      diffSession && (uri === diffSession.originalUri || uri === diffSession.modifiedUri) ? 'ready' : 'idle'
    );
  };

  // 关掉详情页签：它不对应任何文档，所以只收起详情，不走未保存检查。
  // 活动页签按「原位置的下一个」回退，与关文件页签同一套规则（复用 pickNextActiveUri）。
  // 这里现算页签而不用渲染段里的 tabItems：那个 useMemo 在文件末尾，提前引用会撞上 TDZ；
  // 组合规则只有 mainTabs 一份，现算不会把逻辑抄第二遍。
  const closeExtensionTab = (): void => {
    const uri = selectedExtension ? extensionTabUri(selectedExtension.id) : undefined;
    if (uri && uri === activeUri) {
      const items = mainTabs(documents, diffSession, selectedExtension);
      const index = items.findIndex((item) => item.uri === uri);
      const remaining = items.filter((item) => item.uri !== uri).map((item) => item.uri);
      activateUri(pickNextActiveUri(index, remaining));
    }
    setSelectedExtension(undefined);
  };

  const requestCloseTab = (uri: string): void => {
    // 详情页签是虚拟 uri，先分流掉，否则会落进下面的文档查找里被当成「关不掉」。
    if (extensionTabId(uri)) {
      closeExtensionTab();
      return;
    }
    const guarded = sessionTabTarget(uri);
    // 有未保存修改时不能静默丢弃，先让用户确认。
    if (guarded?.dirty) {
      setClosingDirty(guarded.uri);
      return;
    }
    // 快照页签不对应任何文档：关掉它就等于结束整个会话，两个页签一起消失。
    if (diffSession && (uri === diffSession.originalUri || uri === diffSession.modifiedUri)) {
      closeDiffSession();
      return;
    }
    if (!guarded) return;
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

  // 集成终端只接受「用户已授权目录」作为 cwd；Git 面板要执行的 git config --global
  // 与 git init 都在这个目录里跑，所以直接用打开的文件夹，不用仓库根（可能在其上层）。
  const openTerminalAt = (directoryUri: string): void => {
    terminalNonce.current += 1;
    setTerminalRequest({ cwd: directoryUri, nonce: terminalNonce.current });
  };

  // 写操作要单独授权：主进程会弹一次系统对话框，用户同意后才补发 write 授权。
  const ensureGitWriteGrant = async (): Promise<string | undefined> => {
    if (!gitRoot) return undefined;
    if (gitWriteGrantId) return gitWriteGrantId;
    try {
      const result = await editorAPI.gitRequestWriteGrant({ rootUri: gitRoot.uri, grantId: gitRoot.grantId });
      if (!result.grantId) {
        setNotice('已取消：暂存与提交需要写入授权。');
        return undefined;
      }
      setGitWriteGrantId(result.grantId);
      return result.grantId;
    } catch (error) {
      setNotice(errorMessage(error, '申请写入授权失败'));
      return undefined;
    }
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
        setNotice(`「${fileName(document.uri)}」未保存且缺少写入授权，已取消操作。`);
        return false;
      }
      await persist(document, { uri: document.uri, grantId, expectedDisk: document.diskStamp });
      // persist 把失败原因写成提示而不是抛出，这里用 dirty 是否清除来判断是否真的写成功。
      if (document.dirty) return false;
    }
    return true;
  };

  // 所有写操作的唯一入口：串行化 + 一次授权 + 统一报错 + 统一刷新。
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
      const grantId = await ensureGitWriteGrant();
      if (!grantId) return undefined;
      const result = await action({ rootUri: gitRoot.uri, grantId });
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
      await runGitWrite((request) => editorAPI.gitStage({ ...request, paths }), '暂存失败');
    })();
  };

  const unstagePaths = (paths: string[]): void => {
    void runGitWrite(async (root) => {
      await editorAPI.gitUnstage({ ...root, paths });
      // 主动取消暂存 = 要把文件排除在本次提交外，关掉「全部暂存」免得提交时又加回来。
      setStageAllOnCommit(false);
    }, '取消暂存失败');
  };

  // 撤回是破坏性操作：先弹确认框（由下面的 ConfirmDialog 承接），确认后才真正执行。
  // 行级与分组级共用同一条路：分组只是把多个路径一次传进来。
  // 不先保存未保存文档——撤回的语义就是丢弃工作区内容，先保存再丢弃没有意义。
  const discardPaths = (paths: string[]): void => {
    void runGitWrite((request) => editorAPI.gitDiscard({ ...request, paths }), '撤回改动失败');
  };

  const commitChanges = async (message: string): Promise<boolean> => {
    if (!(await saveDirtyDocuments())) return false;
    const result = await runGitWrite(
      (root) => editorAPI.gitCommit({ ...root, message, stageAll: stageAllOnCommit }),
      '提交失败'
    );
    if (!result) return false;
    setNotice(`已提交 ${result.hash.slice(0, 7)}`);
    return true;
  };

  // 点开一个改动文件：左侧「改动前」永远是只读快照；右侧「改动后」在未暂存时
  // 直接打开磁盘上的这份文件，于是继续编辑、保存、外部变更监控全部复用既有链路。
  const loadDiff = async (path: string, staged: boolean): Promise<void> => {
    if (!gitRoot || !root) return;
    const previousSession = diffSession;
    if (previousSession) closeOwnedSessionDocument(previousSession);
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
              document = registry.open(result);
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
      setActiveUri(editable ? fileUri : originalUri);
      if (diff.truncated) setNotice('改动内容过长，已截断显示。');
    } catch (error) {
      if (diffSessionNonce.current !== requestId) return;
      setDiffSession(undefined);
      setDiffWorkspaceStatus('error');
      setDiffWorkspaceError(errorMessage(error, '打开改动失败'));
    }
  };

  // 提交图里点开某个提交的文件：两侧都是历史快照，只读，与工作区差异走同一套双栏。
  const openCommitFileDiff = async (hash: string, path: string): Promise<void> => {
    if (!gitRoot) return;
    const previousSession = diffSession;
    if (previousSession) closeOwnedSessionDocument(previousSession);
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
      setActiveUri(session.originalUri);
      if (diff.truncated) setNotice('改动内容过长，已截断显示。');
    } catch (error) {
      if (diffSessionNonce.current !== requestId) return;
      setDiffSession(undefined);
      setDiffWorkspaceStatus('error');
      setDiffWorkspaceError(errorMessage(error, '打开提交改动失败'));
    }
  };

  // dirty 工作区文档切换/关闭前复用现有确认框；取消确认时旧 pair 不变。
  const openDiff = async (path: string, staged: boolean): Promise<void> => {
    if (!gitRoot || !root) return;
    if (diffSession && isSameDiffTarget(diffSession, path, staged)) {
      setDiffTarget(undefined);
      setDiffWorkspaceStatus('ready');
      setActiveUri(diffSession.editable ? diffSession.modifiedUri : diffSession.originalUri);
      return;
    }
    const rightDocument = diffSession?.editable ? registry.get(diffSession.modifiedUri) : undefined;
    if (diffSession && rightDocument && requiresDirtyDiffSwitchConfirmation(diffSession, rightDocument.dirty, path, staged)) {
      setDiffTarget(undefined);
      setPendingDiffRequest({ path, staged });
      setClosingDirty(rightDocument.uri);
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
      const document = registry.get(session.modifiedUri);
      if (document && session.documentOwnership === 'session' && (allowDirty || !document.dirty)) {
        closeDocuments((candidate) => candidate === document);
      }
    }
    // 活动 URI 是刚消失的虚拟快照时，把焦点挪回剩下的最后一个真实文档。
    const closesActiveSnapshot = session
      ? activeUri === session.originalUri || (activeUri === session.modifiedUri && session.modifiedUri.startsWith('diff://'))
      : activeUri?.startsWith('diff://') ?? false;
    if (closesActiveSnapshot) {
      const remaining = registry.all();
      setActiveUri(remaining.length > 0 ? remaining[remaining.length - 1].uri : undefined);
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
      closeOwnedSessionDocument(session);
      setActiveUri((current) => {
        if (current !== session.originalUri && current !== session.modifiedUri) return current;
        const remaining = registry.all();
        return remaining.length > 0 ? remaining[remaining.length - 1].uri : undefined;
      });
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
    setDiffText('正在读取提交内容…');
    setDiffError(undefined);
    void editorAPI
      .gitShow({ rootUri: gitRoot.uri, grantId: gitRoot.grantId, path: activePath, hash })
      .then((result) => {
        if (nonce !== diffNonce.current) return;
        setDiffText(result.text.length > 0 ? result.text : '（该提交没有改动这份文件）');
      })
      .catch((error: unknown) => {
        if (nonce !== diffNonce.current) return;
        setDiffText('');
        setDiffError(errorMessage(error, '读取提交失败'));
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

  // 市场状态（查询、防抖、安装）由 hook 负责，这里只把「选中详情」接上。
  // 工作区根路径要传给扩展宿主：扩展的 workspaceFolders 就来自它。
  const market = useExtensionMarket(
    sidebarView === 'extensions-market',
    root?.kind === 'directory' ? root.uri : undefined
  );

  // 诊断事件全局只有一条通道：装一次，卸载时退订。
  useEffect(() => installDiagnosticsBridge(), []);
  // 扩展画的装饰（行内 blame、错误高亮）走同一条事件通道。
  useEffect(() => installDecorationsBridge(), []);

  // 打开某语言的文件时：注册 Monaco provider，并激活声明了 onLanguage:<id> 的扩展。
  useEffect(() => {
    if (!active) {
      void editorAPI.setActiveEditor(null).catch(() => undefined);
      return;
    }
    const languageId = languageFor(active.uri);
    ensureLanguageProviders(languageId);
    // 先同步当前编辑器，扩展激活时读 window.activeTextEditor 才有内容。
    void editorAPI
      .setActiveEditor({ uri: active.uri, languageId, text: active.value, selection: { line: 1, column: 1 } })
      .catch(() => undefined);
    void market.activateForLanguage(languageId).catch(() => undefined);
    // 只在切换文档时触发；market 的引用每次渲染都会变，不能进依赖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.uri]);

  // 宿主事件：状态栏项与消息提示。和请求-应答分开，避免把异步事件混进调用栈。
  useEffect(() => editorAPI.onExtensionEvent((event) => {
    if (event.type === 'statusBar') {
      setExtensionItems((current) => [
        ...current.filter((item) => item.extensionId !== event.extensionId),
        ...event.items
      ]);
      return;
    }
    if (event.type === 'request') {
      // 编辑请求不需要界面：直接落到模型，把新全文回传给宿主。
      if (event.payload.kind === 'applyEdit') {
        const text = applyExtensionEdits(event.payload.uri, event.payload.edits);
        void editorAPI.respondExtensionRequest(event.requestId, text ?? 0).catch(() => undefined);
        return;
      }
      setExtensionRequest({ requestId: event.requestId, payload: event.payload });
      return;
    }
    if (event.type === 'webview') {
      if (event.action === 'create') setWebview({ panelId: event.panelId, title: event.title, html: '' });
      else if (event.action === 'html') {
        setWebview((current) => (current && current.panelId === event.panelId ? { ...current, html: event.html } : current));
      } else if (event.action === 'dispose') {
        setWebview((current) => (current?.panelId === event.panelId ? undefined : current));
      }
      return;
    }
    if (event.type === 'theme') {
      // 动态主题：扩展改写了主题文件，用最新配色重绘编辑器。
      refreshThemes(event.themes);
      return;
    }
    // 树刷新由对应视图自己订阅处理，诊断/装饰由各自的桥处理；这里只关心需要全局呈现的消息。
    if (event.type === 'treeChanged' || event.type === 'diagnostics' || event.type === 'decorations') return;
    showToast(event.text);
  }), []);
  // 详情是一个页签：打开即切过去；单文件 diff 浮层与页签抢同一块渲染区，顺手收起。
  const openExtension = (extension: ExtensionSummary): void => {
    setSelectedExtension(extension);
    setActiveUri(extensionTabUri(extension.id));
    setDiffTarget(undefined);
  };

  // 安装/取消安装都落到主进程的扩展仓库；失败要如实提示，不静默。
  const installExtension = (extension: ExtensionSummary): void => {
    openExtension(extension);
    void market
      .install(extension)
      .then(() => explainExtension(extension))
      .catch((error: unknown) => {
        setNotice(errorMessage(error, '扩展安装失败'));
      });
  };

  // 安装后按扩展的实际类型分流：纯声明式直接生效；带 main 的要先经用户确认再执行代码。
  const explainExtension = async (extension: ExtensionSummary): Promise<void> => {
    const bundle = (await editorAPI.listExtensionBundles()).find((item) => item.id === extension.id);
    if (!bundle) return;
    if (bundle.mainEntry) {
      setTrustingExtension(extension);
      return;
    }
    const declarative = bundle.themes.length + bundle.snippets.length + bundle.languages.length;
    if (declarative > 0) {
      setNotice(`「${extension.displayName}」已安装并生效，重启后依然可用。`);
    }
  };

  // 执行扩展代码是不可逆的信任决定：先说明它会以当前用户权限运行，再由用户确认。
  const confirmActivate = (extension: ExtensionSummary): void => {
    setTrustingExtension(undefined);
    void market
      .activate(extension.id)
      .then((state) => {
        if (state.status === 'active') {
          setNotice(`「${extension.displayName}」已激活${state.commands.length > 0 ? `，注册了 ${state.commands.length} 个命令` : ''}。`);
        } else {
          setNotice(`「${extension.displayName}」激活失败：${state.error ?? '未知错误'}`);
        }
      })
      .catch((error: unknown) => setNotice(errorMessage(error, '扩展激活失败')));
  };

  // 侧栏抽屉里的激活入口：结果用提示条反馈，抽屉里的运行态会随 market.runtime 自动刷新。
  const activateExtensionFromDrawer = (id: string): void => {
    void market
      .activate(id)
      .then((state) => {
        showToast(state.status === 'active'
          ? `已激活${state.commands.length > 0 ? `，注册了 ${state.commands.length} 个命令（命令面板可运行）` : ''}。`
          : `激活失败：${state.error ?? '未知错误'}`);
      })
      .catch((error: unknown) => setNotice(errorMessage(error, '扩展激活失败')));
  };

  const isMac = useMemo(() => navigator.userAgent.includes('Mac'), []);
  // 面板里的条目由「已装清单 + 运行态」推导：扩展激活后同一条命令会自动变成可执行。
  // 内置命令和扩展命令共用同一个面板：多一条就多一个发现入口，不另造命令列表。
  const commands = useMemo(
    () => [
      ...BUILTIN_COMMANDS,
      ...commandEntries(market.bundles, market.runtime, isMac ? 'mac' : 'other', {
        // 命令面板的 when 常见写法是 editorLangId == xxx。
        editorLangId: active ? languageFor(active.uri) : ''
      })
    ],
    [market.bundles, market.runtime, isMac, active?.uri]
  );

  // 运行扩展命令的唯一入口：成功给提示条反馈，失败弹「编辑器提示」。
  // 有些命令（如 One Dark Pro 的 vivid/italic）只改扩展内部状态，
  // 没有反馈时用户会以为点击无效。
  const runExtensionCommand = (command: string): void => {
    void market
      .runCommand(command)
      .then(({ messages }) => {
        showToast(messages.length > 0 ? messages.join('；') : `已运行命令：${command}`);
      })
      .catch((error: unknown) => setNotice(errorMessage(error, '扩展命令执行失败')));
  };

  const runContributedCommand = (command: string): void => {
    setPaletteOpen(false);
    // 内置命令没有归属扩展，直接在渲染层派发。
    if (BUILTIN_COMMANDS.some((item) => item.command === command)) {
      window.dispatchEvent(new Event('editor.format'));
      return;
    }
    const entry = commands.find((item) => item.command === command);
    void (async () => {
      // 命令可能属于还没激活的扩展：先按 onCommand 语义激活，再执行。
      if (entry && !entry.active) {
        const state = await market.activate(entry.extensionId);
        if (state.status !== 'active') throw new Error(state.error ?? '扩展未激活');
      }
      runExtensionCommand(command);
    })().catch((error: unknown) => setNotice(errorMessage(error, '命令执行失败')));
  };

  // 编辑器右键菜单里的扩展动作：按当前文件语言过滤 when。
  const editorContextActions = useMemo<ContextMenuItem[]>(() => {
    if (!active) return [];
    const languageId = languageFor(active.uri);
    return menuActions(market.bundles, 'editor/context', {
      editorLangId: languageId,
      resourceLangId: languageId,
      resourceExtname: extnameOf(active.uri)
    }).map((action) => ({
      id: `extension:${action.command}`,
      label: action.title,
      onSelect: () => runContributedCommand(action.command)
    }));
    // runContributedCommand 每次渲染都是新函数，依赖用 commands 等价替代。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [market.bundles, active?.uri, commands]);

  // 扩展建终端 / 切终端：面板自己按 id 登记，这里只负责把事件转成一次性的 adopt。
  useEffect(() => editorAPI.onExtensionTerminal((event) => {
    terminalNonce.current += 1;
    setExtensionTerminal({ ...event, nonce: terminalNonce.current });
  }), []);

  // 用户输入：累积增量后去抖上报，宿主据此触发 onDidChangeTextDocument。
  // 每个文档一个控制器实例，闭包里抓住它就能保证「切换文档后不会串正文」。
  const contentTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pendingChanges = useRef<ExtensionTextEdit[]>([]);
  const handleContentChange = (changes: ExtensionTextEdit[]): void => {
    const document = active;
    if (!document) return;
    // 连续输入只保留最近一批，避免长时间打字把数组撑大。
    pendingChanges.current = [...pendingChanges.current, ...changes].slice(-200);
    if (contentTimer.current) clearTimeout(contentTimer.current);
    contentTimer.current = setTimeout(() => {
      const batch = pendingChanges.current;
      pendingChanges.current = [];
      if (batch.length === 0) return;
      void editorAPI
        .notifyDocumentChanged({ uri: document.uri, text: document.value, changes: batch })
        .catch(() => undefined);
    }, 250);
  };

  // 光标移动：去抖后只把位置发给宿主，避免每次移动都传整篇文本。
  const selectionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handleSelectionChange = (line: number, column: number): void => {
    if (!active) return;
    const uri = active.uri;
    if (selectionTimer.current) clearTimeout(selectionTimer.current);
    selectionTimer.current = setTimeout(() => {
      void editorAPI.updateEditorSelection(uri, line, column).catch(() => undefined);
    }, 120);
  };

  // 资源管理器右键里的扩展动作：when 可用 explorerResourceIsFolder / resourceExtname。
  const explorerExtensionActions = (entry: DirectoryEntry): ContextMenuItem[] => {
    return menuActions(market.bundles, 'explorer/context', {
      explorerResourceIsFolder: entry.type === 'directory',
      resourceExtname: entry.type === 'file' ? extnameOf(entry.uri) : '',
      resourceLangId: entry.type === 'file' ? languageFor(entry.uri) : ''
    }).map((action) => ({
      id: `extension:${action.command}`,
      label: action.title,
      onSelect: () => runContributedCommand(action.command)
    }));
  };

  // 快捷键订阅只建一次，处理函数通过 ref 拿最新闭包，避免每次渲染重挂监听。
  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keyHandlerRef.current = (event: KeyboardEvent): void => {
    const combo = comboOf(event);
    if (combo === 'meta+shift+p' || combo === 'ctrl+shift+p') {
      event.preventDefault();
      setPaletteOpen((open) => !open);
      return;
    }
    if (combo === 'shift+alt+f') {
      event.preventDefault();
      window.dispatchEvent(new Event('editor.format'));
      return;
    }
    // 正在输入时只响应带修饰键的组合，避免打断正常打字。
    const target = event.target as HTMLElement | null;
    const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable === true;
    if (typing && !event.metaKey && !event.ctrlKey && !event.altKey) return;
    const command = commandForCombo(market.bundles, combo, isMac ? 'mac' : 'other');
    if (!command) return;
    event.preventDefault();
    runContributedCommand(command);
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent): void => keyHandlerRef.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
  const uninstallExtension = (id: string): void => {
    setSidebarView('extensions-market');
    void market.uninstall(id).catch((error: unknown) => {
      setNotice(errorMessage(error, '取消安装失败'));
    });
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
      id: 'search',      label: '搜索',
      icon: <IconSearch />,
      active: sidebarView === 'search' && !sidebarCollapsed,
      onSelect: () => showSidebarView('search')
    },
    {
      id: 'git',
      label: '源代码管理',
      icon: <IconSourceControl />,
      active: sidebarView === 'git' && !sidebarCollapsed,
      // 徽标是未提交文件数：有改动时才出现，避免常驻噪音。
      badge: changeCount(git.status),
      onSelect: () => showSidebarView('git')
    },
    {
      id: 'files',
      label: '资源管理器',
      icon: <IconFiles />,
      active: sidebarView === 'files' && !sidebarCollapsed,
      onSelect: () => showSidebarView('files')
    },
    // 扩展声明的活动栏容器：图标沿用插件图标，避免为每个容器造一套图标资源。
    ...extensionContainers(market.bundles).map(({ container }) => ({
      id: `extension:${container.id}`,
      label: container.title,
      icon: <IconExtensions />,
      active: sidebarView === `extension:${container.id}` && !sidebarCollapsed,
      onSelect: () => showSidebarView(`extension:${container.id}`)
    })),
    // 已安装插件：每个插件一个入口，点击在侧栏抽屉里展示它的配置。
    ...market.installed.map((item) => ({
      id: `extension-config:${item.id}`,
      label: item.displayName,
      icon: <ExtensionMonogram name={item.displayName} tone={monogramTone(item.id)} />,
      active: sidebarView === `extension-config:${item.id}` && !sidebarCollapsed,
      onSelect: () => showSidebarView(`extension-config:${item.id}`)
    }))
  ];

  // 设置入口固定在活动栏左下角；菜单锚在这个按钮的位置上。
  // 活动栏只保留「插件市场」一个入口：已安装插件没有独立功能面板，
  // 再挂一个同款图标既重复又没有额外功能。
  const footerItems: ActivityItem[] = [
    {
      id: 'extensions-market',
      label: '插件市场',
      icon: <IconExtensions />,
      active: sidebarView === 'extensions-market' && !sidebarCollapsed,
      onSelect: () => showSidebarView('extensions-market')
    },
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

  const tabItems = useMemo(
    () => mainTabs(documents, diffSession, selectedExtension),
    [documents, diffSession, selectedExtension]
  );
  const extensionTab = selectedExtension ? extensionTabUri(selectedExtension.id) : undefined;
  // 活动页签是扩展详情时才算「详情打开」：点回文件页签，详情就只是留在标签栏里。
  const activeExtension = extensionTab && activeUri === extensionTab ? selectedExtension : undefined;
  // 双栏工作区只在没有单文件浮层、也没在看详情时占据主区，三者共用一块渲染区。
  const diffWorkspaceVisible = diffWorkspaceStatus !== 'idle' && !diffTarget && !activeExtension;
  const mainMode = mainLayoutMode(diffWorkspaceVisible);
  // 调试工具栏只在编辑器页签区出现：它多占一条轨道，其它模式（详情/双栏）不加这一轨。
  const showDebugToolbar = Boolean(debug.state.session) && !webview;
  // Webview 独占主区（没有 Tabs 行），优先级高于 diff-workspace 与调试工具栏分支。
  const mainLayoutStyle = webview
    ? styles.mainWebview
    : mainMode === 'diff-workspace'
      ? styles.mainDiffWorkspace
      : showDebugToolbar ? styles.mainDebug : undefined;
  const closesReusedDiffDocument = Boolean(
    closingDirty && diffSession?.modifiedUri === closingDirty && diffSession.documentOwnership !== 'session'
  );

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
              {sidebarView.startsWith('extension-config:') ? (
                <ExtensionConfigPanel
                  extension={market.installed.find((item) => item.id === configExtensionId)}
                  section={extensionSettings.sections.find((item) => item.id === configExtensionId)}
                  bundle={configExtensionId ? market.bundles[configExtensionId] : undefined}
                  runtime={configExtensionId ? market.runtime[configExtensionId] : undefined}
                  loading={extensionSettings.loading}
                  error={extensionSettings.error}
                  onActivate={configExtensionId
                    ? () => activateExtensionFromDrawer(configExtensionId)
                    : undefined}
                  onUpdate={updateExtensionSetting}
                />
              ) : sidebarView === 'extensions-market' ? (
                <ExtensionsPanel
                  extensions={market.results}
                  installed={market.installed}
                  query={market.query}
                  status={market.status}
                  pendingId={market.pendingId}
                  statusById={market.statusById}
                  errorMessage={market.error}
                  selectedId={selectedExtension?.id}
                  onQueryChange={market.setQuery}
                  onInstall={installExtension}
                  onSelect={openExtension}
                />
              ) : sidebarView === 'search' ? (
                root?.kind === 'directory' ? (
                  <SearchPanel
                    rootUri={root.uri}
                    grantId={root.grantId}
                    onOpen={(uri, line, column) => void openSearchResult(uri, line, column)}
                  />
                ) : (
                  <p {...stylex.props(styles.sidebarHint)}>请先打开一个文件夹</p>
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
                      .catch((error: unknown) => setNotice(errorMessage(error, '无法在 Finder 中显示')));
                  }}
                />
              ) : sidebarView.startsWith('extension:') ? (
                <ExtensionViewsPanel
                  containerId={sidebarView.slice('extension:'.length)}
                  bundles={market.bundles}
                  onRunCommand={runContributedCommand}
                />
              ) : (
                <ExplorerPane
                  root={root?.kind === 'directory' ? { uri: root.uri, grantId: root.grantId } : undefined}
                  onOpenFile={(entry) => void handleOpenFile(entry)}
                  onOpenTerminal={openTerminalAt}
                  onEntryMoved={(from, to) => void handleEntryMoved(from, to)}
                  onEntryRemoved={handleEntryRemoved}
                  canRemoveEntry={canRemoveEntry}
                  onNotice={setNotice}
                  extensionActions={explorerExtensionActions}
                />
              )}
            </aside>
          )}
          right={(
            <main {...stylex.props(styles.main, mainLayoutStyle)}>
              {webview ? (
                <WebviewPanel
                  panel={webview}
                  onClose={() => {
                    const panelId = webview.panelId;
                    setWebview(undefined);
                    void editorAPI.disposeWebview(panelId).catch(() => undefined);
                  }}
                />
              ) : diffWorkspaceVisible ? (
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
                    if (diffSession) requestCloseTab(diffSession.originalUri);
                    else closeDiffSession();
                  }}
                />
              ) : (
                <>
                  <Tabs
                    items={tabItems}
                    activeUri={activeUri}
                    onSelect={(uri) => {
                      setDiffTarget(undefined);
                      activateUri(uri);
                    }}
                    onClose={requestCloseTab}
                  />
                  <DebugToolbar
                    state={debug.state}
                    onResume={debug.resume}
                    onStepOver={debug.stepOver}
                    onStepIn={debug.stepIn}
                    onStepOut={debug.stepOut}
                    onPause={debug.pause}
                    onStop={debug.stop}
                  />
                  {/* 详情是页签内容，和文件、单文件 diff 争同一行：谁被选中谁占用这一行。 */}
                  {activeExtension ? (
                    <ExtensionDetails
                      extension={activeExtension}
                      installed={market.installed.some((item) => item.id === activeExtension.id)}
                      pending={market.pendingId === activeExtension.id}
                      status={market.statusById[activeExtension.id]}
                      bundle={market.bundles[activeExtension.id]}
                      runtime={market.runtime[activeExtension.id]}
                      onInstall={() => installExtension(activeExtension)}
                      onUninstall={() => uninstallExtension(activeExtension.id)}
                      onRunCommand={runExtensionCommand}
                    />
                  ) : diffTarget ? (
                    <DiffPane
                      title={diffTarget.title}
                      subtitle={diffTarget.subtitle}
                      text={diffError ? `读取失败：${diffError}` : diffText}
                      fontSize={preferences.fontSize}
                      revealFirstHunk={diffTarget.reveal}
                      onClose={() => { setDiffTarget(undefined); setDiffError(undefined); }}
                    />
                  ) : (
                    <EditorPane
                      document={active}
                      reveal={reveal}
                      preferences={preferences}
                      blame={blameProvider}
                      breakpoints={activeBreakpoints}
                      executionLine={executionLine}
                      onToggleBreakpoint={toggleBreakpoint}
                      onBlur={(document) => void autoSaveOnBlur(document)}
                      onSelectionChange={handleSelectionChange}
                      onContentChange={handleContentChange}
                      extensionActions={editorContextActions}
                    />
                  )}
                </>
              )}
              {/* 底部面板在每一块渲染区之外：看详情页签时终端照旧可用，与文件页签一致。 */}
              <TerminalPanel
                root={root?.kind === 'directory' ? { uri: root.uri, grantId: root.grantId } : undefined}
                request={terminalRequest}
                adopt={extensionTerminal}
                debugLines={debug.lines}
                debug={debug.state}
                fontSize={preferences.fontSize}
                onDebugFrame={debug.selectFrame}
                onClose={() => {
                  setTerminalRequest(undefined);
                  // 调试输出没有独立的「已读」状态：关面板即视为清空，否则面板关不掉。
                  debug.clearLines();
                }}
                onNotice={setNotice}
              />
            </main>
          )}
        />
      </div>
      <StatusBar
        document={active}
        git={git.status}
        onOpenGit={() => showSidebarView('git')}
        extensionItems={extensionItems}
        onRunExtensionCommand={runExtensionCommand}
        onOpenCommands={() => setPaletteOpen(true)}
      />
      <CommandPalette
        open={paletteOpen}
        commands={commands}
        onRun={runContributedCommand}
        onClose={() => setPaletteOpen(false)}
      />
      {extensionRequest && (
        <ExtensionRequestDialog
          request={extensionRequest}
          onRespond={(result) => {
            const requestId = extensionRequest.requestId;
            setExtensionRequest(undefined);
            void editorAPI.respondExtensionRequest(requestId, result).catch(() => undefined);
          }}
        />
      )}
      <StatusToast toast={toast} onDismiss={() => setToast(undefined)} />
      <ConfirmDialog
        open={trustingExtension !== undefined}
        title="运行扩展代码"
        message={`「${trustingExtension?.displayName ?? ''}」包含可执行代码，激活后会以你的用户权限读写文件、运行命令并访问网络，编辑器不会对它做权限隔离。只在你信任发布者时继续。`}
        confirmLabel="信任并激活"
        onConfirm={() => {
          const extension = trustingExtension;
          setTrustingExtension(undefined);
          if (extension) confirmActivate(extension);
        }}
        onCancel={() => setTrustingExtension(undefined)}
      />
      <ConfirmDialog
        open={discardingPaths !== undefined}
        title="撤回改动"
        message={discardingPaths && discardingPaths.length > 1
          ? `这 ${discardingPaths.length} 个文件的改动会被丢弃，回到上一次提交的内容。此操作不可撤销。`
          : `「${fileName(discardingPaths?.[0] ?? '')}」的改动会被丢弃，回到上一次提交的内容。此操作不可撤销。`}
        confirmLabel="撤回改动"
        onConfirm={() => {
          const paths = discardingPaths;
          setDiscardingPaths(undefined);
          if (paths && paths.length > 0) discardPaths(paths);
        }}
        onCancel={() => setDiscardingPaths(undefined)}
      />
      <ConfirmDialog
        open={closingDirty !== undefined}
        title="关闭文件"
        message={closesReusedDiffDocument
          ? `「${closingDirty?.split(/[\\/]/).pop() ?? ''}」有未保存修改。关闭差异工作区后，该文档会保留在普通标签中。`
          : `「${closingDirty?.split(/[\\/]/).pop() ?? ''}」有未保存修改，关闭后将丢失。确定关闭吗？`}
        confirmLabel="关闭"
        onConfirm={() => {
          const uri = closingDirty;
          const queuedDiff = pendingDiffRequest;
          setClosingDirty(undefined);
          setPendingDiffRequest(undefined);
          if (!uri) return;
          // 会话里的文件关掉即结束整个 pair；明确确认后允许关闭会话新开的 dirty 文档。
          if (diffSession && (uri === diffSession.originalUri || uri === diffSession.modifiedUri)) {
            closeDiffSession(true);
          } else {
            closeDocuments((document) => document.uri === uri);
          }
          if (queuedDiff) void loadDiff(queuedDiff.path, queuedDiff.staged);
        }}
        onCancel={() => {
          setClosingDirty(undefined);
          setPendingDiffRequest(undefined);
        }}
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
        extensionSections={extensionSettings.sections}
        extensionSettingsLoading={extensionSettings.loading}
        extensionSettingsError={extensionSettings.error}
        onUpdateExtensionSetting={updateExtensionSetting}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
