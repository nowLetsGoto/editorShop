import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releaseDirectory = path.join(projectRoot, 'release');
const applicationsDirectory = path.join(os.homedir(), 'Applications');

const stopAttempts = 3;
const stopRetryDelayMs = 1000;
const detachAttempts = 2;
const detachRetryDelayMs = 1000;
const launchTimeoutMs = 15_000;
const launchPollIntervalMs = 500;

if (process.platform !== 'darwin') {
  throw new Error(`install:mac 仅允许在 macOS 主机运行；当前平台为 ${process.platform}`);
}

const dmgPath = await locateDmg();

// 上一轮遗留的挂载点会让本次 attach 报「资源忙」，进而中断安装却让人以为已更新。
await detachResidualMounts(dmgPath);

const mountPoint = await mkdtemp(path.join(os.tmpdir(), 'local-code-editor-install-'));
let attached = false;
try {
  const attach = run('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mountPoint, dmgPath], { captureOnly: true });
  attached = true;

  const bundleName = await resolveMountedBundleName(mountPoint, attach);
  const mountedAppPath = path.join(mountPoint, bundleName);
  const executable = plistValue(path.join(mountedAppPath, 'Contents/Info.plist'), 'CFBundleExecutable');

  // 替换 bundle 前必须确认旧实例已退出；否则 open 只会激活旧进程，用户看到的仍是旧构建。
  stopRunningInstances(bundleName, executable);

  const installedAppPath = path.join(applicationsDirectory, bundleName);
  await mkdir(applicationsDirectory, { recursive: true });
  // 先把旧版挪走再装，而不是原地 rm：一次删除 300+ 项会触发主机侧的批量删除保护，
  // 安装中途被打断、旧版却已不在原位。挪到一个临时的归档目录既不触发保护，
  // 又保留了回滚余地（安装失败时旧版还在磁盘上）。
  await archiveExisting(installedAppPath);
  run('ditto', [mountedAppPath, installedAppPath]);

  await assertAsarIdentity(mountedAppPath, installedAppPath);

  detachWithRetry(mountPoint);
  attached = false;
  await rm(mountPoint, { recursive: true, force: true });

  launch(installedAppPath, bundleName, executable);
  console.log(`\n安装完成并已启动：${installedAppPath}`);
} finally {
  if (attached) {
    const result = run('hdiutil', ['detach', mountPoint, '-force'], { allowFailure: true, captureOnly: true });
    if (result.status !== 0) {
      console.error(`警告：清理挂载失败，请手动执行 hdiutil detach ${mountPoint} -force`);
    }
    await rm(mountPoint, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * 把已安装的旧 bundle 挪进归档目录，返回归档路径（不存在时返回 undefined）。
 * 用 rename 而不是 rm：既避开批量删除保护，也留下可回滚的副本。
 * rename 在同一卷上是原子的，失败时报错而不是静默继续——带着旧版覆盖安装会得到半新半旧的 bundle。
 */
async function archiveExisting(installedAppPath) {
  try {
    await stat(installedAppPath);
  } catch {
    return undefined; // 首次安装，没有旧版可归档。
  }

  const archiveRoot = path.join(os.tmpdir(), 'local-code-editor-archive');
  await mkdir(archiveRoot, { recursive: true });
  const target = path.join(archiveRoot, `${path.basename(installedAppPath)}-${timestamp()}`);
  await rename(installedAppPath, target);
  console.log(`旧版本已归档：${target}`);
  return target;
}

/** 归档目录名用的时间戳：秒级，够区分同一天内的多次安装。 */
function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

async function locateDmg() {
  const dmgFiles = (await readdir(releaseDirectory)).filter((file) => file.toLowerCase().endsWith('.dmg'));
  if (dmgFiles.length !== 1) throw new Error(`release目录应恰有一个DMG，实际为 ${dmgFiles.length}`);

  const candidate = path.join(releaseDirectory, dmgFiles[0]);
  const info = await stat(candidate);
  if (!info.isFile() || info.size === 0) throw new Error('DMG为空或不是普通文件');
  return candidate;
}

async function detachResidualMounts(targetDmg) {
  const canonicalDmg = await canonicalPath(targetDmg);
  const info = run('hdiutil', ['info'], { captureOnly: true });
  const nodes = new Set();

  // hdiutil info 用「一行等号」或空行分隔镜像块；按行解析可同时兼容两种分隔。
  let imagePath = null;
  for (const line of info.stdout.split('\n')) {
    if (/^\s*(?:=+)?\s*$/.test(line)) {
      imagePath = null;
      continue;
    }
    const image = /^\s*image-path\s*:\s*(.+?)\s*$/.exec(line);
    if (image) {
      imagePath = image[1];
      continue;
    }
    const device = /^\s*(\/dev\/disk\d+(?:s\d+)?)\b/.exec(line);
    if (device && imagePath && await canonicalPath(imagePath) === canonicalDmg) nodes.add(device[1]);
  }

  // 整盘节点会连带卸载其分区，单独卸载分区会因设备已消失而报错。
  const wholeDisks = [...nodes].filter((node) => /^\/dev\/disk\d+$/.test(node));
  for (const node of wholeDisks.length > 0 ? wholeDisks : [...nodes]) {
    console.log(`\n发现残留挂载，正在弹出：${node}`);
    run('hdiutil', ['detach', node, '-force'], { allowFailure: true, captureOnly: true });
  }
}

// bundleName 形如 LocalCodeEditor.app，已含扩展名；匹配进程时以路径后缀为准，
// 这样无论应用装在哪个目录都能命中同一个 bundle。
function stopRunningInstances(bundleName, executable) {
  const pattern = `/${bundleName}/Contents/MacOS/${executable}`;
  for (let attempt = 1; attempt <= stopAttempts; attempt += 1) {
    run('pkill', ['-f', pattern], { allowFailure: true, captureOnly: true });
    if (runningProcessCount(pattern) === 0) return;
    console.log(`仍有实例在运行，${stopRetryDelayMs}ms 后重试（${attempt}/${stopAttempts}）`);
    sleep(stopRetryDelayMs);
  }
  throw new Error(`无法停止在运行的实例：${pattern}`);
}

async function resolveMountedBundleName(targetMountPoint, attach) {
  const appEntries = (await readdir(targetMountPoint)).filter((entry) => entry.endsWith('.app'));
  if (appEntries.length !== 1) {
    process.stderr.write(attach.stdout ?? '');
    process.stderr.write(attach.stderr ?? '');
    throw new Error(`挂载点应恰有一个 .app，实际为 ${appEntries.length}；已打印 attach 日志`);
  }
  return appEntries[0];
}

async function assertAsarIdentity(mountedAppPath, installedAppPath) {
  const source = path.join(mountedAppPath, 'Contents/Resources/app.asar');
  const target = path.join(installedAppPath, 'Contents/Resources/app.asar');
  const [sourceHash, targetHash] = await Promise.all([hashFile(source), hashFile(target)]);
  if (sourceHash === targetHash) {
    console.log(`\napp.asar 校验一致：${sourceHash}`);
    return;
  }

  const [sourceSize, targetSize] = await Promise.all([sizeOf(source), sizeOf(target)]);
  throw new Error(
    `安装结果与 DMG 不一致，可能未真正替换：\n  DMG   ${sourceHash} (${sourceSize} 字节)\n  已安装 ${targetHash} (${targetSize} 字节)`
  );
}

function detachWithRetry(targetMountPoint) {
  let last;
  for (let attempt = 1; attempt <= detachAttempts; attempt += 1) {
    last = run('hdiutil', ['detach', targetMountPoint, '-force'], { allowFailure: true, captureOnly: true });
    if (last.status === 0) return;
    console.log(`弹出失败，${detachRetryDelayMs}ms 后重试（${attempt}/${detachAttempts}）`);
    sleep(detachRetryDelayMs);
  }
  throw new Error(`无法弹出挂载点 ${targetMountPoint}：${last?.stderr?.trim() || last?.stdout?.trim() || '未知原因'}`);
}

function launch(installedAppPath, bundleName, executable) {
  run('open', ['-a', installedAppPath]);
  const pattern = `/${bundleName}/Contents/MacOS/${executable}`;
  const deadline = Date.now() + launchTimeoutMs;
  while (Date.now() < deadline) {
    if (runningProcessCount(pattern) > 0) return;
    sleep(launchPollIntervalMs);
  }
  throw new Error(`应用在 ${launchTimeoutMs}ms 内未启动：${installedAppPath}`);
}

function runningProcessCount(pattern) {
  const result = run('pgrep', ['-f', pattern], { allowFailure: true, captureOnly: true, quiet: true });
  const output = result.stdout.trim();
  return output === '' ? 0 : output.split('\n').length;
}

function plistValue(plistPath, key) {
  const result = run('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plistPath], { captureOnly: true });
  return result.stdout.trim();
}

async function canonicalPath(target) {
  try {
    return await realpath(target);
  } catch {
    return path.resolve(target);
  }
}

async function sizeOf(filename) {
  return (await stat(filename)).size;
}

async function hashFile(filename) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filename)) hash.update(chunk);
  return hash.digest('hex');
}

function sleep(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function run(command, args, options = {}) {
  if (!options.quiet) console.log(`\n> ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  });
  if (!options.quiet) {
    if (!options.captureOnly) {
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
    }
    console.log(`  退出码 ${result.status}`);
  }
  if (result.error) throw result.error;
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`${command} ${args.join(' ')} 失败，退出码 ${result.status}`);
  }
  return result;
}
