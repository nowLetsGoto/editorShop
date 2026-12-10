// VS Code 的 when 子句有完整语法；这里实现扩展清单里实际会用到的那部分：
//   `key == value` / `!=` / `=~`（正则）/ `>` `>=` `<` `<=`
//   `key in a,b` / `key not in a,b`
//   `!expr` / `&&` / `||` / 括号 / true / false
// 未知键按 undefined 处理、语法错误按「已解析部分」返回——扩展清单不该让编辑器崩。

export type WhenContext = Record<string, unknown>;

/** 平台标志：扩展常用 isMac/isWindows/isLinux 判断菜单与快捷键。 */
export function platformContext(): Record<string, boolean> {
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const isWindows = /Windows/i.test(agent);
  const isMac = /Macintosh|Mac OS X/i.test(agent);
  return {
    isMac,
    isWindows,
    isLinux: !isWindows && !isMac && /Linux/i.test(agent),
    // 本产品没有 Web 版；固定 false，避免扩展误判成浏览器环境。
    isWeb: false
  };
}

export function evaluateWhen(expression: string | undefined, context: WhenContext): boolean {
  if (!expression || expression.trim().length === 0) return true;

  const tokens = tokenize(expression);
  let index = 0;
  const peek = (offset = 0): string | undefined => tokens[index + offset];
  const next = (): string | undefined => tokens[index++];
  const atBoundary = (): boolean => {
    const token = peek();
    return token === undefined || token === ')' || token === '&&' || token === '||';
  };

  const parseOr = (): boolean => {
    let value = parseAnd();
    while (peek() === '||') {
      next();
      const right = parseAnd();
      value = value || right;
    }
    return value;
  };

  const parseAnd = (): boolean => {
    let value = parseUnary();
    while (peek() === '&&') {
      next();
      const right = parseUnary();
      value = value && right;
    }
    return value;
  };

  const parseUnary = (): boolean => {
    if (peek() === '!') {
      next();
      return !parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): boolean => {
    if (peek() === '(') {
      next();
      const value = parseOr();
      if (peek() === ')') next();
      return value;
    }

    const left = next();
    const operator = peek();

    if (operator === '==' || operator === '!=') {
      next();
      const equal = valueOf(left, context) === literalOf(next());
      return operator === '==' ? equal : !equal;
    }
    if (operator === '=~') {
      next();
      return matchesRegex(valueOf(left, context), literalOf(next()));
    }
    if (operator === '>' || operator === '>=' || operator === '<' || operator === '<=') {
      next();
      return compare(valueOf(left, context), operator, literalOf(next()));
    }
    // `in` / `not in`：右侧是逗号分隔的字面量列表。
    const negated = operator === 'not' && peek(1) === 'in';
    if (operator === 'in' || negated) {
      next();
      if (negated) next();
      const values = readList();
      const hit = values.includes(String(valueOf(left, context) ?? ''));
      return negated ? !hit : hit;
    }
    return truthy(valueOf(left, context));
  };

  // 列表读到分隔符为止；逗号只是分隔，不进结果。
  const readList = (): string[] => {
    const values: string[] = [];
    while (!atBoundary()) {
      const token = next();
      if (token && token !== ',') values.push(token.replace(/^['"]|['"]$/g, ''));
    }
    return values;
  };

  return parseOr();
}

function tokenize(expression: string): string[] {
  return expression.match(/\(|\)|&&|\|\||==|!=|=~|>=|<=|>|<|,|!|[^\s()!&|=<>,]+/g) ?? [];
}

function valueOf(token: string | undefined, context: WhenContext): unknown {
  if (token === undefined) return undefined;
  if (token === 'true') return true;
  if (token === 'false') return false;
  if (isQuoted(token)) return token.slice(1, -1);
  return context[token];
}

function literalOf(token: string | undefined): unknown {
  if (token === undefined) return undefined;
  if (token === 'true') return true;
  if (token === 'false') return false;
  return isQuoted(token) ? token.slice(1, -1) : token;
}

function isQuoted(token: string): boolean {
  return (token.startsWith("'") && token.endsWith("'")) || (token.startsWith('"') && token.endsWith('"'));
}

// 正则按不区分大小写匹配，和扩展作者的直觉一致；写错的正则一律视为不匹配。
function matchesRegex(value: unknown, pattern: unknown): boolean {
  if (typeof value !== 'string' || typeof pattern !== 'string') return false;
  try {
    return new RegExp(pattern, 'i').test(value);
  } catch {
    return false;
  }
}

function compare(value: unknown, operator: string, expected: unknown): boolean {
  const left = Number(value);
  const right = Number(expected);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
  if (operator === '>') return left > right;
  if (operator === '>=') return left >= right;
  if (operator === '<') return left < right;
  return left <= right;
}

function truthy(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.length > 0;
  return value !== undefined && value !== null;
}
