import { useEffect, useState } from 'react';
import type { InstalledExtensionDto } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { applyBundles } from './declarative-host';
import {
  demoExtensionCatalog,
  filterByName,
  fromSearchDto,
  type ExtensionSummary,
  type MarketStatus
} from './market-catalog';

const SEARCH_DEBOUNCE_MS = 350;
const SEARCH_PAGE_SIZE = 50;

export interface ExtensionMarket {
  query: string;
  results: ExtensionSummary[];
  status: MarketStatus;
  error?: string;
  installed: InstalledExtensionDto[];
  /** 已安装扩展的生效状态：active=声明式资源已生效，host-required=需要扩展宿主。 */
  statusById: Record<string, 'active' | 'host-required' | 'installed'>;
  /** 正在安装/卸载的扩展 id，用于禁用按钮并显示进行中。 */
  pendingId?: string;
  setQuery: (query: string) => void;
  install: (extension: ExtensionSummary) => Promise<void>;
  uninstall: (id: string) => Promise<void>;
}

// 市场数据与已安装列表集中在这里：
// 搜索走主进程的 Open VSX 查询，安装/卸载走主进程的扩展仓库；
// 组件只关心「当前关键词、结果、已装列表、哪个在忙」。
export function useExtensionMarket(active: boolean): ExtensionMarket {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ExtensionSummary[]>(() => demoExtensionCatalog.search(''));
  const [status, setStatus] = useState<MarketStatus>('ready');
  const [error, setError] = useState<string>();
  const [installed, setInstalled] = useState<InstalledExtensionDto[]>([]);
  const [pendingId, setPendingId] = useState<string>();
  const [statusById, setStatusById] = useState<Record<string, 'active' | 'host-required' | 'installed'>>({});

  // 已安装列表来自磁盘索引；启动即恢复并重新应用声明式贡献，
  // 这样重启后主题/片段/语言依然生效，不需要用户再点一次。
  useEffect(() => {
    void refreshAll();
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

  const refreshAll = async (): Promise<void> => {
    const [records, bundles] = await Promise.all([
      editorAPI.listInstalledExtensions(),
      editorAPI.listExtensionBundles()
    ]);
    setInstalled(records);
    applyBundles(bundles);

    const next: Record<string, 'active' | 'host-required' | 'installed'> = {};
    for (const bundle of bundles) {
      const declarative = bundle.themes.length + bundle.snippets.length + bundle.languages.length;
      next[bundle.id] = declarative > 0 ? 'active' : bundle.executable ? 'host-required' : 'installed';
    }
    setStatusById(next);
  };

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

  return { query, results, status, error, installed, pendingId, statusById, setQuery, install, uninstall };
}
