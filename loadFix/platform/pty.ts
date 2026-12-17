import type * as NodePty from 'node-pty';
import type { ShellProfile } from '../../shared/protocol';

type NodePtyModule = typeof NodePty;

let nodePty: NodePtyModule | undefined;

/**
 * node-pty 是原生模块，顶层加载会常驻内存并为每个窗口付出初始化成本。
 * 只有真正创建终端时才 require，未使用终端的窗口不加载它。
 */
function loadNodePty(): NodePtyModule {
  if (!nodePty) {
    // 主进程产物是 CJS，运行时按外部依赖 require；类型由静态 import type 提供。
    nodePty = require('node-pty') as NodePtyModule;
  }
  return nodePty;
}

// macOS 自带的 bash/zsh 都是固定路径；default 用登录 shell（用户 SHELL）。
export function resolveShell(profile: ShellProfile, fallback: string): string {
  if (profile === 'bash') return '/bin/bash';
  if (profile === 'zsh') return '/bin/zsh';
  return fallback;
}

// 只暴露本项目需要的最小面：注入接口后单测无需真实 PTY（也避免测试进程被 shell 拖住）。
export interface PtyProcess {
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  onData(listener: (chunk: string) => void): void;
  onExit(listener: (code: number) => void): void;
}

export interface PtySpawnOptions {
  shell: string;
  cwd: string;
  cols: number;
  rows: number;
  env: NodeJS.ProcessEnv;
}

export interface PtyFactory {
  spawn(options: PtySpawnOptions): PtyProcess;
}

export const ptyFactory: PtyFactory = {
  spawn({ shell, cwd, cols, rows, env }) {
    // macOS 下按登录 shell 启动，才能拿到用户正常的 PATH 与提示符（与主流编辑器一致）。
    const session = loadNodePty().spawn(shell, ['-l'], {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env: withUtf8Locale(env)
    });
    return {
      write: (data) => session.write(data),
      resize: (nextCols, nextRows) => session.resize(nextCols, nextRows),
      kill: () => session.kill(),
      onData: (listener) => { session.onData(listener); },
      onExit: (listener) => { session.onExit(({ exitCode }) => listener(exitCode)); }
    };
  }
};

// GUI 进程从 launchd 继承的环境里通常没有 LANG。C locale 下 zsh 认为多字节字符不可打印，
// 会把中文路径转义成 \M-^\M-^X 之类，看起来就是乱码；补一个 UTF-8 locale 即可。
function withUtf8Locale(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const current = env.LC_ALL ?? env.LC_CTYPE ?? env.LANG;
  if (current && /UTF-?8/i.test(current)) return env;

  const utf8 = { LANG: 'en_US.UTF-8', LC_CTYPE: 'UTF-8' };
  // LC_ALL 优先级最高，非 UTF-8 时必须一并改掉，否则前面两条不生效。
  if (env.LC_ALL && !/UTF-?8/i.test(env.LC_ALL)) {
    return { ...env, ...utf8, LC_ALL: 'en_US.UTF-8' };
  }
  return { ...env, ...utf8 };
}
