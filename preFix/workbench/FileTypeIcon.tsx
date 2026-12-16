import { useState } from 'react';
import { useIconTheme } from './IconThemeProvider';
import { resolveIconUrl } from './icon-resolver';
import { fileIconColor } from './file-icon';
import type { IconQuery } from '../../shared/icon-theme';

/**
 * 文件/目录图标。唯一职责：把一个 query 画成一个 16px 图标。
 *
 * 两级来源，按代价从低到高尝试：
 * 1. 当前图标主题里的 SVG（icon:// 协议按需取，覆盖度高、可插拔）
 * 2. 内置矢量折角纸（解析不到或图片加载失败时兜底）
 *
 * 兜底不是可选项：主题是运行时数据，可能缺项、可能指向不存在的文件。
 * 图标位置留空比画错更难理解——用户会以为文件坏了。
 */
export function FileTypeIcon({ query, size = 16 }: { query: IconQuery; size?: number }): JSX.Element {
  const theme = useIconTheme();
  const [failedUrl, setFailedUrl] = useState<string>();

  const url = resolveIconUrl(theme, query);
  // 记住「哪条 URL 加载失败」而不是一个布尔：换主题后 URL 变了，必须重新尝试，
  // 否则一次失败会把该位置永久钉在兜底图标上。
  if (url && url !== failedUrl) {
    return (
      <img
        src={url}
        width={size}
        height={size}
        // 图标是纯装饰：文件名就在旁边，再给 img 一个 alt 会被读屏重复念一遍。
        alt=""
        aria-hidden="true"
        draggable={false}
        onError={() => setFailedUrl(url)}
        style={{ display: 'block', flexShrink: 0 }}
      />
    );
  }

  return <FallbackIcon query={query} size={size} />;
}

/** 内置矢量图标：沿用改造前的折角纸，保证没有主题或加载失败时观感与历史版本一致。 */
function FallbackIcon({ query, size }: { query: IconQuery; size: number }): JSX.Element {
  const color = query.kind === 'folder' ? '#dcb67a' : fileIconColor(query.path);
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false" style={{ flexShrink: 0 }}>
      {query.kind === 'folder' ? (
        <path
          d="M2.5 12.6V3.9h3.7l1.3 1.6h6v7.1z"
          fill={color}
          fillOpacity="0.55"
          stroke={color}
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
      ) : (
        <>
          <path
            d="M3.5 1.5h5.6L13 5.4v9.1H3.5z"
            fill={color}
            fillOpacity="0.18"
            stroke={color}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M9.1 1.6v3.8H13" fill="none" stroke={color} strokeWidth="1.2" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}
