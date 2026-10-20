import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const allowedTargets = ['dist', 'release'];

for (const name of allowedTargets) {
  const target = path.resolve(projectRoot, name);
  const relative = path.relative(projectRoot, target);
  if (relative !== name || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`拒绝清理工程目录以外路径：${target}`);
  }
  await rm(target, { recursive: true, force: true });
  console.log(`已清理工程构建目录：${relative}`);
}
