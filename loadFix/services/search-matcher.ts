import type { SearchMatch, SearchOptions } from '../../shared/protocol';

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
