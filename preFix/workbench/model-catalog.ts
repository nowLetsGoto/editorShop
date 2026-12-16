import type { ModelCapability } from '../../shared/protocol';

/**
 * 内置模型清单：随版本发布的静态数据，不写进偏好。
 *
 * 为什么单独成模块而不是塞进 SettingsPage：
 * 1. 设置页只负责渲染，清单要能被主进程（校验默认模型是否存在）与测试直接引用；
 * 2. 每个模型带一条 import 无关的纯数据，加模型只改这一处。
 */
export interface BuiltinModel {
  id: string;
  name: string;
  /** 服务商分组：决定表格里「服务商」列与图标，目前内置模型统一来自 TRAE。 */
  vendor: 'trae';
  capabilities: ModelCapability[];
  /** 上下文窗口（tokens）。 */
  contextWindow: number;
  /** 一句话说明：只出现在搜索匹配与 title 提示里，不占表格版面。 */
  description: string;
}

/**
 * 顺序即设置页里的展示顺序：能力由强到弱，把默认模型放在最前面便于找到。
 * 这份顺序也会体现在搜索无关键词时的列表里，改动时留意分组标题上的「9 个」计数。
 */
export const BUILTIN_MODELS: readonly BuiltinModel[] = [
  {
    id: 'deepseek-v4.1-flash-1214',
    name: 'DeepSeek-V4.1-Flash-1214',
    vendor: 'trae',
    capabilities: ['chat', 'reasoning', 'code'],
    contextWindow: 160_000,
    description: '通用对话与复杂推理，速度快'
  },
  {
    id: 'glm-5.4',
    name: 'GLM-5.4',
    vendor: 'trae',
    capabilities: ['chat', 'reasoning'],
    contextWindow: 200_000,
    description: '长上下文推理与中文理解'
  },
  {
    id: 'glm-5.3',
    name: 'GLM-5.3',
    vendor: 'trae',
    capabilities: ['chat'],
    contextWindow: 128_000,
    description: '稳定版通用对话'
  },
  {
    id: 'glm-5.3-flash',
    name: 'GLM-5.3-Flash',
    vendor: 'trae',
    capabilities: ['chat', 'fast'],
    contextWindow: 128_000,
    description: '低延迟补全与轻量问答'
  },
  {
    id: 'glm-5.3-flashx',
    name: 'GLM-5.3-FlashX',
    vendor: 'trae',
    capabilities: ['chat', 'fast'],
    contextWindow: 128_000,
    description: 'Flash 的轻量变体，适合高频短请求'
  },
  {
    id: 'seed-2.2-turbo',
    name: 'Seed-2.2-Turbo',
    vendor: 'trae',
    capabilities: ['chat', 'reasoning'],
    contextWindow: 256_000,
    description: '超长上下文，适合整仓分析'
  },
  {
    id: 'seed-2.1-turbo',
    name: 'Seed-2.1-Turbo',
    vendor: 'trae',
    capabilities: ['chat', 'fast'],
    contextWindow: 128_000,
    description: '上一代 Turbo，兼容性优先'
  },
  {
    id: 'seed-code',
    name: 'Seed-Code',
    vendor: 'trae',
    capabilities: ['code'],
    contextWindow: 256_000,
    description: '代码专用：补全、重构与单测生成'
  },
  {
    id: 'coze-2.2-turbo',
    name: 'Coze-2.2-Turbo',
    vendor: 'trae',
    capabilities: ['chat', 'agent'],
    contextWindow: 128_000,
    description: '智能体编排与工具调用'
  }
];

/** 按 id 查内置模型：查不到返回 undefined（默认模型可能指向已下线的模型）。 */
export function findBuiltinModel(id: string): BuiltinModel | undefined {
  return BUILTIN_MODELS.find((model) => model.id === id);
}

/**
 * 默认模型是否仍然存在：主进程用它归一旧配置，
 * 避免偏好里留着一个已经下线的 id 让设置页显示空。
 */
export function isKnownModelId(id: string, customIds: readonly string[] = []): boolean {
  return findBuiltinModel(id) !== undefined || customIds.includes(id);
}
