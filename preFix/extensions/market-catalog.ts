import type { ExtensionSummaryDto } from '../../shared/protocol';

// 市场列表的加载状态：由 hook 维护、面板只负责渲染。
export type MarketStatus = 'loading' | 'ready' | 'error';

export interface ExtensionCapability {
  id: string;
  label: string;
  description: string;
}

export interface ExtensionSummary {
  id: string;
  displayName: string;
  publisher: string;
  version: string;
  description: string;
  downloads: number;
  rating: number;
  iconTone: 'blue' | 'orange' | 'purple';
  capabilities: ExtensionCapability[];
  /** 远端图标；缺省时列表用首字母占位。 */
  iconUrl?: string;
  /** 当前只用于展示「可下载」，真正的安装事务尚未实现。 */
  downloadUrl?: string;
}

export interface ExtensionCatalog {
  search(query: string): ExtensionSummary[];
  get(id: string): ExtensionSummary | undefined;
}

// 远端条目没有本地能力描述，能力列表留空，避免把「市场存在」误显示成「已支持」。
export function fromSearchDto(dto: ExtensionSummaryDto, index: number): ExtensionSummary {
  return {
    id: dto.id,
    displayName: dto.displayName,
    publisher: dto.publisher,
    version: dto.version,
    description: dto.description,
    downloads: dto.downloads,
    rating: dto.rating,
    iconTone: (['blue', 'orange', 'purple'] as const)[index % 3],
    capabilities: [],
    iconUrl: dto.iconUrl,
    downloadUrl: dto.downloadUrl
  };
}

const demoExtensions: ExtensionSummary[] = [
  {
    id: 'eamodio.gitlens', displayName: 'GitLens', publisher: 'GitKraken', version: '15.0.0',
    description: '代码作者、提交历史与 blame 辅助功能。', downloads: 18_000_000, rating: 4.8, iconTone: 'blue',
    capabilities: [
      { id: 'git-blame', label: 'Git blame', description: '在编辑器中查看当前行的提交信息。' },
      { id: 'history', label: '提交历史', description: '浏览文件与行的历史记录。' }
    ]
  },
  {
    id: 'prettier.prettier', displayName: 'Prettier - Code formatter', publisher: 'Prettier', version: '11.0.0',
    description: '统一 JavaScript、TypeScript、JSON 和 Markdown 格式。', downloads: 32_000_000, rating: 4.9, iconTone: 'orange',
    capabilities: [{ id: 'format', label: '格式化文档', description: '按项目规则格式化当前文档。' }]
  },
  {
    id: 'themes.default-dark', displayName: 'Default Dark Theme', publisher: 'Microsoft', version: '1.0.0',
    description: '编辑器默认深色主题的展示占位。', downloads: 9_000_000, rating: 4.6, iconTone: 'purple',
    capabilities: [{ id: 'theme', label: '主题配色', description: '提供编辑器主题配色方案。' }]
  }
];

// 网络失败或离线时仍可浏览的内置条目，不让市场变成空白页。
export const demoExtensionCatalog: ExtensionCatalog = {
  search(query) {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return demoExtensions;
    return demoExtensions.filter((item) =>
      `${item.displayName} ${item.description} ${item.publisher}`.toLocaleLowerCase().includes(normalized)
    );
  },
  get(id) {
    return demoExtensions.find((item) => item.id === id);
  }
};

// 远端按相关度返回（会命中描述/发布者），这里再收一道：只保留插件名包含关键词的条目。
// 空查询保持原样，用于浏览热门列表。
export function filterByName<T extends { id: string; displayName: string }>(items: T[], query: string): T[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return items;
  return items.filter((item) =>
    item.displayName.toLocaleLowerCase().includes(needle) ||
    item.id.toLocaleLowerCase().includes(needle)
  );
}
