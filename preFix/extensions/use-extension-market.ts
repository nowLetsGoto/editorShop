import { useEffect, useRef, useState } from 'react';
import type { DeclarativeBundle, ExtensionRuntimeState, InstalledExtensionDto } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { applyBundles } from './declarative-host';
import { extensionStatus, startupExtensions, type ExtensionStatus } from './extension-policy';
import {
  demoExtensionCatalog,
  filterByName,
  fromSearchDto,
  type ExtensionSummary,
  type MarketStatus
} from './market-catalog';

const SEARCH_DEBOUNCE_MS = 350;
const SEARCH_PAGE_SIZE = 50;

export type { ExtensionStatus };

export interface ExtensionMarket {
  query: string;
  results: ExtensionSummary[];
  status: MarketStatus;
  error?: string;
  installed: InstalledExtensionDto[];
  /** 运行态：装上了不等于跑起来了，两者分开显示。 */
  runtime: Record<string, ExtensionRuntimeState>;
  /** 已安装扩展的清单摘要：命令列表与激活事件都来自这里。 */
  bundles: Record<string, DeclarativeBundle>;
  statusById: Record<string, ExtensionStatus>;
  /** 正在安装/卸载的扩展 id，用于禁用按钮并显示进行中。 */
  pendingId?: string;
  setQuery: (query: string) => void;
  install: (extension: ExtensionSummary) => Promise<void>;
  uninstall: (id: string) => Promise<void>;
  activate: (id: string) => Promise<ExtensionRuntimeState>;
  /** 打开某种语言的文件时，激活声明了 onLanguage:<id> 的扩展。 */
  activateForLanguage: (languageId: string) => Promise<void>;
  /** 执行扩展命令，返回宿主上报的消息（供调用方给用户可见反馈）。 */
  runCommand: (command: string) => Promise<{ messages: string[] }>;
}

// 市场数据与已安装列表集中在这里：
// 搜索走主进程的 Open VSX 查询，安装/卸载走主进程的扩展仓库，
// 激活/命令走扩展宿主；组件只关心「当前关键词、结果、状态、哪个在忙」。
export function useExtensionMarket(active: boolean, workspaceRoot?: string): ExtensionMarket {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ExtensionSummary[]>(() => demoExtensionCatalog.search(''));
  const [status, setStatus] = useState<MarketStatus>('ready');
  const [error, setError] = useState<string>();
  const [installed, setInstalled] = useState<InstalledExtensionDto[]>([]);
  const [pendingId, setPendingId] = useState<string>();
  const [runtime, setRuntime] = useState<Record<string, ExtensionRuntimeState>>({});
  const [bundles, setBundles] = useState<Record<string, DeclarativeBundle>>({});
  const [statusById, setStatusById] = useState<Record<string, ExtensionStatus>>({});
  const rootRef = useRef(workspaceRoot);
  rootRef.current = workspaceRoot;

  const activate = async (id: string): Promise<ExtensionRuntimeState> => {
    const state = await editorAPI.activateExtension({ id, workspaceRoot: rootRef.current });
    setRuntime((current) => ({ ...current, [id]: state }));
    return state;
  };

  const refreshAll = async (): Promise<void> => {
    const [records, installedBundles, states] = await Promise.all([
      editorAPI.listInstalledExtensions(),
      editorAPI.listExtensionBundles(),
      editorAPI.listExtensionRuntime()
    ]);
    setInstalled(records);
    applyBundles(installedBundles);

    const bundleById: Record<string, DeclarativeBundle> = {};
    for (const bundle of installedBundles) bundleById[bundle.id] = bundle;
    setBundles(bundleById);

    const runtimeById: Record<string, ExtensionRuntimeState> = {};
    for (const state of states) runtimeById[state.id] = state;
    setRuntime(runtimeById);

    const next: Record<string, ExtensionStatus> = {};
    for (const bundle of installedBundles) {
      next[bundle.id] = extensionStatus(bundle, runtimeById[bundle.id]);
    }
    setStatusById(next);
  };

  // 启动时恢复：先迁移旧格式安装（旧版编辑器装的包没有源码目录），再刷新列表；
  // 只自动激活「声明了开机激活」的扩展，其余等用户触发。
  const restore = async (): Promise<void> => {
    await editorAPI.repairExtensions().catch(() => [] as string[]);
    await refreshAll();
    const installedBundles = await editorAPI.listExtensionBundles();
    for (const bundle of startupExtensions(installedBundles)) {
      const state = await activate(bundle.id);
      setStatusById((current) => ({ ...current, [bundle.id]: extensionStatus(bundle, state) }));
    }
  };

  useEffect(() => {
    void restore();
    // 只在挂载时恢复一次：工作区切换不应重跑一遍扩展激活。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!active) return undefined;

    let cancelled = false;
    setStatus('loading');
    const timer = setTimeout(() => {
      void editorAPI
        .searchExtensions({ query: query.trim(), size: SEARCH_PAGE_SIZE, offset: 0 })
        .then((result) => {
          if (cancelled) return;
          setResults(filterByName(result.items.map(fromSearchDto), query));
          setError(undefined);
          setStatus('ready');
        })
        .catch((reason: unknown) => {
          if (cancelled) return;
          setResults(filterByName(demoExtensionCatalog.search(query), query));
          setError(reason instanceof Error ? reason.message : '扩展市场请求失败');
          setStatus('error');
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, active]);

  const install = async (extension: ExtensionSummary): Promise<void> => {
    if (!extension.downloadUrl) throw new Error('该扩展没有可用的下载地址');
    setPendingId(extension.id);
    try {
      await editorAPI.installExtension({
        id: extension.id,
        displayName: extension.displayName,
        publisher: extension.publisher,
        version: extension.version,
        description: extension.description,
        downloadUrl: extension.downloadUrl
      });
      await refreshAll();
    } finally {
      setPendingId(undefined);
    }
  };

  const uninstall = async (id: string): Promise<void> => {
    setPendingId(id);
    try {
      await editorAPI.uninstallExtension(id);
      await refreshAll();
    } finally {
      setPendingId(undefined);
    }
  };

  const runCommand = async (command: string): Promise<{ messages: string[] }> => {
    return await editorAPI.runExtensionCommand(command);
  };

  // 语言激活只认清单里的 onLanguage:<id>；已经激活的扩展由主进程直接返回现有状态。
  const activateForLanguage = async (languageId: string): Promise<void> => {
    const targets = Object.values(bundles).filter((bundle) => bundle.mainEntry
      && bundle.activationEvents.includes(`onLanguage:${languageId}`));
    for (const bundle of targets) await activate(bundle.id);
  };

  return {
    query,
    results,
    status,
    error,
    installed,
    runtime,
    bundles,
    statusById,
    pendingId,
    setQuery,
    install,
    uninstall,
    activate,
    activateForLanguage,
    runCommand
  };
}
