// 只实现扩展清单/调用里常见的 glob 子集：`**`、`*`、`?`、`{a,b}`。
// 完整 glob（字符类、extglob、大小写选项）不在这一版范围内，遇到就当普通字符处理。
export function globToRegExp(pattern: string): RegExp {
  let source = '';
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === '*') {
      if (pattern[index + 1] === '*') {
        if (pattern[index + 2] === '/') {
          // `**/` 允许零层目录：`**/*.ts` 也能匹配根目录的 a.ts。
          source += '(?:.*/)?';
          index += 2;
        } else {
          source += '.*';
          index += 1;
        }
      } else {
        source += '[^/]*';
      }
    } else if (char === '?') {
      source += '[^/]';
    } else if (char === '{') {
      const end = pattern.indexOf('}', index);
      if (end > index) {
        const options = pattern.slice(index + 1, end).split(',').map(escapeRegExp);
        source += `(?:${options.join('|')})`;
        index = end;
      } else {
        source += '\\{';
      }
    } else {
      source += escapeRegExp(char);
    }
  }
  return new RegExp(`^${source}$`);
}

export function matchesGlob(path: string, pattern: string): boolean {
  return globToRegExp(pattern).test(path);
}

/** 相对路径统一用 `/`，避免 Windows 分隔符影响匹配。 */
export function toPosixPath(value: string): string {
  return value.split('\\').join('/');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
