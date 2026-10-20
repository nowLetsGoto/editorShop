import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'darwin') {
  throw new Error(`release:mac 仅允许在 macOS 主机运行；当前平台为 ${process.platform}`);
}

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronPackagePath = path.join(projectRoot, 'node_modules/electron/package.json');
const electronPackage = JSON.parse(await readFile(electronPackagePath, 'utf8'));
const runtimeExecutable = path.join(
  projectRoot,
  'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'
);

try {
  await access(runtimeExecutable);
} catch {
  throw new Error(
    `Electron ${electronPackage.version} macOS runtime 缺失。请先在工程目录运行 npm ci，成功后再执行 npm run release:mac。未生成任何release产物。`
  );
}

console.log(`Electron runtime 已安装：${electronPackage.version}`);
console.log(`目标宿主架构：${process.arch}`);
