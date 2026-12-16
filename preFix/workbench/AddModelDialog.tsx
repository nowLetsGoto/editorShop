import { useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
  CUSTOM_PROVIDERS,
  MODEL_CAPABILITIES,
  type CustomProviderId,
  type ModelCapability
} from '../../shared/protocol';
import { useT } from '../i18n/I18nProvider';
import { styles } from '../styles/workbench.stylex';
import { AccessibleDialog } from '../ui/radix-boundary';
import { IconEye, IconVendor } from './icons';
import {
  findProviderPreset,
  isDuplicateModelName,
  validateCustomModelDraft,
  type CustomModelDraft,
  type ValidationErrorKey
} from './model-form';

/** 能力标签的字典键：与 MODEL_CAPABILITIES 一一对应，缺项在编译期就会报错。 */
const CAPABILITY_LABELS = {
  chat: 'settings.models.capabilityChat',
  reasoning: 'settings.models.capabilityReasoning',
  code: 'settings.models.capabilityCode',
  fast: 'settings.models.capabilityFast',
  agent: 'settings.models.capabilityAgent'
} as const satisfies Record<ModelCapability, string>;

interface DraftState {
  provider: CustomProviderId;
  name: string;
  apiKey: string;
  baseUrl: string;
  capabilities: ModelCapability[];
}

function initialDraft(provider: CustomProviderId = 'openai'): DraftState {
  return {
    provider,
    name: '',
    apiKey: '',
    baseUrl: findProviderPreset(provider).defaultBaseUrl,
    // 默认勾上「对话」：绝大多数接入场景都是对话模型，省一次点击；
    // 清空后校验会拦住，用户仍可主动改成别的组合。
    capabilities: ['chat']
  };
}

/**
 * 添加自定义模型对话框。
 *
 * 只负责收集与校验用户输入，落盘由上层收进 Preferences 统一写；
 * 校验规则来自 model-form，与主进程写盘校验同源，避免两套标准。
 */
export function AddModelDialog({ open, existingNames, onSubmit, onCancel }: {
  open: boolean;
  /** 已存在的模型名：用于查重，避免表格里出现两个同名条目。 */
  existingNames: readonly string[];
  onSubmit: (draft: CustomModelDraft) => void;
  onCancel: () => void;
}): JSX.Element {
  const t = useT();
  const [draft, setDraft] = useState<DraftState>(() => initialDraft());
  const [errorKey, setErrorKey] = useState<ValidationErrorKey>();
  const [keyVisible, setKeyVisible] = useState(false);

  const update = (patch: Partial<DraftState>): void => {
    setDraft((current) => ({ ...current, ...patch }));
    // 用户一动输入就清掉上一次的错误：错误提示停留在已修好的字段上会误导。
    setErrorKey(undefined);
  };

  // 切换服务商时同时换掉 Base URL 默认值，但保留已填的 Key 与名称：
  // 「填错了服务商」是常见情况，重来一遍太费劲。
  const chooseProvider = (provider: CustomProviderId): void => {
    update({ provider, baseUrl: findProviderPreset(provider).defaultBaseUrl });
  };

  const toggleCapability = (capability: ModelCapability): void => {
    const has = draft.capabilities.includes(capability);
    update({
      capabilities: has
        ? draft.capabilities.filter((item) => item !== capability)
        : [...draft.capabilities, capability]
    });
  };

  const submit = (): void => {
    const candidate: CustomModelDraft = {
      name: draft.name,
      provider: draft.provider,
      baseUrl: draft.baseUrl,
      apiKey: draft.apiKey,
      capabilities: draft.capabilities
    };
    const invalid = validateCustomModelDraft(candidate)
      ?? (isDuplicateModelName(candidate.name, existingNames.map((name) => ({ name })))
        ? 'settings.models.errorDuplicateName'
        : undefined);
    if (invalid) {
      setErrorKey(invalid);
      return;
    }
    onSubmit(candidate);
    // 提交成功后重置，下一次打开是干净的表单（组件不卸载，需要显式清）。
    setDraft(initialDraft());
    setErrorKey(undefined);
    setKeyVisible(false);
  };

  const cancel = (): void => {
    setDraft(initialDraft());
    setErrorKey(undefined);
    setKeyVisible(false);
    onCancel();
  };

  const preset = findProviderPreset(draft.provider);

  return (
    <AccessibleDialog
      open={open}
      title={t('settings.models.dialogTitle')}
      description={t('settings.models.dialogDesc')}
      onOpenChange={(next) => { if (!next) cancel(); }}
      footer={(
        <div {...stylex.props(styles.dialogActions)}>
          <button type="button" {...stylex.props(styles.button)} onClick={cancel}>
            {t('settings.models.cancel')}
          </button>
          <button type="button" {...stylex.props(styles.settingsPrimaryButton)} onClick={submit}>
            {t('settings.models.submit')}
          </button>
        </div>
      )}
    >
      <div {...stylex.props(styles.settingsDialogBody)}>
        <div {...stylex.props(styles.settingsField2)}>
          <span {...stylex.props(styles.settingsFieldLabel)}>{t('settings.models.provider')}</span>
          <div {...stylex.props(styles.settingsProviderGrid)}>
            {CUSTOM_PROVIDERS.map((id) => {
              const item = findProviderPreset(id);
              const active = draft.provider === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  {...stylex.props(
                    styles.settingsProviderButton,
                    active && styles.settingsProviderButtonActive
                  )}
                  onClick={() => chooseProvider(id)}
                >
                  <IconVendor id={id} size={15} />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <label {...stylex.props(styles.settingsField2)}>
          <span {...stylex.props(styles.settingsFieldLabel)}>{t('settings.models.modelName')}</span>
          <input
            type="text"
            value={draft.name}
            placeholder={preset.modelPlaceholder}
            spellCheck={false}
            autoComplete="off"
            {...stylex.props(styles.settingsInput)}
            onChange={(event) => update({ name: event.target.value })}
          />
          <p {...stylex.props(styles.settingsFieldHintText)}>{t('settings.models.modelNameHint')}</p>
        </label>

        <label {...stylex.props(styles.settingsField2)}>
          <span {...stylex.props(styles.settingsFieldLabel)}>{t('settings.models.apiKey')}</span>
          <span {...stylex.props(styles.settingsInputWrap)}>
            <input
              type={keyVisible ? 'text' : 'password'}
              value={draft.apiKey}
              spellCheck={false}
              autoComplete="off"
              {...stylex.props(styles.settingsInput, styles.settingsInputWithButton)}
              onChange={(event) => update({ apiKey: event.target.value })}
            />
            <button
              type="button"
              aria-label={t(keyVisible ? 'settings.models.hideKey' : 'settings.models.showKey')}
              aria-pressed={keyVisible}
              {...stylex.props(styles.settingsInputButton)}
              onClick={() => setKeyVisible((current) => !current)}
            >
              <IconEye size={14} off={keyVisible} />
            </button>
          </span>
          <p {...stylex.props(styles.settingsFieldHintText)}>
            {t('settings.models.apiKeyHint')} {t(preset.keyHintKey)}
          </p>
        </label>

        <label {...stylex.props(styles.settingsField2)}>
          <span {...stylex.props(styles.settingsFieldLabel)}>{t('settings.models.baseUrl')}</span>
          <input
            type="text"
            value={draft.baseUrl}
            spellCheck={false}
            autoComplete="off"
            {...stylex.props(styles.settingsInput)}
            onChange={(event) => update({ baseUrl: event.target.value })}
          />
          <p {...stylex.props(styles.settingsFieldHintText)}>{t('settings.models.baseUrlHint')}</p>
        </label>

        <div {...stylex.props(styles.settingsField2)}>
          <span {...stylex.props(styles.settingsFieldLabel)}>{t('settings.models.capability')}</span>
          <div {...stylex.props(styles.settingsCapabilityRow)}>
            {MODEL_CAPABILITIES.map((capability) => {
              const active = draft.capabilities.includes(capability);
              return (
                <button
                  key={capability}
                  type="button"
                  aria-pressed={active}
                  {...stylex.props(
                    styles.settingsCapabilityButton,
                    active && styles.settingsCapabilityButtonActive
                  )}
                  onClick={() => toggleCapability(capability)}
                >
                  {t(CAPABILITY_LABELS[capability])}
                </button>
              );
            })}
          </div>
          <p {...stylex.props(styles.settingsFieldHintText)}>{t('settings.models.capabilityHint')}</p>
        </div>

        {errorKey && (
          // role="alert"：错误出现时读屏会立刻播报，不必让用户自己找。
          <p role="alert" {...stylex.props(styles.settingsErrorText)}>{t(errorKey)}</p>
        )}
      </div>
    </AccessibleDialog>
  );
}
