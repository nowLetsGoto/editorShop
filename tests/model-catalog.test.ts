import { describe, expect, it } from 'vitest';
import {
  CUSTOM_PROVIDERS,
  DEFAULT_MODEL_ID,
  MODEL_CAPABILITIES,
  defaultPreferences,
  isCustomProviderId,
  isModelCapability
} from '../shared/protocol';
import { BUILTIN_MODELS, findBuiltinModel, isKnownModelId } from '../preFix/workbench/model-catalog';
import {
  PROVIDER_PRESETS,
  createCustomModelId,
  findProviderPreset,
  formatContextWindow,
  isAcceptableBaseUrl,
  isDuplicateModelName,
  sortCapabilities,
  toCustomModel,
  validateCustomModelDraft
} from '../preFix/workbench/model-form';

describe('内置模型清单', () => {
  it('id 唯一，且默认模型确实在清单里', () => {
    const ids = BUILTIN_MODELS.map((model) => model.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(DEFAULT_MODEL_ID);
    expect(findBuiltinModel(DEFAULT_MODEL_ID)?.name).toBe('DeepSeek-V4.1-Flash-1214');
  });

  it('每个模型都有展示名、能力与正整数上下文窗口', () => {
    for (const model of BUILTIN_MODELS) {
      expect(model.name.length, model.id).toBeGreaterThan(0);
      expect(model.capabilities.length, model.id).toBeGreaterThan(0);
      expect(Number.isSafeInteger(model.contextWindow), model.id).toBe(true);
      expect(model.contextWindow, model.id).toBeGreaterThan(0);
      // 能力标签必须落在协议白名单内，否则表格会渲染出一张空白胶囊。
      for (const capability of model.capabilities) {
        expect(isModelCapability(capability), `${model.id}:${capability}`).toBe(true);
      }
    }
  });

  it('isKnownModelId 同时认得内置与自定义 id', () => {
    expect(isKnownModelId(DEFAULT_MODEL_ID)).toBe(true);
    expect(isKnownModelId('model-abc')).toBe(false);
    expect(isKnownModelId('model-abc', ['model-abc'])).toBe(true);
  });

  it('查不到的 id 返回 undefined，不抛错', () => {
    expect(findBuiltinModel('not-a-model')).toBeUndefined();
  });
});

describe('服务商预设', () => {
  it('与协议层的 CUSTOM_PROVIDERS 一一对应', () => {
    expect(PROVIDER_PRESETS.map((preset) => preset.id)).toEqual([...CUSTOM_PROVIDERS]);
  });

  it('每个预设的默认 Base URL 都是合法地址', () => {
    for (const preset of PROVIDER_PRESETS) {
      // 'custom' 的默认值是 https:// 前缀占位，此时 hostname 为空，按未填完处理，
      // 因此只对它断言「不是合法地址」，其余必须是完整地址。
      if (preset.id === 'custom') {
        expect(isAcceptableBaseUrl(preset.defaultBaseUrl), preset.id).toBe(false);
      } else {
        expect(isAcceptableBaseUrl(preset.defaultBaseUrl), preset.id).toBe(true);
      }
      expect(preset.label.length, preset.id).toBeGreaterThan(0);
      expect(preset.modelPlaceholder.length, preset.id).toBeGreaterThan(0);
    }
  });

  it('未定义的服务商抛错，而不是静默返回 undefined', () => {
    expect(() => findProviderPreset('nope' as never)).toThrow(/未定义的服务商预设/);
  });

  it('isCustomProviderId 只放行白名单', () => {
    for (const id of CUSTOM_PROVIDERS) expect(isCustomProviderId(id)).toBe(true);
    expect(isCustomProviderId('azure')).toBe(false);
    expect(isCustomProviderId(undefined)).toBe(false);
  });
});

describe('Base URL 校验', () => {
  it('接受 http / https 完整地址', () => {
    expect(isAcceptableBaseUrl('https://api.openai.com/v1')).toBe(true);
    expect(isAcceptableBaseUrl('http://127.0.0.1:8080/v1')).toBe(true);
    expect(isAcceptableBaseUrl('https://gateway.example.com/openai/v1')).toBe(true);
  });

  it('拒绝空值、相对路径、非 http 协议', () => {
    for (const value of ['', '   ', '/v1', 'v1', 'file:///etc/passwd', 'ftp://example.com', 'https://']) {
      expect(isAcceptableBaseUrl(value), value).toBe(false);
    }
  });
});

describe('自定义模型校验', () => {
  const valid = {
    name: 'gpt-4o',
    provider: 'openai' as const,
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-test',
    capabilities: ['chat' as const]
  };

  it('合法草案通过', () => {
    expect(validateCustomModelDraft(valid)).toBeUndefined();
  });

  it('逐项给出错误键', () => {
    expect(validateCustomModelDraft({ ...valid, name: '   ' })).toBe('settings.models.errorNameRequired');
    expect(validateCustomModelDraft({ ...valid, name: 'a'.repeat(121) })).toBe('settings.models.errorNameTooLong');
    expect(validateCustomModelDraft({ ...valid, name: '我的模型' })).toBe('settings.models.errorNameCharset');
    expect(validateCustomModelDraft({ ...valid, apiKey: '' })).toBe('settings.models.errorKeyRequired');
    expect(validateCustomModelDraft({ ...valid, baseUrl: '' })).toBe('settings.models.errorBaseUrlRequired');
    expect(validateCustomModelDraft({ ...valid, baseUrl: 'api.openai.com' })).toBe('settings.models.errorBaseUrlInvalid');
    expect(validateCustomModelDraft({ ...valid, capabilities: [] })).toBe('settings.models.errorCapabilityRequired');
  });

  it('模型名允许厂商前缀与版本号里的常见符号', () => {
    for (const name of ['gpt-4o', 'claude-sonnet-4-5', 'deepseek.chat', 'qwen2.5:7b', 'vendor/model']) {
      expect(validateCustomModelDraft({ ...valid, name }), name).toBeUndefined();
    }
  });
});

describe('同名检测', () => {
  const existing = [{ name: 'gpt-4o' }, { name: 'GLM-5.4' }];

  it('大小写与首尾空白不敏感', () => {
    expect(isDuplicateModelName('  GPT-4o ', existing)).toBe(true);
    expect(isDuplicateModelName('glm-5.4', existing)).toBe(true);
  });

  it('不重名时返回 false', () => {
    expect(isDuplicateModelName('gpt-4o-mini', existing)).toBe(false);
  });

  it('exceptId 允许排除自身（编辑场景）', () => {
    const withId = [{ id: 'a', name: 'gpt-4o' }, { id: 'b', name: 'glm-5.4' }];
    expect(isDuplicateModelName('gpt-4o', withId, 'a')).toBe(false);
    expect(isDuplicateModelName('gpt-4o', withId, 'b')).toBe(true);
  });
});

describe('展示格式化', () => {
  it('上下文窗口按千进位收敛成短标签', () => {
    expect(formatContextWindow(128_000)).toBe('128K');
    expect(formatContextWindow(160_000)).toBe('160K');
    expect(formatContextWindow(160_500)).toBe('160.5K');
    expect(formatContextWindow(undefined)).toBe('—');
    expect(formatContextWindow(0)).toBe('—');
    expect(formatContextWindow(-1)).toBe('—');
    expect(formatContextWindow(512)).toBe('512');
  });

  it('能力标签按协议声明顺序排列，不受选择顺序影响', () => {
    expect(sortCapabilities(['code', 'chat'])).toEqual(['chat', 'code']);
    expect(sortCapabilities([...MODEL_CAPABILITIES].reverse())).toEqual([...MODEL_CAPABILITIES]);
  });

  it('生成 id 带前缀且不是固定值', () => {
    const first = createCustomModelId(1_700_000_000_000, () => 0.1);
    const second = createCustomModelId(1_700_000_000_000, () => 0.9);
    expect(first).toMatch(/^model-[0-9a-z]+-[0-9a-z]{4}$/);
    expect(first).not.toBe(second);
  });

  it('toCustomModel 去掉首尾空白并规范化能力顺序', () => {
    const model = toCustomModel(
      { name: '  gpt-4o  ', provider: 'openai', baseUrl: ' https://api.openai.com/v1 ', apiKey: ' sk-1 ', capabilities: ['code', 'chat'] },
      'model-1'
    );
    expect(model).toEqual({
      id: 'model-1',
      name: 'gpt-4o',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: 'sk-1',
      capabilities: ['chat', 'code']
    });
  });
});

describe('偏好默认值', () => {
  it('旧配置语义下默认没有自定义模型，默认模型是内置的那个', () => {
    expect(defaultPreferences.customModels).toEqual([]);
    expect(defaultPreferences.defaultModelId).toBe(DEFAULT_MODEL_ID);
  });
});
