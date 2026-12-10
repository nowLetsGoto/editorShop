// 插件声明里「不需要执行代码就能生效」的部分：主题、代码片段、语言配置。
// 这里只做读取与路径收窄，具体映射成 Monaco 结构交给 renderer。
import type {
  DeclarativeBundle,
  DeclarativeLanguage,
  DeclarativeSnippets,
  DeclarativeTheme,
  ExtensionCommandContribution,
  ExtensionConfigurationProperty,
  ExtensionKeybinding,
  ExtensionMenuContribution,
  ExtensionView,
  ExtensionViewContainer
} from '../../shared/protocol';
import { safeRelativePath, type ZipEntry } from './zip';

interface ManifestContributes {
  themes?: Array<{ label?: unknown; uiTheme?: unknown; path?: unknown }>;
  snippets?: Array<{ language?: unknown; path?: unknown }>;
  languages?: Array<{ id?: unknown; extensions?: unknown; configuration?: unknown }>;
  commands?: Array<{ command?: unknown; title?: unknown }>;
  keybindings?: Array<{ command?: unknown; key?: unknown; mac?: unknown }>;
  menus?: Record<string, Array<{ command?: unknown; when?: unknown }>>;
  viewsContainers?: { activitybar?: Array<{ id?: unknown; title?: unknown }> };
  views?: Record<string, Array<{ id?: unknown; name?: unknown }>>;
  configuration?: ManifestConfiguration | ManifestConfiguration[];
}

interface ManifestConfiguration {
  properties?: Record<string, { type?: unknown; default?: unknown; description?: unknown; enum?: unknown }>;
}

/**
 * Monaco 的 defineTheme 只接受 /^[a-z0-9-]+$/i 的主题名，而扩展 id 形如
 * `publisher.name`（含点号）：直接拼上 `.theme.0` 会抛 Illegal theme name。
 * 这里把非字母数字与连字符的字符换成连字符，并保留 index 保证同扩展多主题仍唯一。
 */
export function themeId(extensionId: string, index: number): string {
  const scope = extensionId.replace(/[^A-Za-z0-9-]/g, '-').replace(/^-+|-+$/g, '');
  return `${scope || 'extension'}-theme-${index}`;
}

export function readDeclarativeBundle(id: string, entries: ZipEntry[]): DeclarativeBundle {
  const files = new Map(entries.map((entry) => [entry.name, entry.data]));
  // NLS 占位符（%key%）必须在这里解析：扩展详情页、命令面板拿到的都是这份清单。
  const nls = readNls(files);
  const manifestRaw = files.get('extension/package.json');
  if (!manifestRaw) throw new Error('扩展包缺少 package.json');

  let manifest: {
    main?: unknown;
    browser?: unknown;
    activationEvents?: unknown;
    contributes?: ManifestContributes;
    extensionDependencies?: unknown;
    extensionPack?: unknown;
  };
  try {
    manifest = JSON.parse(manifestRaw.toString('utf8'));
  } catch {
    throw new Error('扩展清单不是合法 JSON');
  }

  const contributes = manifest.contributes ?? {};
  const read = (relative: unknown): string | undefined => {
    if (typeof relative !== 'string') return undefined;
    const normalized = safeRelativePath(relative.replace(/^\.\//, 'extension/'));
    if (!normalized) return undefined;
    return files.get(normalized)?.toString('utf8');
  };

  const themes: DeclarativeTheme[] = [];
  for (const [index, theme] of (contributes.themes ?? []).entries()) {
    const json = read(theme.path);
    if (!json) continue;
    const uiTheme = theme.uiTheme === 'vs' || theme.uiTheme === 'hc-black' ? theme.uiTheme : 'vs-dark';
    themes.push({
      id: themeId(id, index),
      label: resolveNls(theme.label, nls) ?? `主题 ${index + 1}`,
      uiTheme,
      json
    });
  }

  const snippets: DeclarativeSnippets[] = [];
  for (const snippet of contributes.snippets ?? []) {
    const json = read(snippet.path);
    if (!json || typeof snippet.language !== 'string') continue;
    snippets.push({ language: snippet.language, json });
  }

  const languages: DeclarativeLanguage[] = [];
  for (const language of contributes.languages ?? []) {
    if (typeof language.id !== 'string') continue;
    const extensions = Array.isArray(language.extensions)
      ? language.extensions.filter((item): item is string => typeof item === 'string' && /^\.[\w.+-]{1,20}$/.test(item))
      : [];
    languages.push({
      id: language.id.slice(0, 50),
      extensions,
      configuration: read(language.configuration)
    });
  }

  return {
    id,
    themes,
    snippets,
    languages,
    executable: typeof manifest.main === 'string' || typeof manifest.browser === 'string',
    // 入口必须是包内相对路径：宿主会拿它拼绝对路径 require，不能接受绝对路径或上跳。
    mainEntry: typeof manifest.main === 'string' ? safeRelativePath(manifest.main.replace(/^\.\//, '')) : undefined,
    activationEvents: readActivationEvents(manifest.activationEvents),
    commands: readCommands(contributes.commands, nls),
    keybindings: readKeybindings(contributes.keybindings),
    menus: readMenus(contributes.menus),
    configuration: readConfiguration(contributes.configuration, nls),
    dependencies: readExtensionIds(manifest.extensionDependencies),
    extensionPack: readExtensionIds(manifest.extensionPack),
    ...readViews(contributes, nls)
  };
}

function readActivationEvents(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 200)
    .slice(0, 100);
}

function readCommands(
  value: ManifestContributes['commands'],
  nls: Record<string, string>
): ExtensionCommandContribution[] {
  const commands: ExtensionCommandContribution[] = [];
  for (const item of value ?? []) {
    if (typeof item.command !== 'string' || item.command.length === 0) continue;
    commands.push({
      command: item.command.slice(0, 200),
      title: resolveNls(item.title, nls)?.slice(0, 200) ?? item.command
    });
  }
  return commands.slice(0, 200);
}

function readKeybindings(value: ManifestContributes['keybindings']): ExtensionKeybinding[] {
  const bindings: ExtensionKeybinding[] = [];
  for (const item of value ?? []) {
    if (typeof item.command !== 'string' || typeof item.key !== 'string') continue;
    bindings.push({
      command: item.command.slice(0, 200),
      key: item.key.slice(0, 100),
      mac: typeof item.mac === 'string' ? item.mac.slice(0, 100) : undefined
    });
  }
  return bindings.slice(0, 200);
}

// 只保留我们真正渲染的两类菜单；其余（editor/context 等）暂时丢弃，避免声明了却不生效。
const SUPPORTED_MENUS: ExtensionMenuContribution['menu'][] = [
  'commandPalette',
  'view/title',
  'editor/context',
  'explorer/context'
];

function readMenus(menus: ManifestContributes['menus']): ExtensionMenuContribution[] {
  const result: ExtensionMenuContribution[] = [];
  for (const menu of SUPPORTED_MENUS) {
    for (const item of menus?.[menu] ?? []) {
      if (typeof item.command !== 'string' || item.command.length === 0) continue;
      result.push({
        menu,
        command: item.command.slice(0, 200),
        when: typeof item.when === 'string' ? item.when.slice(0, 300) : undefined
      });
    }
  }
  return result.slice(0, 300);
}

// 依赖只接受 `publisher.name` 形式的标识，其它一律丢弃（避免把 URL 当扩展 id）。
function readExtensionIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string' && /^[\w-]+\.[\w-]+$/.test(item)) ids.add(item.toLowerCase());
  }
  return [...ids].slice(0, 50);
}

// 配置块允许对象或数组；只保留键名合法、带默认值的项，便于宿主直接解析。
function readConfiguration(
  value: ManifestContributes['configuration'],
  nls: Record<string, string>
): ExtensionConfigurationProperty[] {
  const blocks = Array.isArray(value) ? value : value ? [value] : [];
  const properties: ExtensionConfigurationProperty[] = [];
  for (const block of blocks) {
    if (!block?.properties || typeof block.properties !== 'object') continue;
    for (const [key, schema] of Object.entries(block.properties)) {
      if (!/^[\w.-]{1,200}$/.test(key)) continue;
      properties.push({
        key,
        type: typeof schema?.type === 'string' ? schema.type.slice(0, 40) : 'string',
        default: schema?.default,
        description: resolveNls(schema?.description, nls)?.slice(0, 500),
        enum: readEnum(schema?.enum)
      });
    }
  }
  return properties.slice(0, 500);
}

// 枚举只保留字符串项：界面把它渲染成下拉框，写入校验也按字符串比较，
// 数字/布尔项混进来只会让两处规则各说各话。空枚举视同没有枚举。
function readEnum(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 200)
    .slice(0, 50);
  return items.length > 0 ? items : undefined;
}

// 活动栏容器 + 容器里的视图。视图的 key 就是容器 id，缺容器的视图直接丢弃。
function readViews(contributes: ManifestContributes, nls: Record<string, string>): {
  viewContainers: ExtensionViewContainer[];
  views: ExtensionView[];
} {
  const viewContainers: ExtensionViewContainer[] = [];
  for (const item of contributes.viewsContainers?.activitybar ?? []) {
    if (typeof item.id !== 'string' || item.id.length === 0) continue;
    viewContainers.push({
      id: item.id.slice(0, 100),
      title: resolveNls(item.title, nls)?.slice(0, 100) ?? item.id
    });
  }

  const known = new Set(viewContainers.map((container) => container.id));
  const views: ExtensionView[] = [];
  for (const [containerId, list] of Object.entries(contributes.views ?? {})) {
    if (!known.has(containerId) || !Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item.id !== 'string' || item.id.length === 0) continue;
      views.push({
        id: item.id.slice(0, 100),
        containerId,
        name: resolveNls(item.name, nls)?.slice(0, 100) ?? item.id
      });
    }
  }
  return { viewContainers, views };
}

/** 解析 package.nls*.json；单个文件损坏不影响其它键。 */
export function parseNls(raw: string): Record<string, string> {
  const nls: Record<string, string> = {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string') nls[key] = value;
    }
  } catch {
    // 忽略：调用方会退回占位符里的 key。
  }
  return nls;
}

/** 默认 NLS 先读，zh-CN 覆盖；找不到的语言键保持英文默认。 */
export function readNls(files: Map<string, Buffer>): Record<string, string> {
  const nls: Record<string, string> = {};
  for (const name of ['extension/package.nls.json', 'extension/package.nls.zh-CN.json', 'extension/package.nls.zh-cn.json']) {
    const raw = files.get(name);
    if (raw) Object.assign(nls, parseNls(raw.toString('utf8')));
  }
  return nls;
}

/** %key% → NLS 文案；缺 key 时去掉百分号显示 key，避免界面上出现原始占位符。 */
export function resolveNls(value: unknown, nls: Record<string, string>): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^%(.+)%$/.exec(value);
  return match ? nls[match[1]] ?? match[1] : value;
}
