import * as stylex from '@stylexjs/stylex';
import type {
  DeclarativeBundle,
  ExtensionRuntimeState,
  ExtensionSettingsSection,
  InstalledExtensionDto
} from '../../shared/protocol';
import { styles } from '../styles/workbench.stylex';
import { ExtensionSettingsPane } from './ExtensionSettingsPane';

/**
 * 侧栏抽屉：展示单个已安装扩展的运行态与配置。
 * 只负责拼装（标题行 + 运行态 + 空态/错误态），字段控件全部复用 ExtensionSettingsPane；
 * 数据读取与写入由 App 的 useExtensionSettings / useExtensionMarket 统一提供，本组件不直接发 IPC。
 */
export function ExtensionConfigPanel({ extension, section, bundle, runtime, loading, error, onActivate, onUpdate }: {
  extension?: InstalledExtensionDto;
  section?: ExtensionSettingsSection;
  bundle?: DeclarativeBundle;
  runtime?: ExtensionRuntimeState;
  loading: boolean;
  error?: string;
  onActivate?: () => void;
  onUpdate: (id: string, key: string, value: unknown) => void;
}): JSX.Element {
  if (!extension) return <p {...stylex.props(styles.sidebarHint)}>该扩展已卸载。</p>;

  return (
    <section {...stylex.props(styles.extensionConfigPanel)} aria-label={`${extension.displayName} 配置`}>
      <header {...stylex.props(styles.extensionsHeader)}>
        <strong>{extension.displayName}</strong>
        <span {...stylex.props(styles.extensionsCount)}>{extension.publisher} · v{extension.version}</span>
      </header>

      {runtime?.status === 'failed' && (
        <p {...stylex.props(styles.sidebarHint)}>激活失败：{runtime.error ?? '未知错误'}</p>
      )}
      {runtime?.status === 'active' && (
        <p {...stylex.props(styles.sidebarHint)}>
          已激活{runtime.commands.length > 0 ? `，注册了 ${runtime.commands.length} 个命令（命令面板可运行）` : ''}。
        </p>
      )}
      {/* 可执行扩展给一个就地激活入口；已激活或纯声明式扩展不需要。 */}
      {bundle?.executable && runtime?.status !== 'active' && onActivate && (
        <button
          type="button"
          {...stylex.props(styles.extensionPrimaryAction)}
          onClick={onActivate}
        >
          {runtime?.status === 'activating' ? '正在激活…' : '激活插件'}
        </button>
      )}

      {error ? (
        <p {...stylex.props(styles.sidebarHint)}>{error}</p>
      ) : section ? (
        <ExtensionSettingsPane sections={[section]} loading={loading} onUpdate={onUpdate} />
      ) : (
        <p {...stylex.props(styles.sidebarHint)}>
          {loading ? '正在读取扩展配置…' : '该扩展没有声明可配置项。'}
        </p>
      )}
    </section>
  );
}
