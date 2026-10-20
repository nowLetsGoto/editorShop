import { chmodSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

// node-pty 通过 prebuilds/<platform>-<arch>/spawn-helper 建立 PTY。
// 该文件在 npm 安装后可能不带可执行位（打包/解包也会丢），一旦缺失 exec 权限，
// 运行时会报 "posix_spawnp failed"——现象很像 PTY 不可用，实际只是权限问题。
const prebuilds = path.resolve('node_modules', 'node-pty', 'prebuilds');
if (!existsSync(prebuilds)) {
  console.log('[pty] 未安装 node-pty，跳过可执行位修正');
  process.exit(0);
}

let fixed = 0;
for (const target of readdirSync(prebuilds)) {
  const helper = path.join(prebuilds, target, 'spawn-helper');
  if (!existsSync(helper)) continue;
  try {
    chmodSync(helper, 0o755);
    fixed += 1;
  } catch (error) {
    console.warn(`[pty] 无法修正 ${helper}: ${error.message}`);
  }
}
console.log(`[pty] 已确认 ${fixed} 个 spawn-helper 可执行`);
