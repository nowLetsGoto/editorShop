// 调试数据模型的纯函数层：路径换算、断点增删、DAP 响应解析。
// 这里不碰 React、不碰 IPC，全部是可直接单测的纯函数，hook 只负责把它们串起来。

/** 一帧调用栈；line / column 是 DAP 的 1 基坐标。 */
export interface DebugFrame {
  id: number;
  name: string;
  sourcePath: string;
  line: number;
  column: number;
}

/** 一个变量；variablesReference > 0 表示还能展开子级（本轮不展开）。 */
export interface DebugVariable {
  name: string;
  value: string;
  type?: string;
  variablesReference: number;
}

/** 一个作用域（局部变量 / 全局 / 闭包…），已带上它自己的变量。 */
export interface DebugScope {
  name: string;
  variablesReference: number;
  variables: DebugVariable[];
}

/** 调试会话在渲染层的完整状态：工具栏、编辑器装饰、底部面板都从这里取。 */
export interface DebugSessionState {
  session?: { id: string; name: string; type: string };
  status: 'idle' | 'running' | 'stopped';
  reason?: string;
  threadId?: number;
  frames: DebugFrame[];
  selectedFrameId?: number;
  scopes: DebugScope[];
}

const FILE_SCHEME = 'file://';

/**
 * 文件系统路径 → file:// 标识，逐段转义（空格、中文等）。
 * 断点用这个标识作键，DAP 的 source.path 与编辑器的 uri 才能落到同一份记录上。
 */
export function pathToUri(path: string): string {
  if (path.startsWith(FILE_SCHEME)) return path;
  const segments = path.replace(/\\/g, '/').split('/').map((segment) => encodeURIComponent(segment));
  const joined = segments.join('/');
  return joined.startsWith('/') ? `${FILE_SCHEME}${joined}` : `${FILE_SCHEME}/${joined}`;
}

/** file:// 标识 → 文件系统路径；非 file 标识原样返回（diff:// 之类的虚拟文档用不到）。 */
export function uriToPath(uri: string): string {
  if (!uri.startsWith(FILE_SCHEME)) return uri;
  const rest = uri.slice(FILE_SCHEME.length);
  try {
    return decodeURIComponent(rest);
  } catch {
    // 非法转义序列（%ZZ 之类）不该让整条调试链路崩掉，退回原文。
    return rest;
  }
}

/** 断点开关：有则删、无则加，结果始终升序且不重复。 */
export function nextBreakpoints(lines: readonly number[], line: number): number[] {
  const unique = new Set(lines.filter((value) => Number.isInteger(value) && value > 0));
  if (Number.isInteger(line) && line > 0) {
    if (unique.has(line)) unique.delete(line);
    else unique.add(line);
  }
  return [...unique].sort((left, right) => left - right);
}

/** 解析 stackTrace 响应；没有源文件位置的帧（原生帧）无法跳转，直接丢弃。 */
export function toDebugFrames(body: unknown): DebugFrame[] {
  const frames: DebugFrame[] = [];
  for (const item of readArray(body, 'stackFrames')) {
    const frame = readRecord(item);
    if (!frame) continue;
    const id = intOr(frame.id, 0);
    if (id <= 0) continue;
    const source = readRecord(frame.source);
    const sourcePath = typeof source?.path === 'string' ? source.path : '';
    if (sourcePath.length === 0) continue;
    frames.push({
      id,
      name: typeof frame.name === 'string' && frame.name.length > 0 ? frame.name : '（匿名帧）',
      sourcePath,
      line: intOr(frame.line, 1, 1),
      column: intOr(frame.column, 1, 1)
    });
  }
  return frames;
}

/** 解析 variables 响应；名字是唯一必需的字段，其余缺失时给中性默认值。 */
export function toDebugVariables(body: unknown): DebugVariable[] {
  const variables: DebugVariable[] = [];
  for (const item of readArray(body, 'variables')) {
    const variable = readRecord(item);
    if (!variable || typeof variable.name !== 'string' || variable.name.length === 0) continue;
    variables.push({
      name: variable.name,
      value: typeof variable.value === 'string' ? variable.value : '',
      type: typeof variable.type === 'string' && variable.type.length > 0 ? variable.type : undefined,
      variablesReference: intOr(variable.variablesReference, 0)
    });
  }
  return variables;
}

/** 解析 scopes 响应；变量本身要按 variablesReference 再拉一次，这里先留空。 */
export function toDebugScopes(body: unknown): DebugScope[] {
  const scopes: DebugScope[] = [];
  for (const item of readArray(body, 'scopes')) {
    const scope = readRecord(item);
    if (!scope || typeof scope.name !== 'string' || scope.name.length === 0) continue;
    scopes.push({
      name: scope.name,
      variablesReference: intOr(scope.variablesReference, 0),
      variables: []
    });
  }
  return scopes;
}

/** threads 响应的第一个线程号：stopped 没带 threadId 时用它兜底。 */
export function firstThreadId(body: unknown): number | undefined {
  for (const item of readArray(body, 'threads')) {
    const thread = readRecord(item);
    if (!thread) continue;
    const threadId = intOr(thread.threadId, 0);
    if (threadId > 0) return threadId;
  }
  return undefined;
}

function readArray(body: unknown, key: string): unknown[] {
  const record = readRecord(body);
  const value = record?.[key];
  return Array.isArray(value) ? value : [];
}

function readRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function intOr(value: unknown, fallback: number, min = 0): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min ? value : fallback;
}
