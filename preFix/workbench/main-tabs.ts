import type { DocumentController } from '../core/document-controller';
import type { ExtensionSummary } from '../extensions/market-catalog';
import { buildTabs, type DiffSession } from './diff-session';
import type { TabItem } from './Tabs';

// 扩展详情与差异快照走同一套「虚拟页签」：uri 不指向磁盘，只在标签栏占一个位置。
// 于是详情与普通文件能共存于一条标签栏，点文件页签就回到文件内容，
// 不必再为详情单独切一套主区布局（那样会把标签栏和终端一起挤掉）。
const EXTENSION_TAB_SCHEME = 'extension://';

/** 扩展详情页签的虚拟 uri：不指向磁盘，只在标签栏占位，与 diff:// 同一套路。 */
export function extensionTabUri(id: string): string {
  return `${EXTENSION_TAB_SCHEME}${id}`;
}

/** 从页签 uri 反查扩展 id；不是扩展页签返回 undefined（关页签要靠它分流）。 */
export function extensionTabId(uri: string | undefined): string | undefined {
  if (!uri || !uri.startsWith(EXTENSION_TAB_SCHEME)) return undefined;
  const id = uri.slice(EXTENSION_TAB_SCHEME.length);
  return id === '' ? undefined : id;
}

/**
 * 主区标签栏 = 文档 + 差异会话 + 扩展详情。
 * 三者共用一条标签栏，所以扩展详情不再需要独占主区的布局分支。
 */
export function mainTabs(
  documents: DocumentController[],
  session: DiffSession | undefined,
  extension: ExtensionSummary | undefined
): TabItem[] {
  // 文档与会话的组合规则（去重、补两个快照页签）属于差异视图，这里只负责在后面追加详情页签。
  const items = buildTabs(documents, session);
  if (!extension) return items;
  return [...items, { uri: extensionTabUri(extension.id), title: extension.displayName }];
}
