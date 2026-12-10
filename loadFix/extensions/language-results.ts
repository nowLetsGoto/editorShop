import type {
  ExtensionCodeLens,
  ExtensionCompletionItem,
  ExtensionDecorationOptions,
  ExtensionDecorationRange,
  ExtensionDiagnostic,
  ExtensionHover,
  ExtensionLocation
} from '../../shared/protocol';

// 扩展返回的对象可能是字符串、MarkdownString、Range/Location 或它们的数组。
// 这里只做「收窄成纯数据」这一件事，宿主和渲染层都不再各写一遍判空。

export function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value.slice(0, 20_000);
  if (value && typeof value === 'object' && typeof (value as { value?: unknown }).value === 'string') {
    return ((value as { value: string }).value).slice(0, 20_000);
  }
  return undefined;
}

/** Hover.contents 允许 MarkedString、MarkdownString 或它们的数组。 */
export function hoverText(contents: unknown): string | undefined {
  const list = Array.isArray(contents) ? contents : [contents];
  const parts: string[] = [];
  for (const item of list) {
    const text = textOf(item);
    if (text) parts.push(text);
  }
  return parts.length > 0 ? parts.join('\n\n') : undefined;
}

export function rangeOf(value: unknown): ExtensionHover['range'] {
  if (!value || typeof value !== 'object') return undefined;
  const range = value as { start?: unknown; end?: unknown };
  const start = pointOf(range.start);
  const end = pointOf(range.end);
  if (!start || !end) return undefined;
  return {
    startLine: start.line + 1,
    startColumn: start.character + 1,
    endLine: end.line + 1,
    endColumn: end.character + 1
  };
}

export function uriOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value.slice(0, 2048);
  if (value && typeof value === 'object') {
    const uri = value as { toString?: () => string };
    if (typeof uri.toString === 'function') return uri.toString().slice(0, 2048);
  }
  return undefined;
}

export function normalizeCompletions(items: unknown): ExtensionCompletionItem[] {
  if (!Array.isArray(items)) return [];
  const result: ExtensionCompletionItem[] = [];
  for (const item of items.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const value = item as {
      label?: unknown;
      kind?: unknown;
      detail?: unknown;
      documentation?: unknown;
      insertText?: unknown;
    };
    const label = typeof value.label === 'string'
      ? value.label
      : textOf((value.label as { label?: unknown } | undefined)?.label);
    if (!label) continue;
    result.push({
      label: label.slice(0, 500),
      kind: typeof value.kind === 'number' ? value.kind : undefined,
      detail: textOf(value.detail),
      documentation: textOf(value.documentation),
      insertText: textOf(value.insertText)
    });
  }
  return result;
}

export function normalizeHover(value: unknown): ExtensionHover | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const hover = value as { contents?: unknown; range?: unknown };
  const contents = hoverText(hover.contents);
  if (!contents) return undefined;
  return { contents, range: rangeOf(hover.range) };
}

export function normalizeDefinitions(value: unknown): ExtensionLocation[] {
  const list = Array.isArray(value) ? value : [value];
  const result: ExtensionLocation[] = [];
  for (const item of list.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const location = item as { uri?: unknown; range?: unknown; targetUri?: unknown; targetRange?: unknown };
    const uri = uriOf(location.uri ?? location.targetUri);
    const range = rangeOf(location.range ?? location.targetRange);
    if (!uri || !range) continue;
    result.push({ uri, line: range.startLine, column: range.startColumn });
  }
  return result;
}

function pointOf(value: unknown): { line: number; character: number } | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const point = value as { line?: unknown; character?: unknown };
  if (typeof point.line !== 'number' || typeof point.character !== 'number') return undefined;
  return { line: point.line, character: point.character };
}

const SEVERITIES: ExtensionDiagnostic['severity'][] = ['error', 'warning', 'info', 'hint'];

export function normalizeDiagnostics(value: unknown): ExtensionDiagnostic[] {
  if (!Array.isArray(value)) return [];
  const result: ExtensionDiagnostic[] = [];
  for (const item of value.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const diagnostic = item as { range?: unknown; message?: unknown; severity?: unknown };
    const range = rangeOf(diagnostic.range);
    if (!range || typeof diagnostic.message !== 'string') continue;
    const severity = typeof diagnostic.severity === 'number' ? SEVERITIES[diagnostic.severity] : undefined;
    result.push({
      line: range.startLine,
      column: range.startColumn,
      endLine: range.endLine,
      endColumn: range.endColumn,
      message: diagnostic.message.slice(0, 2000),
      severity: severity ?? 'error'
    });
  }
  return result;
}

export function normalizeCodeLenses(value: unknown): ExtensionCodeLens[] {
  if (!value || typeof value !== 'object') return [];
  const lenses = (value as { lenses?: unknown }).lenses;
  if (!Array.isArray(lenses)) return [];
  const result: ExtensionCodeLens[] = [];
  for (const item of lenses.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const lens = item as { range?: unknown; command?: { command?: unknown; title?: unknown } };
    const range = rangeOf(lens.range);
    const command = typeof lens.command?.command === 'string' ? lens.command.command : undefined;
    const title = typeof lens.command?.title === 'string' ? lens.command.title : undefined;
    if (!range || !command || !title) continue;
    result.push({
      line: range.startLine,
      column: range.startColumn,
      endLine: range.endLine,
      endColumn: range.endColumn,
      command,
      title: title.slice(0, 200)
    });
  }
  return result;
}

/** 装饰类型只保留 Monaco 能直接消费的字段，未知字段一律丢弃。 */
export function normalizeDecorationOptions(value: unknown): ExtensionDecorationOptions {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    backgroundColor: textOf(source.backgroundColor),
    color: textOf(source.color),
    border: textOf(source.border),
    borderColor: textOf(source.borderColor),
    isWholeLine: source.isWholeLine === true,
    overviewRulerColor: textOf(source.overviewRulerColor),
    before: decorationContent(source.before),
    after: decorationContent(source.after)
  };
}

export function normalizeDecorationRanges(value: unknown): ExtensionDecorationRange[] {
  if (!Array.isArray(value)) return [];
  const ranges: ExtensionDecorationRange[] = [];
  for (const item of value.slice(0, 1000)) {
    const range = rangeOf(item);
    if (!range) continue;
    ranges.push({
      line: range.startLine,
      column: range.startColumn,
      endLine: range.endLine,
      endColumn: range.endColumn
    });
  }
  return ranges;
}

function decorationContent(value: unknown): { contentText: string; color?: string; margin?: string } | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const item = value as { contentText?: unknown; color?: unknown; margin?: unknown };
  if (typeof item.contentText !== 'string') return undefined;
  return {
    contentText: item.contentText.slice(0, 500),
    color: textOf(item.color),
    margin: textOf(item.margin)
  };
}
