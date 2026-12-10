import * as stylex from '@stylexjs/stylex';
import type { ExtensionSettingsSection, InstalledExtensionDto } from '../../shared/protocol';
import { styles } from '../styles/workbench.stylex';
import { ExtensionSettingsPane } from './ExtensionSettingsPane';

/**
 * 侧栏抽屉：展示单个已安装扩展的配置。
 * 只负责拼装（标题行 + 空态/错误态），字段控件全部复用 ExtensionSettingsPane；
 * 数据读取与写入由 App 的 useExtensionSettings 统一提供，本组件不直接发 IPC。
 */
export function ExtensionConfigPanel({ extension, section, loading, error, onUpdate }: {
  extension?: InstalledExtensionDto;
  section?: ExtensionSettingsSection;
  loading: boolean;
  error?: string;
  onUpdate: (id: string, key: string, value: unknown) => void;
}): JSX.Element {
  if (!extension) return <p {...stylex.props(styles.sidebarHint)}>该扩展已卸载。</p>;

  return (
    <section {...stylex.props(styles.extensionConfigPanel)} aria-label={`${extension.displayName} 配置`}>
      <header {...stylex.props(styles.extensionsHeader)}>
        <strong>{extension.displayName}</strong>
        <span {...stylex.props(styles.extensionsCount)}>{extension.publisher} · v{extension.version}</span>
      </header>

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
