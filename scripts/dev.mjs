import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const children = new Set();
const origin = 'http://127.0.0.1:5173';
let stopping = false;

function runNode(args, label) {
  const child = spawn(process.execPath, args, { stdio: 'inherit' });
  children.add(child);
  child.once('exit', () => children.delete(child));
  child.once('error', (error) => {
    console.error(`${label}启动失败：${error.message}`);
    stop(1);
  });
  return child;
}

async function waitForRenderer(server) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && !stopping) {
    if (server.exitCode !== null) throw new Error('Vite renderer 在启动前退出');
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return;
    } catch {
      await delay(100);
    }
  }
  throw new Error('等待 Vite renderer 超时');
}

function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  process.exitCode = exitCode;
}

process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));

try {
  const vite = runNode(['node_modules/vite/bin/vite.js', '--host', '127.0.0.1'], 'Vite');
  await waitForRenderer(vite);
  const build = runNode(['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.main.config.ts'], 'Electron 主进程');
  const buildCode = await new Promise((resolve) => build.once('exit', resolve));
  if (buildCode !== 0) throw new Error(`Electron 主进程构建失败，退出码 ${String(buildCode)}`);
  const electron = runNode(['node_modules/electron/cli.js', '.'], 'Electron');
  const electronCode = await new Promise((resolve) => electron.once('exit', resolve));
  stop(typeof electronCode === 'number' ? electronCode : 1);
} catch (error) {
  console.error(error instanceof Error ? error.message : '开发启动失败');
  stop(1);
} finally {
  for (const child of children) child.kill('SIGTERM');
}
