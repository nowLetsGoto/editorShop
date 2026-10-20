import { createReadStream } from 'node:fs';
import { access, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releaseDirectory = path.join(projectRoot, 'release');
const packageInfo = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
const electronInfo = JSON.parse(await readFile(path.join(projectRoot, 'node_modules/electron/package.json'), 'utf8'));
const builderInfo = JSON.parse(await readFile(path.join(projectRoot, 'node_modules/electron-builder/package.json'), 'utf8'));
const requestedStartedAt = Number(process.env.RELEASE_STARTED_AT);
const startedAt = Number.isFinite(requestedStartedAt) && requestedStartedAt > 0 ? requestedStartedAt : 0;
const enforceFreshness = startedAt > 0;

const dmgFiles = (await readdir(releaseDirectory)).filter((file) => file.toLowerCase().endsWith('.dmg'));
if (dmgFiles.length !== 1) throw new Error(`release目录应恰有一个DMG，实际为 ${dmgFiles.length}`);

const dmgPath = path.join(releaseDirectory, dmgFiles[0]);
const dmgInfo = await stat(dmgPath);
if (!dmgInfo.isFile() || dmgInfo.size === 0) throw new Error('DMG为空或不是普通文件');
if (dmgInfo.mtimeMs < startedAt && enforceFreshness) {
  throw new Error('DMG早于本次release开始时间，可能是旧产物');
}

run('hdiutil', ['verify', dmgPath]);

const mountPoint = await mkdtemp(path.join(os.tmpdir(), 'local-code-editor-dmg-'));
let attached = false;
let bundle;
try {
  run('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mountPoint, dmgPath]);
  attached = true;

  const appEntries = (await readdir(mountPoint)).filter((entry) => entry.endsWith('.app'));
  if (appEntries.length !== 1) throw new Error(`DMG根层应恰有一个.app，实际为 ${appEntries.length}`);
  const appPath = path.join(mountPoint, appEntries[0]);

  await access(path.join(appPath, 'Contents/Info.plist'));
  await access(path.join(appPath, 'Contents/Resources/app.asar'));

  const executable = plistValue(path.join(appPath, 'Contents/Info.plist'), 'CFBundleExecutable');
  const bundleIdentifier = plistValue(path.join(appPath, 'Contents/Info.plist'), 'CFBundleIdentifier');
  const shortVersion = plistValue(path.join(appPath, 'Contents/Info.plist'), 'CFBundleShortVersionString');
  await access(path.join(appPath, 'Contents/MacOS', executable));

  const asarEntries = await listAsarEntries(path.join(appPath, 'Contents/Resources/app.asar'));
  for (const required of [
    'dist/loadFix/main.cjs',
    'dist/loadFix/preload.cjs',
    'dist/renderer/index.html',
    'dist/renderer/stylex.css'
  ]) {
    if (!asarEntries.has(required)) throw new Error(`app.asar缺少必需条目：${required}`);
  }
  if (![...asarEntries].some((entry) => entry.startsWith('node_modules/iconv-lite/'))) {
    throw new Error('app.asar缺少主进程外部依赖 iconv-lite');
  }

  const applicationsLink = path.join(mountPoint, 'Applications');
  const linkStat = await stat(applicationsLink);
  if (!linkStat.isDirectory()) throw new Error('DMG内缺少/Applications安装入口');

  const signing = inspectSigning(appPath);
  const manifest = {
    artifact: dmgFiles[0],
    artifactPath: dmgPath,
    bytes: dmgInfo.size,
    sha256: await hashFile(dmgPath),
    appVersion: packageInfo.version,
    bundleIdentifier,
    bundleExecutable: executable,
    bundleShortVersion: shortVersion,
    host: {
      platform: process.platform,
      architecture: process.arch,
      macOSRelease: os.release()
    },
    electronVersion: electronInfo.version,
    electronBuilderVersion: builderInfo.version,
    signing,
    buildStartedAt: new Date(startedAt).toISOString(),
    verifiedAt: new Date().toISOString(),
    verification: {
      dmgImage: 'hdiutil verify passed',
      dmgMount: 'hdiutil attach/detach passed',
      appBundle: 'Info.plist and app.asar present',
      asarContents: 'checked',
      applicationsLink: 'present'
    }
  };

  const manifestPath = path.join(releaseDirectory, `${path.basename(dmgFiles[0], '.dmg')}.manifest.json`);
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'w' });
  console.log(`已写出校验清单：${path.relative(projectRoot, manifestPath)}`);
  console.log(JSON.stringify(manifest, null, 2));
} finally {
  if (attached) run('hdiutil', ['detach', mountPoint], { allowFailure: true });
  await rm(mountPoint, { recursive: true, force: true });
}

function plistValue(plistPath, key) {
  const result = run('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plistPath], { captureOnly: true });
  return result.stdout.trim();
}

async function listAsarEntries(asarPath) {
  const { listPackage } = require('@electron/asar');
  const entries = await listPackage(asarPath);
  return new Set(entries.map((entry) => entry.replace(/^[/\\]/, '').replaceAll('\\', '/')));
}

function inspectSigning(appPath) {
  const result = run('codesign', ['-dv', '--verbose=2', appPath], { captureOnly: true, allowFailure: true });
  const output = `${result.stdout}\n${result.stderr}`.trim();
  if (result.status !== 0) return { status: 'unsigned-or-unreadable', detail: output.slice(0, 500) };

  const authority = /Authority=(.+)/.exec(output)?.[1]?.trim();
  const flags = /flags=(.+)/.exec(output)?.[1]?.trim();
  return {
    status: authority ? 'signed' : 'ad-hoc-or-unsigned-identity',
    authority: authority ?? null,
    flags: flags ?? null
  };
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  });
  if (!options.captureOnly) {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
  }
  if (result.error) throw result.error;
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`${command} ${args.join(' ')} 失败，退出码 ${result.status}`);
  }
  return result;
}

async function hashFile(filename) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filename)) hash.update(chunk);
  return hash.digest('hex');
}
