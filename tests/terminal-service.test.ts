import { describe, expect, it } from 'vitest';
import type { PtyFactory, PtyProcess, PtySpawnOptions } from '../loadFix/platform/pty';
import { TerminalService } from '../loadFix/services/terminal-service';

class FakePty implements PtyProcess {
  readonly written: string[] = [];
  readonly resizes: Array<[number, number]> = [];
  killed = false;
  private dataListener: ((chunk: string) => void) | undefined;
  private exitListener: ((code: number) => void) | undefined;

  write(data: string): void { this.written.push(data); }
  resize(cols: number, rows: number): void { this.resizes.push([cols, rows]); }
  kill(): void { this.killed = true; }
  onData(listener: (chunk: string) => void): void { this.dataListener = listener; }
  onExit(listener: (code: number) => void): void { this.exitListener = listener; }
  emitData(chunk: string): void { this.dataListener?.(chunk); }
  emitExit(code: number): void { this.exitListener?.(code); }
}

function createHarness(): {
  service: TerminalService;
  spawned: Array<{ options: PtySpawnOptions; pty: FakePty }>;
} {
  const spawned: Array<{ options: PtySpawnOptions; pty: FakePty }> = [];
  const factory: PtyFactory = {
    spawn(options) {
      const pty = new FakePty();
      spawned.push({ options, pty });
      return pty;
    }
  };
  return { service: new TerminalService(factory, '/bin/zsh', { PATH: '/usr/bin' }), spawned };
}

describe('TerminalService', () => {
  it('把 cwd 与尺寸透传给 PTY，并把输出按会话 id 回调出去', () => {
    const { service, spawned } = createHarness();
    const chunks: Array<[string, string]> = [];

    const { id } = service.create({ cwd: '/tmp/项目', cols: 100, rows: 30, profile: 'default' }, {
      onData: (terminalId, chunk) => chunks.push([terminalId, chunk]),
      onExit: () => undefined
    });

    expect(spawned[0]?.options).toMatchObject({ cwd: '/tmp/项目', cols: 100, rows: 30, shell: '/bin/zsh' });
    spawned[0]?.pty.emitData('hello');
    expect(chunks).toEqual([[id, 'hello']]);
  });

  it('写入与尺寸只作用于目标会话', () => {
    const { service, spawned } = createHarness();
    const first = service.create({ cwd: '/a', cols: 80, rows: 24, profile: 'default' }, { onData: () => undefined, onExit: () => undefined });
    const second = service.create({ cwd: '/b', cols: 80, rows: 24, profile: 'default' }, { onData: () => undefined, onExit: () => undefined });

    service.write(first.id, 'ls\r');
    service.resize(second.id, 120, 40);

    expect(spawned[0]?.pty.written).toEqual(['ls\r']);
    expect(spawned[1]?.pty.written).toEqual([]);
    expect(spawned[1]?.pty.resizes).toEqual([[120, 40]]);
    expect(spawned[0]?.pty.resizes).toEqual([]);
  });

  it('dispose 会 kill 会话，之后的写入变成 no-op', () => {
    const { service, spawned } = createHarness();
    const { id } = service.create({ cwd: '/a', cols: 80, rows: 24, profile: 'default' }, { onData: () => undefined, onExit: () => undefined });

    service.dispose(id);
    service.write(id, 'still there?');

    expect(spawned[0]?.pty.killed).toBe(true);
    expect(spawned[0]?.pty.written).toEqual([]);
  });

  it('进程自行退出时回调 id 与退出码，并摘掉会话', () => {
    const { service, spawned } = createHarness();
    const exits: Array<[string, number]> = [];
    const { id } = service.create({ cwd: '/a', cols: 80, rows: 24, profile: 'default' }, {
      onData: () => undefined,
      onExit: (terminalId, code) => exits.push([terminalId, code])
    });

    spawned[0]?.pty.emitExit(0);
    service.write(id, 'after exit');

    expect(exits).toEqual([[id, 0]]);
    expect(spawned[0]?.pty.written).toEqual([]);
  });
  it('profile 决定用哪个 shell，default 用登录 shell', () => {
    const { service, spawned } = createHarness();
    const handlers = { onData: () => undefined, onExit: () => undefined };

    service.create({ cwd: '/a', cols: 80, rows: 24, profile: 'bash' }, handlers);
    service.create({ cwd: '/a', cols: 80, rows: 24, profile: 'zsh' }, handlers);
    service.create({ cwd: '/a', cols: 80, rows: 24, profile: 'default' }, handlers);

    expect(spawned.map((item) => item.options.shell)).toEqual(['/bin/bash', '/bin/zsh', '/bin/zsh']);
  });
});
