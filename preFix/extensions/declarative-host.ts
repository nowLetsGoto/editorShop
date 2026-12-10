import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import 'monaco-editor/esm/vs/editor/contrib/suggest/browser/suggestController.js';
import type { DeclarativeBundle, DeclarativeLanguage, DeclarativeTheme } from '../../shared/protocol';
import { parseJsonc } from './jsonc';

// 声明式贡献的落地端：把主进程解包出的资源映射到 Monaco。
// 只在 renderer 做映射，主进程不依赖 Monaco，职责各自单一。
const appliedThemes = new Set<string>();
const appliedLanguages = new Set<string>();
const appliedSnippetLanguages = new Set<string>();
// 扩展带来的文件后缀 → 语言 id；编辑器判断语言时优先查它。
const languageByExtension = new Map<string, string>();

export function applyBundles(bundles: DeclarativeBundle[]): void {
  const registeredThemes: DeclarativeTheme[] = [];
  for (const bundle of bundles) {
    for (const theme of bundle.themes) {
      if (applyTheme(theme)) registeredThemes.push(theme);
    }
    for (const language of bundle.languages) applyLanguage(language);
    for (const snippets of bundle.snippets) applySnippets(snippets.language, snippets.json);
  }
  // 主题是全局的：全部注册，但只应用一个主主题。否则多主题扩展（One Dark Pro 有 5 个）
  // 每个都 setTheme，最后注册的 Night Flat 会盖掉用户要看的主色调。
  const primary = pickPrimaryTheme(registeredThemes);
  if (primary && appliedThemes.has(primary.id)) monaco.editor.setTheme(primary.id);
}

export function resolveLanguage(uri: string): string | undefined {
  const extension = uri.split('.').pop()?.toLowerCase();
  return extension ? languageByExtension.get(extension) : undefined;
}

/**
 * 动态主题：扩展在运行时改写了主题文件后，用最新 JSON 重新 defineTheme 并立即应用。
 * defineTheme 允许同名覆盖，但要先清掉本地登记才会真正重新注册。
 */
export function refreshThemes(themes: DeclarativeTheme[]): void {
  const usable: DeclarativeTheme[] = [];
  for (const theme of themes) {
    appliedThemes.delete(theme.id);
    if (applyTheme(theme)) usable.push(theme);
  }
  const primary = pickPrimaryTheme(usable);
  if (primary) monaco.editor.setTheme(primary.id);
}

/** 注册单个主题，返回它是否可被 setTheme 使用；失败只记日志，不影响其它贡献与启动。 */
function applyTheme(theme: DeclarativeTheme): boolean {
  if (appliedThemes.has(theme.id)) return true;
  try {
    const parsed = parseJsonc<{ colors?: Record<string, string>; tokenColors?: ThemeToken[] }>(theme.json);
    monaco.editor.defineTheme(theme.id, {
      base: theme.uiTheme === 'vs' ? 'vs' : 'vs-dark',
      inherit: true,
      rules: toRules(parsed.tokenColors),
      colors: toEditorColors(parsed.colors)
    });
    appliedThemes.add(theme.id);
    return true;
  } catch (error) {
    // 原来这里 catch {} 把 Illegal theme name 之类的错误静默吞掉，整套主题无声失效。
    // 至少把失败原因写到控制台，避免同类问题再次无从排查。
    console.error(`[extensions] 主题「${theme.label}」(${theme.id}) 注册失败`, error);
    return false;
  }
}

// 变体关键词：带这些词的标签（One Dark Pro Darker / Night Flat ...）不算主主题。
const THEME_VARIANT = /\b(?:flat|darker|mix|night|vivid|italic)\b/i;

/**
 * 挑一个主主题：标签是其它变体标签前缀、且自身不含变体词的那个
 * （「One Dark Pro」是「One Dark Pro Darker」的前缀）；找不到就取第一个。
 * 保持不变的兜底语义，不引入扩展配置驱动或主题选择器。
 */
export function pickPrimaryTheme(themes: readonly DeclarativeTheme[]): DeclarativeTheme | undefined {
  if (themes.length === 0) return undefined;
  const main = themes.find((theme) => {
    const label = theme.label.trim().toLowerCase();
    if (label.length === 0 || THEME_VARIANT.test(label)) return false;
    return themes.some((other) =>
      other !== theme && other.label.trim().toLowerCase().startsWith(`${label} `)
    );
  });
  return main ?? themes[0];
}

interface ThemeToken {
  scope?: string | string[];
  settings?: { foreground?: string; fontStyle?: string };
}

/** 纯映射：TextMate tokenColors → Monaco rules，抽出来便于单测。 */
export function toRules(tokens: ThemeToken[] | undefined): monaco.editor.ITokenThemeRule[] {
  if (!Array.isArray(tokens)) return [];
  const rules: monaco.editor.ITokenThemeRule[] = [];
  for (const token of tokens) {
    const color = token.settings?.foreground?.replace('#', '');
    if (!color || !/^[0-9a-fA-F]{6,8}$/.test(color)) continue;
    const rawScopes = Array.isArray(token.scope) ? token.scope : token.scope ? [token.scope] : [''];
    // TextMate 的 scope 常写成 "comment, punctuation.definition.comment"：
    // 整串当成一个 token 谁也匹配不上（注释会回落成默认绿），必须按逗号拆开各生成一条 rule。
    const scopes = rawScopes
      .flatMap((scope) => String(scope).split(','))
      .map((scope) => scope.trim())
      .filter((scope) => scope.length > 0);
    for (const scope of scopes.length > 0 ? scopes : ['']) {
      rules.push({ token: scope, foreground: color, fontStyle: token.settings?.fontStyle });
    }
  }
  return rules;
}

// 只透传编辑器自身颜色，工作台配色交给应用自己的主题系统。
function toEditorColors(colors: Record<string, string> | undefined): Record<string, string> {
  const output: Record<string, string> = {};
  for (const [key, value] of Object.entries(colors ?? {})) {
    if (key.startsWith('editor.') && typeof value === 'string') output[key] = value;
  }
  return output;
}

function applyLanguage(language: DeclarativeLanguage): void {
  for (const extension of language.extensions) {
    languageByExtension.set(extension.replace(/^\./, '').toLowerCase(), language.id);
  }
  if (appliedLanguages.has(language.id)) return;

  monaco.languages.register({ id: language.id, extensions: language.extensions });
  if (language.configuration) {
    try {
      monaco.languages.setLanguageConfiguration(language.id, parseJsonc(language.configuration));
    } catch {
      // 配置不合法时仍保留语言注册，只是没有注释/括号规则。
    }
  }
  appliedLanguages.add(language.id);
}

interface SnippetFile {
  [name: string]: { prefix?: string | string[]; body?: string | string[]; description?: string };
}

function applySnippets(language: string, json: string): void {
  if (appliedSnippetLanguages.has(language)) return;
  let snippets: SnippetFile;
  try {
    snippets = parseJsonc<SnippetFile>(json);
  } catch {
    return;
  }

  const items: monaco.languages.CompletionItem[] = [];
  for (const [name, snippet] of Object.entries(snippets)) {
    const body = Array.isArray(snippet.body) ? snippet.body.join('\n') : snippet.body;
    if (!body) continue;
    const prefixes = Array.isArray(snippet.prefix) ? snippet.prefix : snippet.prefix ? [snippet.prefix] : [name];
    for (const prefix of prefixes) {
      items.push({
        label: prefix,
        detail: snippet.description ?? name,
        insertText: body,
        kind: monaco.languages.CompletionItemKind.Snippet,
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        // 真实范围在 provider 里按光标位置补全。
        range: new monaco.Range(1, 1, 1, 1)
      });
    }
  }
  if (items.length === 0) return;

  monaco.languages.registerCompletionItemProvider(language, {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
      return { suggestions: items.map((item) => ({ ...item, range })) };
    }
  });
  appliedSnippetLanguages.add(language);
}
