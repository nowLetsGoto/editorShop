import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (process.platform !== 'darwin') {
  throw new Error(`release:mac 仅允许在 macOS 主机运行；当前平台为 ${process.platform}`);
}
if (!['arm64', 'x64'].includes(process.arch)) {
  throw new Error(`不支持的macOS宿主架构：${process.arch}`);
}

const releaseStartedAt = Date.now();
const releaseEnvironment = { ...process.env, RELEASE_STARTED_AT: String(releaseStartedAt) };
console.log(`开始本机 macOS ${process.arch} DMG 构建；不会上传或发布。`);

run(...npmInvocation(['run', 'clean:release']));
run(process.execPath, ['scripts/check-electron-runtime.mjs']);
run(...npmInvocation(['test']));
run(...npmInvocation(['run', 'build']));
run(process.execPath, ['scripts/check-macos-package-inputs.mjs']);
run(process.execPath, [
  'node_modules/electron-builder/cli.js',
  '--mac', 'dmg',
  '--publish', 'never',
  process.arch === 'arm64' ? '--arm64' : '--x64'
]);
run(process.execPath, ['scripts/verify-macos-release.mjs'], releaseEnvironment);

console.log(`macOS DMG release流程完成；主机：${os.release()} ${process.arch}`);

function npmInvocation(args) {
  const execPath = process.env.npm_execpath;
  if (execPath && execPath.endsWith('.js')) return [process.execPath, [execPath, ...args]];
  return ['npm', args];
}

function run(command, args, env = process.env) {
  console.log(`\n> ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    env,
    stdio: 'inherit'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} 子命令失败，退出码 ${result.status ?? 'unknown'}`);
  }
}
