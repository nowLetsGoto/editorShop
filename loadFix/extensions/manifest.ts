// 插件声明里「不需要执行代码就能生效」的部分：主题、代码片段、语言配置。
// 这里只做读取与路径收窄，具体映射成 Monaco 结构交给 renderer。
import type { DeclarativeBundle, DeclarativeLanguage, DeclarativeSnippets, DeclarativeTheme } from '../../shared/protocol';
import { safeRelativePath, type ZipEntry } from './zip';

interface ManifestContributes {
  themes?: Array<{ label?: unknown; uiTheme?: unknown; path?: unknown }>;
  snippets?: Array<{ language?: unknown; path?: unknown }>;
  languages?: Array<{ id?: unknown; extensions?: unknown; configuration?: unknown }>;
}

export function readDeclarativeBundle(id: string, entries: ZipEntry[]): DeclarativeBundle {
  const files = new Map(entries.map((entry) => [entry.name, entry.data]));
  const manifestRaw = files.get('extension/package.json');
  if (!manifestRaw) throw new Error('扩展包缺少 package.json');

  let manifest: { main?: unknown; browser?: unknown; contributes?: ManifestContributes };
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
      id: `${id}.theme.${index}`,
      label: typeof theme.label === 'string' ? theme.label : `主题 ${index + 1}`,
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
    mainEntry: typeof manifest.main === 'string' ? manifest.main.replace(/^\.\//, '') : undefined
  };
}
