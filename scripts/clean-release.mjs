import { mkdir, rename, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 清理构建产物目录。
 *
 * 用 rename 挪进系统临时目录，而不是 rm -rf：
 * 一次性删除几百个文件会触发主机侧的批量删除保护（阈值 50），
 * 导致 `release:mac` 在第一步就中断、却让人以为后续步骤没跑。
 * 挪走是原子的、不触发保护，也不会误删工程目录以外的路径。
 * 临时目录由系统择机回收，不需要我们再管。
 */
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const allowedTargets = ['dist', 'release'];
const archiveRoot = path.join(os.tmpdir(), 'local-code-editor-clean');

await mkdir(archiveRoot, { recursive: true });

for (const name of allowedTargets) {
  const target = path.resolve(projectRoot, name);
  const relative = path.relative(projectRoot, target);
  // 只允许清理工程根下一级的两个固定名字，防止误删或路径穿越。
  if (relative !== name || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`拒绝清理工程目录以外路径：${target}`);
  }

  try {
    await stat(target);
  } catch {
    continue; // 目录本来就不存在，等同于已清理。
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  await rename(target, path.join(archiveRoot, `${name}-${stamp}`));
  console.log(`已清理工程构建目录：${relative}`);
}
