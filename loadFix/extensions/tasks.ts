// Task 相关值对象与归一化：扩展会 `new vscode.Task(...)`，宿主只负责调度。
// 单独成文件是为了让「任务长什么样」与「任务怎么跑」互不依赖。

export interface TaskExecutionOptions {
  cwd?: unknown;
}

export class ShellExecution {
  readonly commandLine: string;
  readonly options: TaskExecutionOptions;

  constructor(commandLine: string, options?: TaskExecutionOptions);
  constructor(command: string, args: string[], options?: TaskExecutionOptions);
  constructor(first: string, second?: string[] | TaskExecutionOptions, third?: TaskExecutionOptions) {
    const args = Array.isArray(second) ? second : [];
    this.options = (Array.isArray(second) ? third : second) ?? {};
    this.commandLine = [first, ...args.map(quoteArgument)].filter(Boolean).join(' ');
  }
}

/** 进程执行在终端里等价于拼一行命令，所以直接复用 ShellExecution 的拼接规则。 */
export class ProcessExecution extends ShellExecution {}

export class Task {
  definition: Record<string, unknown>;
  scope: unknown;
  name: string;
  source: string;
  execution: unknown;
  problemMatchers: string[];

  // 兼容两种构造形式：带 scope 的 (definition, scope, name, source, execution)
  // 与旧式 (definition, name, source, execution)。
  constructor(definition: unknown, scope: unknown, name: unknown, source: unknown, execution: unknown, problemMatchers?: unknown);
  constructor(definition: unknown, name: unknown, source: unknown, execution: unknown, problemMatchers?: unknown);
  constructor(
    definition: unknown,
    second: unknown,
    third: unknown,
    fourth: unknown,
    fifth?: unknown,
    sixth?: unknown
  ) {
    const withoutScope = typeof second === 'string';
    this.definition = definition && typeof definition === 'object' ? definition as Record<string, unknown> : {};
    this.scope = withoutScope ? 2 : second;
    this.name = textOf(withoutScope ? second : third);
    this.source = textOf(withoutScope ? third : fourth);
    this.execution = withoutScope ? fourth : fifth;
    const matchers = withoutScope ? fifth : sixth;
    this.problemMatchers = Array.isArray(matchers)
      ? matchers.filter((item): item is string => typeof item === 'string').slice(0, 20)
      : [];
  }
}

/** 任务名：没起名就用来源，再不行给个兜底，保证标签不为空。 */
export function taskName(value: unknown): string {
  const task = value as { name?: unknown; source?: unknown };
  return textOf(task?.name) || textOf(task?.source) || '任务';
}

/** 可执行命令行：`execution.commandLine` 优先，其次 `command + args`。 */
export function taskCommandLine(value: unknown): string | undefined {
  const execution = (value as { execution?: unknown })?.execution;
  if (!execution || typeof execution !== 'object') return undefined;
  const spec = execution as { commandLine?: unknown; command?: unknown; args?: unknown };
  if (typeof spec.commandLine === 'string' && spec.commandLine.trim()) return spec.commandLine.trim();
  if (typeof spec.command === 'string' && spec.command.trim()) {
    const args = Array.isArray(spec.args) ? spec.args.filter((item): item is string => typeof item === 'string') : [];
    return [spec.command.trim(), ...args.map(quoteArgument)].join(' ');
  }
  return undefined;
}

// 含空格的参数要加引号，否则在 shell 里会被拆成多个词。
function quoteArgument(value: string): string {
  return /\s/.test(value) && !/^['"].*['"]$/.test(value) ? `"${value}"` : value;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 200) : '';
}
