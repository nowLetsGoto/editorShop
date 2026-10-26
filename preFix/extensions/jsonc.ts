// VS Code 的主题/配置允许注释与尾逗号，这里做一个最小 JSONC 解析：
// 逐字符扫描以区分字符串内外，避免把主题里的 "//" 误当注释。
export function parseJsonc<T>(source: string): T {
  let output = '';
  let index = 0;
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];

    if (inLineComment) {
      if (char === '\n') {
        inLineComment = false;
        output += char;
      }
      index += 1;
      continue;
    }
    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false;
        index += 2;
        continue;
      }
      index += 1;
      continue;
    }
    if (inString) {
      output += char;
      if (char === '\\') {
        output += next ?? '';
        index += 2;
        continue;
      }
      if (char === '"') inString = false;
      index += 1;
      continue;
    }

    if (char === '"') {
      inString = true;
      output += char;
      index += 1;
      continue;
    }
    if (char === '/' && next === '/') {
      inLineComment = true;
      index += 2;
      continue;
    }
    if (char === '/' && next === '*') {
      inBlockComment = true;
      index += 2;
      continue;
    }

    output += char;
    index += 1;
  }

  // 去掉对象/数组结尾多余的逗号。
  return JSON.parse(output.replace(/,(\s*[}\]])/g, '$1')) as T;
}
