import { access, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requiredFiles = [
  'dist/loadFix/main.cjs',
  'dist/loadFix/preload.cjs',
  'dist/renderer/index.html',
  'dist/renderer/stylex.css',
  'build/icon.icns'
];
for (const relative of requiredFiles) await access(path.join(projectRoot, relative));

const rendererRoot = path.join(projectRoot, 'dist/renderer');
const html = await readFile(path.join(rendererRoot, 'index.html'), 'utf8');
if (/127\.0\.0\.1:5173|ws:\/\//.test(html)) {
  throw new Error('生产HTML仍引用Vite localhost/ws地址');
}
if (!/connect-src\s+'self'/.test(html)) throw new Error('生产CSP缺少限制为self的connect-src');
if (!html.includes('/stylex.css')) throw new Error('生产入口没有引用StyleX静态CSS');

const rendererFiles = await listFiles(rendererRoot);
const relativeAssets = [...html.matchAll(/(?:src|href)="\/(assets\/[^\"]+|stylex\.css)"/g)]
  .map((match) => match[1]);
for (const relative of relativeAssets) {
  const filename = path.join(rendererRoot, relative);
  await access(filename);
  const fileInfo = await stat(filename);
  if (!fileInfo.isFile()) throw new Error(`renderer资源不是普通文件：${relative}`);
}
if (!rendererFiles.some((file) => /editor\.worker-[^/]+\.js$/.test(file))) {
  throw new Error('缺少Monaco editor worker产物');
}
if (!rendererFiles.some((file) => /monaco-adapter-[^/]+\.js$/.test(file))) {
  throw new Error('缺少Monaco延迟加载chunk');
}

const iconStat = await stat(path.join(projectRoot, 'build/icon.icns'));
if (iconStat.size < 1024) throw new Error('macOS ICNS图标为空或格式异常');

// 本脚本只守「打包输入」：在源码侧确认 UTI 声明存在，避免打包完才发现 Dock 不接受拖放。
// Info.plist 最终产物的校验由 verify-macos-release.mjs 负责（它跑在打包后，此处不改）。
const builderConfig = await readFile(path.join(projectRoot, 'electron-builder.yml'), 'utf8');
const requiredUtiDeclarations = [
  'CFBundleDocumentTypes',
  'public.folder',
  'public.data',
  'Viewer',
  'Alternate'
];
for (const declaration of requiredUtiDeclarations) {
  if (!builderConfig.includes(declaration)) {
    throw new Error(`electron-builder.yml 缺少 Dock 拖放的 UTI 声明：需要 ${requiredUtiDeclarations.join(' / ')}（缺失 ${declaration}）`);
  }
}
console.log(`macOS打包输入就绪（${relativeAssets.length}个入口资源引用，包含Monaco worker与延迟chunk，Dock拖放UTI声明已校验）`);

async function listFiles(directory, prefix = '') {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...await listFiles(path.join(directory, entry.name), relative));
    else result.push(relative);
  }
  return result;
}
