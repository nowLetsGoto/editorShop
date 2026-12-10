import { transformAsync } from '@babel/core';
import stylexBabelPlugin from '@stylexjs/babel-plugin';
import react from '@vitejs/plugin-react';
import fs from 'node:fs/promises';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const projectRoot = process.cwd();
type StyleXRule = [string, { ltr: string; rtl?: string | null }, number];

function stylexCompiler(development: boolean): Plugin {
  const rules: StyleXRule[] = [];

  return {
    name: 'local-editor-stylex-compiler',
    enforce: 'pre',
    async buildStart() {
      if (development) return;
      for (const filename of await findStylexVariableFiles(path.join(projectRoot, 'preFix'))) {
        const source = await fs.readFile(filename, 'utf8');
        const result = await transformAsync(source, {
          filename,
          configFile: false,
          babelrc: false,
          parserOpts: { sourceType: 'module', plugins: ['typescript', 'jsx'] },
          plugins: [[stylexBabelPlugin, {
            dev: false,
            unstable_moduleResolution: { type: 'commonJS', rootDir: projectRoot }
          }]]
        });
        const metadata = result?.metadata as unknown as { stylex?: StyleXRule[] } | undefined;
        if (metadata?.stylex) rules.push(...metadata.stylex);
      }
    },
    async transform(source, id) {
      const filename = id.split('?')[0];
      if (!/\.[jt]sx?$/.test(filename) || filename.includes(`${path.sep}node_modules${path.sep}`)) {
        return null;
      }

      const result = await transformAsync(source, {
        filename,
        configFile: false,
        babelrc: false,
        parserOpts: { sourceType: 'module', plugins: ['typescript', 'jsx'] },
        plugins: [[stylexBabelPlugin, {
          dev: development,
          unstable_moduleResolution: { type: 'commonJS', rootDir: projectRoot }
        }]]
      });

      if (!result?.code) return null;
      const metadata = result.metadata as unknown as { stylex?: StyleXRule[] } | undefined;
      if (!development && metadata?.stylex) rules.push(...metadata.stylex);
      return { code: result.code, map: result.map ?? undefined };
    },
    transformIndexHtml(html) {
      if (development) return html;
      const productionHtml = html.replace(
        "connect-src 'self' http://127.0.0.1:5173 ws://127.0.0.1:5173",
        "connect-src 'self'"
      );
      return productionHtml.replace('</head>', '    <link rel="stylesheet" href="/stylex.css" />\n  </head>');
    },
    generateBundle() {
      if (development) return;
      const css = stylexBabelPlugin.processStylexRules(rules, true);
      this.emitFile({ type: 'asset', fileName: 'stylex.css', source: css });
    }
  };
}

async function findStylexVariableFiles(directory: string): Promise<string[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await findStylexVariableFiles(filename));
    else if (/\.stylex\.[jt]sx?$/.test(entry.name)) files.push(filename);
  }
  return files;
}

export default defineConfig(({ command }) => ({
  plugins: [stylexCompiler(command === 'serve'), react()],
  resolve: { alias: { '@shared': path.resolve(projectRoot, 'shared') } },
  build: { outDir: 'dist/renderer', emptyOutDir: true },
  test: {
    // .trunk/plugins 是 Trunk 工具链自带的插件仓库，不是本项目测试。
    exclude: ['**/node_modules/**', '**/dist/**', '**/release/**', '**/.trunk/**']
  }
}));
