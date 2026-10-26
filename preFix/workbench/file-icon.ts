// 文件类型图标：只做「扩展名 → 类别」的纯映射，颜色与绘制在组件里。
// 之所以单独放一个文件：这段逻辑要能被单测覆盖（大小写、多点文件名、无扩展名、点文件），
// 而组件里的 SVG 没法断言。

export type FileIconKind = 'code' | 'style' | 'data' | 'doc' | 'image' | 'plain';

const KINDS: Record<string, FileIconKind> = {
  // 代码
  ts: 'code', tsx: 'code', js: 'code', jsx: 'code', mjs: 'code', cjs: 'code',
  vue: 'code', svelte: 'code', astro: 'code',
  py: 'code', go: 'code', rs: 'code', java: 'code', kt: 'code', swift: 'code',
  c: 'code', h: 'code', cc: 'code', cpp: 'code', hpp: 'code', cs: 'code',
  rb: 'code', php: 'code', sh: 'code', bash: 'code', zsh: 'code', lua: 'code', sql: 'code',
  // 样式
  css: 'style', scss: 'style', sass: 'style', less: 'style', styl: 'style',
  // 数据 / 配置
  json: 'data', jsonc: 'data', yaml: 'data', yml: 'data', toml: 'data', ini: 'data',
  xml: 'data', plist: 'data', lock: 'data', env: 'data',
  // 文档
  md: 'doc', mdx: 'doc', txt: 'doc', rst: 'doc', log: 'doc', pdf: 'doc',
  // 图片
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', svg: 'image',
  webp: 'image', avif: 'image', bmp: 'image', ico: 'image'
};

// 配色参考 seti/VS Code 的习惯色：同一色系内不同语言用同一色，靠位置与文件名区分。
const COLORS: Record<FileIconKind, string> = {
  code: '#519aba',
  style: '#c6538c',
  data: '#cbcb41',
  doc: '#8aa1b4',
  image: '#a074c4',
  plain: '#8a8a8a'
};

// 取最后一段扩展名并转小写；`a.b.TS` → `ts`，`.prettierignore` → 空（点文件没有扩展名）。
function extensionOf(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function fileIconKind(path: string): FileIconKind {
  const extension = extensionOf(path);
  if (extension) return KINDS[extension] ?? 'plain';
  // `.gitignore` / `.prettierignore` 这类点文件本质是配置，给数据色而不是灰色，
  // 否则一屏里一半图标都是灰的，反而分不出层级。
  const base = path.slice(path.lastIndexOf('/') + 1);
  return base.startsWith('.') ? 'data' : 'plain';
}

export function fileIconColor(path: string): string {
  return COLORS[fileIconKind(path)];
}
