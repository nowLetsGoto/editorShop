import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_ICON_THEME_ID, type IconTheme, type IconThemeSummary } from '../../shared/icon-theme';
import { toIconUrl } from './icon-asset';

/**
 * 图标主题的唯一 I/O 入口：发现目录、读清单、归一成可信结构。
 *
 * 清单是**不可信输入**（用户可自行投放），因此这里做三件事，缺一不可：
 * 1. 结构归一：缺字段补空对象、非法值剔除，让下游永远不必判空；
 * 2. 路径改写：把所有 iconPath 拼成 icon:// URL，同时丢弃越界条目；
 * 3. 单主题失败隔离：一个主题坏了只跳过它，不能拖垮其他主题的加载。
 *
 * 用户目录与内置目录走同一条代码路径，只有 root 不同——这是「内置主题不享受特权」的落点：
 * 没有 if-else 分支，只有两个 root。
 */

const MANIFEST_FILENAME = 'icon-theme.json';

export interface IconThemeRoots {
  /** 用户投放目录（优先级最高，可覆盖同名内置主题）。 */
  user: string;
  /** 随包发布的内置目录。 */
  builtin: string;
}

/** 一个已定位但尚未解析的主题目录。 */
interface ThemeLocation {
  id: string;
  directory: string;
  source: 'user' | 'builtin';
}

export class IconThemeLoader {
  constructor(private readonly roots: IconThemeRoots) {}

  /** 列出所有可用主题的元信息；同名时用户目录胜出。 */
  async list(): Promise<IconThemeSummary[]> {
    const locations = await this.locateAll();
    const summaries: IconThemeSummary[] = [];
    for (const location of locations) {
      const manifest = await this.readManifest(location);
      if (!manifest) continue;
      summaries.push({ id: location.id, name: manifest.name, source: location.source });
    }
    return summaries;
  }

  /**
   * 读取指定主题；不存在或解析失败时返回 null。
   * 默认主题缺失时由调用方回退到内置矢量图标，不在这里兜底——加载器不该知道「画什么」。
   */
  async load(themeId: string): Promise<IconTheme | null> {
    const locations = await this.locateAll();
    const location = locations.find((candidate) => candidate.id === themeId);
    if (!location) return null;

    const manifest = await this.readManifest(location);
    if (!manifest) return null;
    return { ...manifest, id: location.id, source: location.source };
  }

  /** 某主题的资源根目录，供 icon:// 协议解析用；不存在时返回 null。 */
  async rootOf(themeId: string): Promise<string | null> {
    const locations = await this.locateAll();
    return locations.find((candidate) => candidate.id === themeId)?.directory ?? null;
  }

  /**
   * 扫描两个 root 下的一级子目录，凡含清单文件的即为候选主题。
   * 顺序保证优先级：用户目录先入列，去重时保留先出现的那个。
   */
  private async locateAll(): Promise<ThemeLocation[]> {
    const user = await this.scanRoot(this.roots.user, 'user');
    const builtin = await this.scanRoot(this.roots.builtin, 'builtin');

    const byId = new Map<string, ThemeLocation>();
    for (const location of [...user, ...builtin]) {
      if (!byId.has(location.id)) byId.set(location.id, location);
    }
    return [...byId.values()];
  }

  private async scanRoot(root: string, source: 'user' | 'builtin'): Promise<ThemeLocation[]> {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(root, { withFileTypes: true });
    } catch {
      // 目录不存在是正常状态（用户还没投放任何主题），不是错误。
      return [];
    }

    const locations: ThemeLocation[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      locations.push({ id: entry.name, directory: path.join(root, entry.name), source });
    }
    return locations;
  }

  /** 读取并归一某个主题的清单；任何结构性失败都返回 null 并记日志。 */
  private async readManifest(location: ThemeLocation): Promise<Omit<IconTheme, 'id' | 'source'> | null> {
    const manifestPath = path.join(location.directory, MANIFEST_FILENAME);
    let raw: unknown;
    try {
      raw = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
    } catch (error) {
      // 缺文件 = 该目录不是主题（scanRoot 只按目录筛过），坏 JSON 才是真问题，两者都只跳过自己。
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error('[icon-theme] 清单读取失败:', manifestPath, error);
      }
      return null;
    }

    return normalizeManifest(raw, location);
  }
}

/**
 * 归一清单。字段名对齐 VS Code iconTheme 的可读子集，因此这里是「翻译」而非「发明」。
 * 所有返回值都保证非 undefined，解析侧只需处理「查不到」。
 */
export function normalizeManifest(
  raw: unknown,
  location: { id: string; directory: string }
): Omit<IconTheme, 'id' | 'source'> | null {
  if (!isRecord(raw)) return null;

  const definitions = normalizeDefinitions(raw.iconDefinitions, location);
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : location.id;

  return {
    name,
    definitions,
    fileNames: normalizeMapping(raw.fileNames, definitions),
    fileExtensions: normalizeExtensions(raw.fileExtensions, definitions),
    languageIds: normalizeMapping(raw.languageIds, definitions),
    folderNames: normalizeMapping(raw.folderNames, definitions),
    folderNamesExpanded: normalizeMapping(raw.folderNamesExpanded, definitions),
    defaults: {
      // 三个默认图标指向 iconDefinitions 的键，由解析器二次查表；查不到就回退内置矢量。
      file: pickDefinitionKey(raw.file, definitions),
      folder: pickDefinitionKey(raw.folder, definitions),
      folderExpanded: pickDefinitionKey(raw.folderExpanded, definitions)
    }
  };
}

/** 图标定义表：键 → 已改写成 icon:// 的 URL。路径不安全的条目直接丢弃。 */
function normalizeDefinitions(
  raw: unknown,
  location: { id: string; directory: string }
): Record<string, { url: string }> {
  const result: Record<string, { url: string }> = {};
  if (!isRecord(raw)) return result;

  for (const [key, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue;
    const iconPath = value.iconPath;
    if (typeof iconPath !== 'string' || !iconPath) continue;

    // 清单里的相对路径以 ./ 开头是 VS Code 惯例，先剥掉再拼接，避免出现 "//"。
    const normalized = iconPath.replace(/^\.\//, '');
    const url = toIconUrl(location.id, normalized);
    if (!url) {
      console.error('[icon-theme] 图标路径不安全，已丢弃:', location.id, iconPath);
      continue;
    }
    result[key] = { url };
  }
  return result;
}

/** 通用映射表：只保留「值确实指向某条定义」的条目，其余视为脏数据。 */
function normalizeMapping(raw: unknown, definitions: Record<string, { url: string }>): Record<string, string> {
  const result: Record<string, string> = {};
  if (!isRecord(raw)) return result;

  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' && value in definitions) result[key] = value;
  }
  return result;
}

/** 扩展名表：键统一转小写，让清单作者不必操心大小写（.TS 与 .ts 应命中同一项）。 */
function normalizeExtensions(raw: unknown, definitions: Record<string, { url: string }>): Record<string, string> {
  const mapped = normalizeMapping(raw, definitions);
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(mapped)) {
    // 清单里有人写 ".ts" 也有人写 "ts"，统一去掉前导点，与解析侧取的扩展名对齐。
    result[key.replace(/^\./, '').toLowerCase()] = value;
  }
  return result;
}

/** 默认图标键：必须是已存在的定义键，否则当作没写。 */
function pickDefinitionKey(raw: unknown, definitions: Record<string, { url: string }>): string | undefined {
  return typeof raw === 'string' && raw in definitions ? raw : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 主题目录名即 id；内置主题的默认 id 由常量给出，加载器不硬编码任何具体名字。 */
export function isDefaultIconTheme(id: string): boolean {
  return id === DEFAULT_ICON_THEME_ID;
}
