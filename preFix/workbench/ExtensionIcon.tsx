import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { ExtensionSummary } from '../extensions/market-catalog';
import { editorAPI } from '../api/editor-api';
import { styles } from '../styles/workbench.stylex';

// 图标经主进程代理成 data URL：renderer 的 CSP 只放行 data: 图片，
// 拿不到时退回首字母占位，不阻塞列表。
export function ExtensionIcon({ extension, variant = 'list' }: {
  extension: ExtensionSummary;
  variant?: 'list' | 'detail';
}): JSX.Element {
  const [dataUrl, setDataUrl] = useState<string>();

  useEffect(() => {
    const url = extension.iconUrl;
    if (!url) return undefined;

    let cancelled = false;
    void editorAPI
      .readExtensionIcon(url)
      .then((result) => { if (!cancelled) setDataUrl(result.dataUrl); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [extension.iconUrl]);

  const tone = extension.iconTone === 'orange'
    ? styles.extensionIconOrange
    : extension.iconTone === 'purple' ? styles.extensionIconPurple : styles.extensionIconBlue;

  if (dataUrl) {
    return (
      <img
        src={dataUrl}
        alt=""
        {...stylex.props(variant === 'detail' ? styles.extensionDetailsIconImage : styles.extensionIconImage)}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      {...stylex.props(
        variant === 'detail' ? styles.extensionDetailsIcon : styles.extensionIcon,
        tone
      )}
    >
      {extension.displayName.slice(0, 1)}
    </div>
  );
}
