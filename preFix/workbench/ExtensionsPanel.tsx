import type { InstalledExtensionDto } from '../../shared/protocol';
import type { ExtensionSummary, MarketStatus } from '../extensions/market-catalog';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { ExtensionIcon } from './ExtensionIcon';
import { IconSettings } from './icons';

interface ExtensionsPanelProps {
  extensions: ExtensionSummary[];
  installed: InstalledExtensionDto[];
  pendingId?: string;
  statusById?: Record<string, 'active' | 'failed' | 'host-required' | 'installed'>;
  query: string;
  status: MarketStatus;
  errorMessage?: string;
  selectedId?: string;
  onQueryChange: (query: string) => void;
  onInstall: (extension: ExtensionSummary) => void;
  onSelect: (extension: ExtensionSummary) => void;
}

// 只负责左侧「市场列表」：搜索、状态、安装/卸载、选中。
// 详情在右侧标签栏里作为页签打开，这里不再嵌套第二套详情页。
export function ExtensionsPanel({
  extensions, installed, query, status, errorMessage, selectedId, pendingId, statusById = {}, onQueryChange, onInstall, onSelect
}: ExtensionsPanelProps): JSX.Element {
  const installedIds = new Set(installed.map((item) => item.id));

  return (
    <section {...stylex.props(styles.extensionsPanel)} aria-label="扩展市场">
      <header {...stylex.props(styles.extensionsHeader)}>
        <strong>扩展: 商店</strong>
        <span {...stylex.props(styles.extensionsCount)}>
          {status === 'loading' ? '搜索中…' : `${extensions.length} 个结果`}
        </span>
      </header>
      <div {...stylex.props(styles.extensionsSearchRow)}>
        <input
          type="text"
          value={query}
          placeholder="搜索扩展（Open VSX）"
          aria-label="搜索扩展"
          {...stylex.props(styles.extensionsSearch)}
          onChange={(event) => onQueryChange(event.currentTarget.value)}
        />
        <button type="button" title="筛选" {...stylex.props(styles.extensionsFilter)}>筛选</button>
      </div>

      {status === 'error' && (
        <p {...stylex.props(styles.sidebarHint)}>
          {errorMessage ?? '扩展市场暂时不可用'}；下面是内置示例条目。
        </p>
      )}
      {status === 'ready' && extensions.length === 0 && (
        <p {...stylex.props(styles.sidebarHint)}>没有匹配的扩展。</p>
      )}

      <div {...stylex.props(styles.extensionsList)}>
        {extensions.map((extension) => {
          const isInstalled = installedIds.has(extension.id);
          const isSelected = extension.id === selectedId;
          return (
            <article
              key={extension.id}
              {...stylex.props(styles.extensionCard, isSelected && styles.extensionCardSelected)}
              onClick={() => onSelect(extension)}
            >
              <ExtensionIcon extension={extension} />
              <div {...stylex.props(styles.extensionCardBody)}>
                <div {...stylex.props(styles.extensionTitleRow)}>
                  <strong {...stylex.props(styles.extensionTitle)}>{extension.displayName}</strong>
                  {statusById[extension.id] === 'host-required' && (
                    <span {...stylex.props(styles.extensionBadge)}>需宿主</span>
                  )}
                  {isInstalled ? (
                    // 列表里已安装只给「管理」入口；取消安装放在详情页，避免误删。
                    <button
                      type="button"
                      aria-label={`管理 ${extension.displayName}`}
                      title="查看详情"
                      {...stylex.props(styles.extensionManage)}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelect(extension);
                      }}
                    >
                      <IconSettings size={14} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      {...stylex.props(styles.extensionAction)}
                      disabled={pendingId === extension.id}
                      onClick={(event) => {
                        // 安装是独立动作，不能顺带把详情也切走。
                        event.stopPropagation();
                        onInstall(extension);
                      }}
                    >
                      {pendingId === extension.id ? '处理中…' : '安装'}
                    </button>
                  )}
                </div>
                <p {...stylex.props(styles.extensionCardBodyP)}>{extension.description || '暂无描述'}</p>
                <small {...stylex.props(styles.extensionCardBodySmall)}>
                  {extension.publisher} · v{extension.version} · {formatCount(extension.downloads)} 次下载
                </small>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function formatCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  return `${Math.round(value / 1_000)}K`;
}
