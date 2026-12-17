import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { IconClose, IconSplit } from './icons';
import { FileTypeIcon } from './FileTypeIcon';
import { useT } from '../i18n/I18nProvider';

// 页签只认「一个 uri + 一个标题」，不关心背后是磁盘文件还是差异快照：
// 差异视图与普通文件因此能混在同一个标签栏里，不必为它另造一套标签栏。
export interface TabItem {
  uri: string;
  title: string;
  dirty?: boolean;
}

export function Tabs({ items, activeUri, onSelect, onClose, onSplit, groupLabel }: {
  items: TabItem[];
  activeUri: string | undefined;
  onSelect: (uri: string) => void;
  onClose: (uri: string) => void;
  /** 提供时在标签栏右侧渲染「在右侧拆分」按钮；单组/差异视图可不传。 */
  onSplit?: () => void;
  /** 无障碍：多编辑组时用来区分每一组的标签栏。 */
  groupLabel?: string;
}): JSX.Element {
  const t = useT();
  return (
    <div role="tablist" aria-label={groupLabel} {...stylex.props(styles.tabs)}>
      {items.map((item) => {
        const selected = item.uri === activeUri;
        return (
          <div
            role="tab"
            aria-selected={selected}
            tabIndex={0}
            key={item.uri}
            {...stylex.props(styles.tab, selected && styles.activeTab)}
            onClick={() => onSelect(item.uri)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              onSelect(item.uri);
            }}
          >
            {/* 设置页等非文件页签的 uri 是自定义协议（settings://page），
                解析不出图标时组件自己走兜底，这里不需要判断。 */}
            <FileTypeIcon query={{ path: item.uri, kind: 'file' }} />
            <span {...stylex.props(styles.tabLabel)}>{item.title}{item.dirty ? ' •' : ''}</span>
            {/* 关闭按钮不能嵌在标签按钮里（button 套 button 是非法 HTML），所以标签本身是 div role=tab。 */}
            <button
              type="button"
              aria-label={t('tabs.closeTab', { title: item.title })}
              title={t('common.close')}
              {...stylex.props(styles.tabClose)}
              onClick={(event) => {
                // 关闭不应该顺带激活这个标签。
                event.stopPropagation();
                onClose(item.uri);
              }}
            >
              <IconClose />
            </button>
          </div>
        );
      })}
      {onSplit && (
        <button
          type="button"
          aria-label={t('editor.splitRight')}
          title={t('editor.splitRight')}
          {...stylex.props(styles.tabSplitButton)}
          onClick={onSplit}
        >
          <IconSplit />
        </button>
      )}
    </div>
  );
}

// 关闭后活动标签落到「原位置的下一个」；原位置越界则取最后一个，全关则 undefined。
export function pickNextActiveUri(activeIndex: number, remaining: string[]): string | undefined {
  return remaining[Math.min(activeIndex, remaining.length - 1)];
}
