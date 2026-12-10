import { describe, expect, it } from 'vitest';
import { ProcessExecution, ShellExecution, Task, taskCommandLine, taskName } from '../loadFix/extensions/tasks';

describe('任务值对象', () => {
  it('命令行拼接：含空格的参数加引号，已带引号的不重复加', () => {
    expect(new ShellExecution('npm run build').commandLine).toBe('npm run build');
    expect(new ShellExecution('echo', ['hello world']).commandLine).toBe('echo "hello world"');
    expect(new ShellExecution('echo', ['"already quoted"']).commandLine).toBe('echo "already quoted"');
    expect(new ProcessExecution('node', ['a.js']).commandLine).toBe('node a.js');
  });

  it('Task 支持带 scope 与旧式两种构造', () => {
    const withScope = new Task({ type: 'npm' }, 2, 'build', 'npm', new ShellExecution('npm run build'));
    expect(withScope).toMatchObject({ scope: 2, name: 'build', source: 'npm', definition: { type: 'npm' } });

    const legacy = new Task({ type: 'npm' }, 'dev', 'npm', new ShellExecution('npm run dev'));
    expect(legacy).toMatchObject({ scope: 2, name: 'dev', source: 'npm' });
  });

  it('命令行优先取 execution.commandLine，其次 command + args', () => {
    expect(taskCommandLine({ execution: { commandLine: ' make all ' } })).toBe('make all');
    expect(taskCommandLine({ execution: { command: 'make', args: ['all', '-j 4'] } })).toBe('make all "-j 4"');
    expect(taskCommandLine({ execution: {} })).toBeUndefined();
    expect(taskCommandLine({})).toBeUndefined();
  });

  it('任务名回退顺序：name → source → 任务', () => {
    expect(taskName({ name: '构建', source: 'npm' })).toBe('构建');
    expect(taskName({ source: 'npm' })).toBe('npm');
    expect(taskName({})).toBe('任务');
  });
});
