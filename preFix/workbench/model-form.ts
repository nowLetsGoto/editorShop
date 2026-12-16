import {
  CUSTOM_PROVIDERS,
  MODEL_CAPABILITIES,
  type CustomModel,
  type CustomProviderId,
  type ModelCapability
} from '../../shared/protocol';

/**
 * 各服务商的接入预设：Base URL 默认值 + 期望的模型名形态。
 * 抽成模块而不是写在对话框里：主进程校验也会用到 baseUrl 的协议前缀规则。
 */
export interface ProviderPreset {
  id: CustomProviderId;
  /** 品牌名：表格「服务商」列直接显示它，不翻译。 */
  label: string;
  defaultBaseUrl: string;
  /** 模型名输入框的占位示例，帮助用户填对形态。 */
  modelPlaceholder: string;
  /** 申请 Key 的入口说明（只在对话框提示里出现）。 */
  keyHintKey: 'settings.models.keyHintOpenAI' | 'settings.models.keyHintAnthropic' | 'settings.models.keyHintDeepSeek' | 'settings.models.keyHintCustom';
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    modelPlaceholder: 'gpt-4o',
    keyHintKey: 'settings.models.keyHintOpenAI'
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    modelPlaceholder: 'claude-sonnet-4-5',
    keyHintKey: 'settings.models.keyHintAnthropic'
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    modelPlaceholder: 'deepseek-chat',
    keyHintKey: 'settings.models.keyHintDeepSeek'
  },
  {
    id: 'custom',
    label: '自定义',
    defaultBaseUrl: 'https://',
    modelPlaceholder: 'my-model',
    keyHintKey: 'settings.models.keyHintCustom'
  }
];

export function findProviderPreset(id: CustomProviderId): ProviderPreset {
  // CUSTOM_PROVIDERS 与 PROVIDER_PRESETS 必须一一对应，缺项属于开发期错误。
  const preset = PROVIDER_PRESETS.find((item) => item.id === id);
  if (!preset) throw new Error(`未定义的服务商预设：${id}`);
  return preset;
}

/** 模型名允许的字符：字母数字与 . _ - : / 足够覆盖各家命名（含 openrouter 的 vendor/model）。 */
const MODEL_NAME_PATTERN = /^[A-Za-z0-9._:\/-]+$/;

export type CustomModelDraft = Pick<CustomModel, 'name' | 'provider' | 'baseUrl' | 'apiKey' | 'capabilities'>;

/**
 * 校验草案并返回错误键；通过时返回 undefined。
 *
 * 纯函数、不碰 DOM：设置页与它的单测共用同一套规则，
 * 避免「界面上拦住了、写盘时又能塞进去」这类两套规则不一致的问题。
 */
export function validateCustomModelDraft(draft: CustomModelDraft): ValidationErrorKey | undefined {
  const name = draft.name.trim();
  if (name.length === 0) return 'settings.models.errorNameRequired';
  if (name.length > 120) return 'settings.models.errorNameTooLong';
  if (!MODEL_NAME_PATTERN.test(name)) return 'settings.models.errorNameCharset';

  if (draft.apiKey.trim().length === 0) return 'settings.models.errorKeyRequired';

  const baseUrl = draft.baseUrl.trim();
  if (baseUrl.length === 0) return 'settings.models.errorBaseUrlRequired';
  if (!isAcceptableBaseUrl(baseUrl)) return 'settings.models.errorBaseUrlInvalid';

  if (draft.capabilities.length === 0) return 'settings.models.errorCapabilityRequired';

  return undefined;
}

/** 错误键：限定在字典里真实存在的几个键上，避免拼错键名后界面显示成键名本身。 */
export type ValidationErrorKey =
  | 'settings.models.errorNameRequired'
  | 'settings.models.errorNameTooLong'
  | 'settings.models.errorNameCharset'
  | 'settings.models.errorKeyRequired'
  | 'settings.models.errorBaseUrlRequired'
  | 'settings.models.errorBaseUrlInvalid'
  | 'settings.models.errorCapabilityRequired'
  | 'settings.models.errorDuplicateName';

/**
 * Base URL 必须是 http(s) 绝对地址：空白、相对路径、file:// 一律拒绝。
 * 不校验可达性——离线时也要允许先保存配置，是否可用交给实际请求去暴露。
 */
export function isAcceptableBaseUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  // 只填协议头（例如 https://）时 host 为空，属于未填完，不算合法。
  return url.hostname.length > 0;
}

/** 与已存在的模型名查重（大小写不敏感，忽略首尾空白）。 */
export function isDuplicateModelName(
  name: string,
  existing: readonly { name: string }[],
  exceptId?: string
): boolean {
  const target = name.trim().toLowerCase();
  return existing.some((model) => {
    const sameName = model.name.trim().toLowerCase() === target;
    // exceptId 用于编辑场景：改自己的其他字段时不该跟自己撞名。
    const sameId = 'id' in model && (model as { id?: string }).id === exceptId;
    return sameName && !sameId;
  });
}

/** 上下文窗口的展示形态：160000 → 160K，便于在表格里对齐成短标签。 */
export function formatContextWindow(tokens: number | undefined): string {
  if (tokens === undefined || !Number.isFinite(tokens) || tokens <= 0) return '—';
  if (tokens >= 1000) {
    const thousands = tokens / 1000;
    // 整千只显示整数（128K），否则保留一位（160.5K），避免出现 128.0K 这类噪声。
    return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}K`;
  }
  return String(tokens);
}

/** 能力标签的展示顺序固定：与 MODEL_CAPABILITIES 声明顺序一致，表格里不会随选择顺序跳动。 */
export function sortCapabilities(capabilities: readonly ModelCapability[]): ModelCapability[] {
  return MODEL_CAPABILITIES.filter((capability) => capabilities.includes(capability));
}

/** 新建模型的 id：时间戳 + 随机后缀，避免同一毫秒内连续添加两个模型时撞 id。 */
export function createCustomModelId(now: number = Date.now(), random: () => number = Math.random): string {
  const suffix = Math.floor(random() * 36 ** 4).toString(36).padStart(4, '0');
  return `model-${now.toString(36)}-${suffix}`;
}

/** 生成一条可写入偏好的自定义模型；id 由调用方传入，便于测试稳定。 */
export function toCustomModel(draft: CustomModelDraft, id: string): CustomModel {
  return {
    id,
    name: draft.name.trim(),
    provider: draft.provider,
    baseUrl: draft.baseUrl.trim(),
    apiKey: draft.apiKey.trim(),
    capabilities: sortCapabilities(draft.capabilities)
  };
}

export { CUSTOM_PROVIDERS };
