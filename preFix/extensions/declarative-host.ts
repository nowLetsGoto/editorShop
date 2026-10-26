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
  for (const bundle of bundles) {
    for (const theme of bundle.themes) applyTheme(theme);
    for (const language of bundle.languages) applyLanguage(language);
    for (const snippets of bundle.snippets) applySnippets(snippets.language, snippets.json);
  }
}

export function resolveLanguage(uri: string): string | undefined {
  const extension = uri.split('.').pop()?.toLowerCase();
  return extension ? languageByExtension.get(extension) : undefined;
}

function applyTheme(theme: DeclarativeTheme): void {
  if (appliedThemes.has(theme.id)) return;
  try {
    const parsed = parseJsonc<{ colors?: Record<string, string>; tokenColors?: ThemeToken[] }>(theme.json);
    monaco.editor.defineTheme(theme.id, {
      base: theme.uiTheme === 'vs' ? 'vs' : 'vs-dark',
      inherit: true,
      rules: toRules(parsed.tokenColors),
      colors: toEditorColors(parsed.colors)
    });
    appliedThemes.add(theme.id);
    // 装完立刻生效：主题是最直观的「插件能用」信号。
    monaco.editor.setTheme(theme.id);
  } catch {
    // 单个主题格式不合法不影响其它贡献与编辑器启动。
  }
}

interface ThemeToken {
  scope?: string | string[];
  settings?: { foreground?: string; fontStyle?: string };
}

function toRules(tokens: ThemeToken[] | undefined): monaco.editor.ITokenThemeRule[] {
  if (!Array.isArray(tokens)) return [];
  const rules: monaco.editor.ITokenThemeRule[] = [];
  for (const token of tokens) {
    const color = token.settings?.foreground?.replace('#', '');
    if (!color || !/^[0-9a-fA-F]{6,8}$/.test(color)) continue;
    const scopes = Array.isArray(token.scope) ? token.scope : token.scope ? [token.scope] : [''];
    for (const scope of scopes) {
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
