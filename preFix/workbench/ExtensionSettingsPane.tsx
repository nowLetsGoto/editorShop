import * as stylex from '@stylexjs/stylex';
import type { ExtensionConfigurationProperty, ExtensionSettingsSection } from '../../shared/protocol';
import { styles } from '../styles/workbench.stylex';

/**
 * 扩展设置面板：一个扩展一段，段内逐项复用通用设置的字段行。
 * 受控组件——只把用户操作上报给上层，不自己发 IPC、不自己存状态。
 */
export function ExtensionSettingsPane({ sections, loading, error, onUpdate }: {
  sections: ExtensionSettingsSection[];
  loading: boolean;
  error?: string;
  onUpdate: (id: string, key: string, value: unknown) => void;
}): JSX.Element {
  if (error) return <p {...stylex.props(styles.settingsEmpty)}>{error}</p>;
  if (sections.length === 0) {
    return (
      <p {...stylex.props(styles.settingsEmpty)}>
        {loading ? '正在读取扩展设置…' : '还没有已安装的扩展声明可配置项。'}
      </p>
    );
  }

  return (
    <>
      {sections.map((section) => (
        <section key={section.id} {...stylex.props(styles.settingsSection)} aria-label={section.displayName}>
          <h3 {...stylex.props(styles.settingsSectionTitle)}>{section.displayName}</h3>
          {section.properties.map((property) => (
            <ExtensionSettingRow
              key={property.key}
              extensionId={section.id}
              property={property}
              // 用户没写过就退回清单默认值：界面永远显示「当前生效的值」。
              value={section.values[property.key] ?? property.default}
              onUpdate={onUpdate}
            />
          ))}
        </section>
      ))}
    </>
  );
}

function ExtensionSettingRow({ extensionId, property, value, onUpdate }: {
  extensionId: string;
  property: ExtensionConfigurationProperty;
  value: unknown;
  onUpdate: (id: string, key: string, value: unknown) => void;
}): JSX.Element {
  const inputId = `setting-extension-${extensionId}-${property.key}`;
  const label = displayKey(property.key, extensionId);

  return (
    <div {...stylex.props(styles.settingsField)}>
      <div {...stylex.props(styles.settingsFieldText)}>
        <label htmlFor={inputId} {...stylex.props(styles.settingsFieldTitle)}>{label}</label>
        {/* 没有描述就把完整键露出来：多个扩展的短名可能重名，排查时得看全名。 */}
        <span {...stylex.props(styles.settingsFieldHint)}>{property.description ?? property.key}</span>
      </div>
      {renderControl({ inputId, extensionId, property, value, onUpdate })}
    </div>
  );
}

/** 控件只由声明类型决定；值是否合法交给主进程校验，这里不重复判断。 */
function renderControl({ inputId, extensionId, property, value, onUpdate }: {
  inputId: string;
  extensionId: string;
  property: ExtensionConfigurationProperty;
  value: unknown;
  onUpdate: (id: string, key: string, value: unknown) => void;
}): JSX.Element {
  if (property.type === 'boolean') {
    return (
      <input
        id={inputId}
        type="checkbox"
        {...stylex.props(styles.settingsCheckbox)}
        checked={value === true}
        onChange={(event) => onUpdate(extensionId, property.key, event.target.checked)}
      />
    );
  }

  if (property.enum && property.enum.length > 0) {
    return (
      <select
        id={inputId}
        {...stylex.props(styles.settingsControl)}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onUpdate(extensionId, property.key, event.target.value)}
      >
        {/* 当前值不在枚举里（例如扩展改过枚举）时给一个不可选的占位，别伪造一个能存进去的取值。 */}
        {typeof value === 'string' && !property.enum.includes(value) && (
          <option value="" disabled>未设置</option>
        )}
        {property.enum.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
    );
  }

  if (property.type === 'number') {
    return (
      <input
        id={inputId}
        type="number"
        {...stylex.props(styles.settingsControl)}
        value={typeof value === 'number' ? value : ''}
        onChange={(event) => {
          // 输入框被清空时 Number('') 是 0，会悄悄写入一个用户没打算设的值。
          if (event.target.value.trim() === '') return;
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onUpdate(extensionId, property.key, next);
        }}
      />
    );
  }

  if (property.type === 'string') {
    return (
      <input
        id={inputId}
        type="text"
        {...stylex.props(styles.settingsControl)}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onUpdate(extensionId, property.key, event.target.value)}
      />
    );
  }

  // array / object 等类型本轮不支持编辑：只读展示当前值，避免渲染出存不进去的控件。
  return <span {...stylex.props(styles.settingsFieldHint)}>{JSON.stringify(value ?? null)}</span>;
}

/** 键名去掉扩展前缀：`demo.enabled` → `enabled`，标题才不会被重复的前缀撑满。 */
function displayKey(key: string, extensionId: string): string {
  const full = `${extensionId}.`;
  if (key.startsWith(full)) return key.slice(full.length);
  // 清单常用发布者作命名空间（扩展 id 是 demo.ext，键却是 demo.enabled），去掉第一段即可。
  const firstDot = key.indexOf('.');
  return firstDot > 0 ? key.slice(firstDot + 1) : key;
}
