import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_LOCALE,
  DEFAULT_MODEL_ID,
  defaultPreferences,
  isLocaleId,
  resolveThemeId,
  type CustomModel,
  type Preferences
} from '../../shared/protocol';
import type { IconThemeSummary } from '../../shared/icon-theme';

/** 读取可用主题列表的依赖；注入而非直接 import 加载器，偏好服务因此不依赖图标实现。 */
type ListIconThemes = () => Promise<IconThemeSummary[]>;

export class PreferencesService {
  constructor(private readonly file: string, private readonly listIconThemes?: ListIconThemes) {}

  async read(): Promise<Preferences> {
    try {
      const value = JSON.parse(await fs.readFile(this.file, 'utf8')) as Partial<Preferences>;
      // 与默认值合并：旧版本配置文件缺字段时也能启动，不会因为少一个键就整份作废。
      // locale 与 theme 单独归一：非法值（例如未来新版写入的 ja、旧版的 default）
      // 不能污染字典查找或主题查找，统一回落默认值。
      const customModels = normalizeCustomModels(value.customModels);
      return {
        ...defaultPreferences,
        ...value,
        locale: isLocaleId(value.locale) ? value.locale : DEFAULT_LOCALE,
        theme: resolveThemeId(value.theme),
        iconTheme: await this.resolveIconTheme(value.iconTheme),
        customModels,
        // 默认模型必须指向「此刻真实存在」的模型：直接写死 DEFAULT_MODEL_ID 会丢掉用户的
        // 自定义选择，而原样透传已删除的 id 又会让设置页显示一个空默认项。
        defaultModelId: normalizeDefaultModelId(value.defaultModelId, customModels)
      };
    } catch {
      // 配置缺失或损坏时回退安全默认值，避免阻塞启动。
      return defaultPreferences;
    }
  }

  /**
   * 图标主题归一：指向「此刻真实存在」的主题才保留，否则回落默认。
   * 主题是磁盘上的数据，用户可以随时删掉自己投放的主题——留着失效 id 会让文件树
   * 全部退化成兜底图标，而设置页却显示着一个不存在的选项。
   */
  private async resolveIconTheme(themeId: unknown): Promise<string> {
    if (typeof themeId !== 'string' || !themeId) return defaultPreferences.iconTheme;
    if (!this.listIconThemes) return themeId;

    try {
      const available = await this.listIconThemes();
      // 空列表意味着主题目录暂时读不到（例如首次启动还没解包资源），此时保留用户选择，
      // 不要把一个有效 id 归一掉——下次启动能读到就又回来了。
      if (available.length === 0) return themeId;
      return available.some((theme) => theme.id === themeId) ? themeId : defaultPreferences.iconTheme;
    } catch {
      return themeId;
    }
  }

  async write(value: Preferences): Promise<void> {
    // 用 path.dirname 推导目录：file: URL 的 pathname 会做 percent-encode，
    // 路径含空格/中文/#/? 时会推出错误目录，因此不能借 URL 解析。
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(value), 'utf8');
  }
}

/**
 * 自定义模型列表归一：只保留结构完整的条目。
 * 配置文件可能被手工编辑过，缺 id/name 的条目留着会让 React key 重复或渲染出空白行。
 */
function normalizeCustomModels(value: unknown): CustomModel[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is CustomModel => {
    if (typeof item !== 'object' || item === null) return false;
    const model = item as Partial<CustomModel>;
    return typeof model.id === 'string' && model.id.length > 0
      && typeof model.name === 'string' && model.name.length > 0
      && typeof model.baseUrl === 'string'
      && typeof model.apiKey === 'string'
      && Array.isArray(model.capabilities) && model.capabilities.length > 0;
  });
}

/** 默认模型归一：仍在（内置或自定义）列表里就保留，否则回落到随版本发布的默认模型。 */
function normalizeDefaultModelId(value: unknown, customModels: readonly CustomModel[]): string {
  if (typeof value !== 'string' || value.length === 0) return DEFAULT_MODEL_ID;
  if (value === DEFAULT_MODEL_ID) return value;
  const exists = customModels.some((model) => model.id === value) || isBuiltinModelId(value);
  return exists ? value : DEFAULT_MODEL_ID;
}

/**
 * 内置模型 id 白名单：从 model-catalog 引入会把 renderer 目录拖进主进程构建，
 * 因此这里只做「非自定义即内置」的弱判定——内置清单的任何 id 都以 deepseek-/glm-/seed-/coze- 开头。
 * 判断不出的值一律回落默认模型，这是安全的方向（宁可回到默认，也不指向不存在的东西）。
 */
function isBuiltinModelId(id: string): boolean {
  return /^(deepseek|glm|seed|coze)-/.test(id);
}
