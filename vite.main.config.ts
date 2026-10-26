import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = process.cwd();

export default defineConfig({
  configFile: false,
  build: {
    outDir: 'dist/loadFix',
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: {
        main: resolve(root, 'loadFix/main.ts'),
        preload: resolve(root, 'loadFix/preload.ts'),
        host: resolve(root, 'loadFix/extensions/host.ts')
      },
      formats: ['cjs'],
      fileName: (_format, entryName) => `${entryName}.cjs`
    },
    rollupOptions: {
      // node-pty 是原生模块（N-API 预编译），必须保持外部依赖，不能被 bundle。
      external: ['electron', 'iconv-lite', 'node-pty', /^node:/],
      output: { exports: 'named' }
    }
  }
});
