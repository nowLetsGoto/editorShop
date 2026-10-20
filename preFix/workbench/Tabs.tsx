import type { DocumentController } from '../core/document-controller';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import { IconClose } from './icons';

export function Tabs({ documents, activeUri, onSelect, onClose }: {
  documents: DocumentController[];
  activeUri: string | undefined;
  onSelect: (uri: string) => void;
  onClose: (uri: string) => void;
}): JSX.Element {
  return (
    <div role="tablist" {...stylex.props(styles.tabs)}>
      {documents.map((doc) => {
        const name = doc.uri.split(/[\\/]/).pop() ?? doc.uri;
        const selected = doc.uri === activeUri;
        return (
          <div
            role="tab"
            aria-selected={selected}
            tabIndex={0}
            key={doc.uri}
            {...stylex.props(styles.tab, selected && styles.activeTab)}
            onClick={() => onSelect(doc.uri)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              onSelect(doc.uri);
            }}
          >
            <span {...stylex.props(styles.tabLabel)}>{name}{doc.dirty ? ' •' : ''}</span>
            {/* 关闭按钮不能嵌在标签按钮里（button 套 button 是非法 HTML），所以标签本身是 div role=tab。 */}
            <button
              type="button"
              aria-label={`关闭 ${name}`}
              title="关闭"
              {...stylex.props(styles.tabClose)}
              onClick={(event) => {
                // 关闭不应该顺带激活这个标签。
                event.stopPropagation();
                onClose(doc.uri);
              }}
            >
              <IconClose />
            </button>
          </div>
        );
      })}
    </div>
  );
}

// 关闭后活动标签落到「原位置的下一个」；原位置越界则取最后一个，全关则 undefined。
export function pickNextActiveUri(activeIndex: number, remaining: string[]): string | undefined {
  return remaining[Math.min(activeIndex, remaining.length - 1)];
}
