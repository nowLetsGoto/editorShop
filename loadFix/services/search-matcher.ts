import type { ReplaceOptions, SearchMatch, SearchOptions } from '../../shared/protocol';

const PREVIEW_LIMIT = 300;
// 与 JS 的 \w 定义一致，用于字面量模式的全字边界判定。
const WORD_CHARACTER = '[A-Za-z0-9_]';

export function createLineMatcher(options: SearchOptions): (line: string, lineNumber: number) => SearchMatch[] {
  const pattern = compilePattern(options);

  return (line, lineNumber) => {
    const preview = buildPreview(line);
    const matches: SearchMatch[] = [];
    pattern.lastIndex = 0;

    let match = pattern.exec(line);
    while (match !== null) {
      // 零宽匹配（如 ^、a*、(?:)、\b）没有可高亮的文本，逐字符产出还会瞬间淹没结果上限，因此跳过；
      // 但 g 标志下零宽匹配不会推进 lastIndex，必须手动前进，否则原地死循环。
      if (match[0].length === 0) {
        pattern.lastIndex += 1;
      } else {
        matches.push({
          line: lineNumber,
          column: match.index,
          length: match[0].length,
          preview: preview.text,
          previewTruncated: preview.truncated
        });
      }
      match = pattern.exec(line);
    }

    return matches;
  };
}

function compilePattern(options: SearchOptions): RegExp {
  const { query, matchCase, matchWholeWord, useRegex } = options;
  if (query.length === 0) throw new Error('搜索关键字不能为空');

  const flags = matchCase ? 'g' : 'gi';

  if (!useRegex) {
    const escaped = escapeRegExp(query);
    const body = matchWholeWord
      ? `(?<!${WORD_CHARACTER})${escaped}(?!${WORD_CHARACTER})`
      : escaped;
    return new RegExp(body, flags);
  }

  // 正则模式沿用 \b 表达全字；用 (?:…) 包裹，避免用户输入里的 | 把边界拆散成 \ba|b\b。
  const body = matchWholeWord ? `\\b(?:${query})\\b` : query;
  try {
    return new RegExp(body, flags);
  } catch (error) {
    throw new Error(`正则表达式无效：${error instanceof Error ? error.message : String(error)}`);
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPreview(line: string): { text: string; truncated: boolean } {
  return line.length > PREVIEW_LIMIT
    ? { text: `${line.slice(0, PREVIEW_LIMIT)}…`, truncated: true }
    : { text: line, truncated: false };
}

/**
 * 在一行内做替换，与 createLineMatcher 共用同一份 compilePattern，
 * 保证「搜到的」与「换掉的」永远是同一批区间（两套正则必然漂移）。
 *
 * 语义差异是刻意的：
 * - 字面量模式原样写入 replacement（$1 不当反向引用，符合用户直觉）；
 * - 正则模式支持 $& / $1 / $$ 反向引用。
 * 零宽匹配（^、a*、\b）在搜索里被跳过，这里同样跳过，
 * 否则 a* 会把空串插到每个字符之间。
 */
export function replaceInLine(line: string, options: ReplaceOptions): { text: string; count: number } {
  if (options.query.length === 0) return { text: line, count: 0 };

  const pattern = compilePattern(options);
  let count = 0;
  const replaced = line.replace(pattern, (...args: unknown[]) => {
    const matched = args[0] as string;
    // 零宽命中：不计数、不改写，返回原串让引擎自行前进（不会死循环）。
    if (matched.length === 0) return matched;
    count += 1;
    if (!options.useRegex) return options.replacement;
    return expandReferences(options.replacement, matched, args.slice(1, -2));
  });

  return { text: count === 0 ? line : replaced, count };
}

/**
 * 展开 $& / $1 / $$。不用 String.replace 的字符串形式，
 * 是因为它无法同时满足「零宽跳过」与「精确计数」；这里手动展开，语义对齐 JS 规范。
 */
function expandReferences(replacement: string, matched: string, groups: unknown[]): string {
  return replacement.replace(/\$(\$|&|\d{1,2})/g, (token, reference: string) => {
    if (reference === '$') return '$';
    if (reference === '&') return matched;
    const index = Number.parseInt(reference, 10);
    if (index === 0) return matched;
    const captured = groups[index - 1];
    return typeof captured === 'string' ? captured : token;
  });
}
