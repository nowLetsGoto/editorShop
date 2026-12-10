import * as stylex from '@stylexjs/stylex';
import type { DeclarativeBundle, ExtensionRuntimeState } from '../../shared/protocol';
import type { ExtensionSummary } from '../extensions/market-catalog';
import { styles } from '../styles/workbench.stylex';
import { ExtensionIcon } from './ExtensionIcon';

/** 详情页最多直接列出的命令数：再多就让用户去命令面板。 */
const MAX_VISIBLE_COMMANDS = 10;

// 标签栏里「扩展详情」这个页签的内容。与左侧列表共用同一份 ExtensionSummary，不重复维护状态；
// 生命周期由页签控制：页签的 × 就是唯一的关闭入口，所以这里不再放第二个关闭按钮。
export function ExtensionDetails({ extension, installed, pending, status, bundle, runtime, onInstall, onUninstall, onRunCommand }: {
  extension: ExtensionSummary;
  installed: boolean;
  pending: boolean;
  status?: 'active' | 'failed' | 'host-required' | 'installed';
  /** 已安装扩展的清单摘要：命令列表来自这里。 */
  bundle?: DeclarativeBundle;
  /** 宿主运行态：active 才允许执行命令。 */
  runtime?: ExtensionRuntimeState;
  onInstall: () => void;
  onUninstall: () => void;
  onRunCommand: (command: string) => void;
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
        <p {...stylex.props(styles.extensionPlaceholder)}>{statusText(status, runtime)}</p>

        {bundle && bundle.commands.length > 0 && (
          <>
            <h3 {...stylex.props(styles.extensionDetailsSectionTitle)}>命令</h3>
            {/* 重度扩展（如 GitLens）声明上百条命令：详情页只列前几条，
                完整清单以命令面板为准，避免页面被按钮淹没。 */}
            {bundle.commands.slice(0, MAX_VISIBLE_COMMANDS).map((command) => (
              <div key={command.command} {...stylex.props(styles.extensionCapability)}>
                <strong>{command.title}</strong>
                <span>{command.command}</span>
                <button
                  type="button"
                  disabled={runtime?.status !== 'active' || pending}
                  {...stylex.props(styles.extensionPrimaryAction)}
                  onClick={() => onRunCommand(command.command)}
                >
                  运行
                </button>
              </div>
            ))}
            {bundle.commands.length > MAX_VISIBLE_COMMANDS && (
              <p {...stylex.props(styles.extensionDetailsText)}>
                另有 {bundle.commands.length - MAX_VISIBLE_COMMANDS} 条命令，可在命令面板（⌘⇧P）中搜索运行。
              </p>
            )}
            {runtime?.status !== 'active' && (
              <p {...stylex.props(styles.extensionDetailsText)}>命令要等扩展激活后才能运行。</p>
            )}
          </>
        )}

        {extension.downloadUrl && (
          <p {...stylex.props(styles.extensionDetailsText)}>
            市场包地址：{extension.downloadUrl.split('/').pop()}
          </p>
        )}
      </div>
    </section>
  );
}

function statusText(status?: 'active' | 'failed' | 'host-required' | 'installed', runtime?: ExtensionRuntimeState): string {
  if (runtime?.status === 'activating') return '正在激活扩展…';
  if (runtime?.status === 'active') {
    return runtime.commands.length > 0
      ? `已激活：注册了 ${runtime.commands.length} 个命令，命令与状态栏已生效。`
      : '已激活：扩展已运行，当前没有注册命令。';
  }
  if (runtime?.status === 'failed') return `激活失败：${runtime.error ?? '未知错误'}`;
  if (status === 'active') return '已安装并生效：主题 / 代码片段 / 语言配置已加载，重启后依然可用。';
  if (status === 'failed') return '激活失败，可在卸载后重新安装。';
  if (status === 'host-required') return '已安装，但扩展的可执行代码还没有激活。';
  if (status === 'installed') return '已安装，但该插件没有可声明的主题 / 片段 / 语言。';
  return '安装后会把 VSIX 下载到本机扩展目录并应用其中的声明式资源。';
}

function formatCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  return `${Math.round(value / 1_000)}K`;
}
