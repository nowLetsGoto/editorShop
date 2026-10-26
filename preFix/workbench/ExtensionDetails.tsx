import * as stylex from '@stylexjs/stylex';
import type { ExtensionSummary } from '../extensions/market-catalog';
import { styles } from '../styles/workbench.stylex';
import { IconClose } from './icons';
import { ExtensionIcon } from './ExtensionIcon';

// 右侧主区的扩展详情页。与左侧列表共用同一份 ExtensionSummary，
// 不重复维护状态；关闭后主区回到编辑器。
export function ExtensionDetails({ extension, installed, pending, status, onInstall, onUninstall, onClose }: {
  extension: ExtensionSummary;
  installed: boolean;
  pending: boolean;
  status?: 'active' | 'host-required' | 'installed';
  onInstall: () => void;
  onUninstall: () => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <section {...stylex.props(styles.extensionDetailsPane)} aria-label={`${extension.displayName} 详情`}>
      <header {...stylex.props(styles.extensionDetailsHeader)}>
        <div {...stylex.props(styles.extensionDetailsIdentity)}>
          <ExtensionIcon extension={extension} variant="detail" />
          <div {...stylex.props(styles.extensionDetailsTitleBlock)}>
            <h2 {...stylex.props(styles.extensionDetailsTitle)}>{extension.displayName}</h2>
            <p {...stylex.props(styles.extensionDetailsMeta)}>
              {extension.publisher} · v{extension.version}
              {extension.rating > 0 && ` · ★ ${extension.rating.toFixed(1)}`}
              {` · ${formatCount(extension.downloads)} 次下载`}
            </p>
          </div>
        </div>
        <div {...stylex.props(styles.extensionDetailsActions)}>
          <button
            type="button"
            disabled={pending}
            {...stylex.props(styles.extensionPrimaryAction)}
            onClick={installed ? onUninstall : onInstall}
          >
            {pending ? '处理中…' : installed ? '取消安装' : '安装'}
          </button>
          <button type="button" aria-label="收起详情" title="收起详情" {...stylex.props(styles.extensionDetailsClose)} onClick={onClose}>
            <IconClose />
          </button>
        </div>
      </header>

      <div {...stylex.props(styles.extensionDetailsBody)}>
        <h3 {...stylex.props(styles.extensionDetailsSectionTitle)}>说明</h3>
        <p {...stylex.props(styles.extensionDetailsText)}>{extension.description || '该扩展没有提供描述。'}</p>

        <h3 {...stylex.props(styles.extensionDetailsSectionTitle)}>功能与兼容性</h3>
        {extension.capabilities.length > 0 ? (
          extension.capabilities.map((capability) => (
            <div key={capability.id} {...stylex.props(styles.extensionCapability)}>
              <strong>{capability.label}</strong>
              <span>{capability.description}</span>
            </div>
          ))
        ) : (
          <p {...stylex.props(styles.extensionDetailsText)}>该扩展来自市场，尚未声明可在此编辑器中运行的本地能力。</p>
        )}
        <p {...stylex.props(styles.extensionPlaceholder)}>{statusText(status)}</p>

        {extension.downloadUrl && (
          <p {...stylex.props(styles.extensionDetailsText)}>
            市场包地址：{extension.downloadUrl.split('/').pop()}
          </p>
        )}
      </div>
    </section>
  );
}

function statusText(status?: 'active' | 'host-required' | 'installed'): string {
  if (status === 'active') return '已安装并生效：主题 / 代码片段 / 语言配置已加载，重启后依然可用。';
  if (status === 'host-required') return '已下载并登记。该插件依赖 VS Code 扩展宿主执行代码，当前版本没有执行环境，重启也不会生效。';
  if (status === 'installed') return '已安装，但该插件没有可声明的主题 / 片段 / 语言。';
  return '安装后会把 VSIX 下载到本机扩展目录并应用其中的声明式资源。';
}

function formatCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  return `${Math.round(value / 1_000)}K`;
}
