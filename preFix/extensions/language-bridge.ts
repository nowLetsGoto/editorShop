import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
// 语言 provider 在模块加载期就会触达 monaco 服务集合，CodeLens 的服务注册必须更早。
import '../editor/monaco-services';
import { editorAPI } from '../api/editor-api';

// 渲染层的语言桥：Monaco 的 provider 只做「转发 + 映射」，
// 真正的能力来自扩展宿主，避免把语言逻辑复制一份到编辑器里。
const registered = new Set<string>();

export function ensureLanguageProviders(languageId: string): void {
  if (!languageId || registered.has(languageId)) return;
  registered.add(languageId);

  monaco.languages.registerCompletionItemProvider(languageId, {
    triggerCharacters: ['.'],
    provideCompletionItems: async (model, position) => {
      const result = await request('completion', model, position);
      if (!result) return { suggestions: [] };
      const word = model.getWordUntilPosition(position);
      const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
      return {
        suggestions: result.completions.map((item) => ({
          label: item.label,
          kind: (item.kind ?? monaco.languages.CompletionItemKind.Text) as monaco.languages.CompletionItemKind,
          detail: item.detail,
          documentation: item.documentation,
          insertText: item.insertText ?? item.label,
          range
        }))
      };
    }
  });

  monaco.languages.registerHoverProvider(languageId, {
    provideHover: async (model, position) => {
      const result = await request('hover', model, position);
      if (!result?.hover) return null;
      const range = result.hover.range;
      return {
        contents: [{ value: result.hover.contents }],
        range: range
          ? new monaco.Range(range.startLine, range.startColumn, range.endLine, range.endColumn)
          : undefined
      };
    }
  });

  monaco.languages.registerDefinitionProvider(languageId, {
    provideDefinition: async (model, position) => {
      const result = await request('definition', model, position);
      if (!result || result.definitions.length === 0) return null;
      return result.definitions.map((location) => ({
        uri: monaco.Uri.parse(location.uri),
        range: new monaco.Range(location.line, location.column, location.line, location.column)
      }));
    }
  });

  ensureCodeLensProvider(languageId);
  ensureFormattingProvider(languageId);
}

const formattingLanguages = new Set<string>();

// 格式化走 Monaco 的 format action：扩展提供编辑，应用与撤销由编辑器负责。
function ensureFormattingProvider(languageId: string): void {
  if (formattingLanguages.has(languageId)) return;
  formattingLanguages.add(languageId);

  monaco.languages.registerDocumentFormattingEditProvider(languageId, {
    provideDocumentFormattingEdits: async (model, options) => {
      const edits = await editorAPI
        .formatDocument({
          languageId,
          uri: model.uri.toString(),
          text: model.getValue(),
          tabSize: options.tabSize,
          insertSpaces: options.insertSpaces
        })
        .catch(() => []);
      return (edits ?? []).map((edit) => ({
        range: new monaco.Range(edit.line, edit.column, edit.endLine, edit.endColumn),
        text: edit.newText
      }));
    }
  });
}

const codeLensLanguages = new Set<string>();
const registeredCommands = new Set<string>();

function ensureCodeLensProvider(languageId: string): void {
  if (codeLensLanguages.has(languageId)) return;
  codeLensLanguages.add(languageId);

  monaco.languages.registerCodeLensProvider(languageId, {
    // 契约是 { lenses }（与 VS Code 的 CodeLensList 一致）；
    // 但桥接失败时可能拿到 undefined，必须先兜底再遍历。
    provideCodeLenses: async (model) => {
      const lenses = await editorAPI
        .requestCodeLens({ languageId, uri: model.uri.toString(), text: model.getValue() })
        .catch(() => []);
      return {
        lenses: (lenses ?? []).map((lens) => {
          // Monaco 只会按 id 执行命令，所以每个扩展命令都要在编辑器命令表里登记一次。
          if (!registeredCommands.has(lens.command)) {
            registeredCommands.add(lens.command);
            monaco.editor.registerCommand(lens.command, () => {
              void editorAPI.runExtensionCommand(lens.command).catch(() => undefined);
            });
          }
          return {
            range: new monaco.Range(lens.line, lens.column, lens.endLine, lens.endColumn),
            command: { id: lens.command, title: lens.title }
          };
        }),
        dispose: () => undefined
      };
    }
  });
}

async function request(
  kind: 'completion' | 'hover' | 'definition',
  model: monaco.editor.ITextModel,
  position: monaco.Position
) {
  try {
    return await editorAPI.requestLanguage({
      kind,
      languageId: model.getLanguageId(),
      uri: model.uri.toString(),
      text: model.getValue(),
      position: { line: position.lineNumber, column: position.column }
    });
  } catch {
    // 语言请求失败只让本次补全/悬停为空，不能把编辑器交互打断。
    return undefined;
  }
}
