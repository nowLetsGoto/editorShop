#!/usr/bin/env node
/**
 * 生成内置图标主题的 SVG 资源与清单。
 *
 * 为什么用脚本而不是手写 40 个文件：图标必须风格严格统一（同一套文档轮廓、同一折角、
 * 同一字号基线），手写必然出现 0.5px 级的漂移；脚本让「形状」只有一个定义处，
 * 要调风格只改模板，不必逐个返工。
 *
 * 产物是纯静态资源，随包发布，运行时不依赖本脚本。
 * 用法：node scripts/generate-icon-theme.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const themeRoot = path.join(projectRoot, 'public/icon-themes/builtin');
const iconRoot = path.join(themeRoot, 'icons');

// 文献轮廓沿用 FileTypeIcon 里那条折角纸，保证 Git 面板与文件树视觉连续。
const DOC_PATH = 'M3.5 1.5h5.6L13 5.4v9.1H3.5z';
const DOC_FOLD = 'M9.1 1.6v3.8H13';

/** 底色（tint）叠在轮廓内，让 16px 下的图标有「块面」而不是一根细线。 */
const TINT_OPACITY = '0.18';

/**
 * 文件图标：统一轮廓 + 居中字标。
 * 字标用系统无衬线字体，不引入外部字体文件——SVG 经 <img> 加载时无法引用 webfont，
 * 而 system-ui 在 macOS/Windows/Linux 三端都存在，是这个场景下唯一可靠的选择。
 *
 * 字号按字符数分档：16px 图标内可用宽度约 8px，两字符已是上限，
 * 因此清单里不存在三字符字标——三个字母必然溢出轮廓，看起来像污渍。
 */
function fileIcon({ color, label }) {
  const size = label.length > 1 ? 6.4 : 7.6;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
  <path d="${DOC_PATH}" fill="${color}" fill-opacity="${TINT_OPACITY}" stroke="${color}" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="${DOC_FOLD}" fill="none" stroke="${color}" stroke-width="1.2" stroke-linejoin="round"/>
  <text x="7.6" y="10.2" fill="${color}" font-family="ui-sans-serif, -apple-system, 'Segoe UI', sans-serif" font-size="${size}" font-weight="700" text-anchor="middle" dominant-baseline="central">${label}</text>
</svg>
`;
}

/** 几何字形图标：不用文字的地方（花括号、井号、尖括号等），视觉上更利落。 */
function glyphIcon({ color, glyph }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
  <path d="${DOC_PATH}" fill="${color}" fill-opacity="${TINT_OPACITY}" stroke="${color}" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="${DOC_FOLD}" fill="none" stroke="${color}" stroke-width="1.2" stroke-linejoin="round"/>
${glyph}
</svg>
`;
}

/**
 * 目录图标：整块填充的文件夹，展开态用「开口」造型区分。
 * 展开与收起必须是两张图——只靠旋转或透明度无法表达「里面有东西」。
 *
 * 几何必须在 16×16 的 viewBox 内（右边界 13.5），否则会被裁成一条色带：
 * 早前版本的展开态前板算到 x=14.4，越界后被裁，看起来像一条红条/蓝条。
 * 只叠两层（背板 + 前板），不叠第三层：16px 下每多一层就多一分糊。
 */
function folderIcon({ color, open }) {
  const body = open
    // 展开：背板必须带轮廓（只靠淡填充，16px 下会隐形，整张图就只剩前板那块斜条）。
    // 前板做成实心梯形盖住下半，形成「盖子翻开」的开口。
    ? `<path d="M2.5 11.4V3.9h3.7l1.3 1.6h6v5.9z" fill="${color}" fill-opacity="0.35" stroke="${color}" stroke-width="1.05" stroke-linejoin="round"/>
  <path d="M2.5 12.6L4.6 8h8.9l-2 4.6z" fill="${color}" fill-opacity="0.95" stroke="${color}" stroke-width="0.9" stroke-linejoin="round"/>`
    // 收起：单块前板 + 一条盖缝线。
    : `<path d="M2.5 12.6V3.9h3.7l1.3 1.6h6v7.1z" fill="${color}" fill-opacity="0.55" stroke="${color}" stroke-width="1.05" stroke-linejoin="round"/>
  <path d="M2.5 5.5h11" stroke="${color}" stroke-width="1.05"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
${body}
</svg>
`;
}

/**
 * 语言与文件类型：一处定义，两组产物（文件图标 / 清单映射）。
 *
 * 字标一律不超过两个字符——16px 图标内可用宽度约 8px，三字符必然溢出。
 * 需要表达长名字的（SQL、HTML 等）改用图形字形，这比缩字号更耐看。
 */
const LANGUAGES = [
  { key: 'ts', color: '#3178c6', label: 'TS', extensions: ['ts', 'tsx'], languageIds: ['typescript', 'typescriptreact'] },
  { key: 'js', color: '#d7ba2a', label: 'JS', extensions: ['js', 'jsx', 'mjs', 'cjs'], languageIds: ['javascript', 'javascriptreact'] },
  // 花括号在 16px 会糊成两道竖线，改用「键值对」两行结构：一行短、一行长，缩略即可读出 JSON。
  { key: 'json', color: '#c9a227', glyph: '<path d="M5.6 7.4h2.2M4.8 7.4h.5M9.6 7.4h1.6" stroke="#c9a227" stroke-width="1.15" stroke-linecap="round"/><path d="M4.8 10h5.2" stroke="#c9a227" stroke-width="1.15" stroke-linecap="round"/>', extensions: ['json', 'jsonc'], languageIds: ['json', 'jsonc'] },
  { key: 'css', color: '#c6538c', glyph: '<path d="M6.2 5.6L5.5 10.4M9.3 5.6l-.7 4.8M4.9 7.4h6.2M4.6 8.9h6.2" stroke="#c6538c" stroke-width="1.2" stroke-linecap="round"/>', extensions: ['css', 'scss', 'sass', 'less', 'styl'], languageIds: ['css', 'scss', 'less'] },
  { key: 'html', color: '#e37933', glyph: '<path d="M6.7 6.4L5 8.1l1.7 1.7M9.3 6.4L11 8.1l-1.7 1.7" fill="none" stroke="#e37933" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>', extensions: ['html', 'htm'], languageIds: ['html'] },
  { key: 'md', color: '#7c9cb3', glyph: '<path d="M5.2 10.2V6.4l1.4 1.9 1.4-1.9v3.8" fill="none" stroke="#7c9cb3" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.4 6.4v3.8" stroke="#7c9cb3" stroke-width="1.2" stroke-linecap="round"/>', extensions: ['md', 'mdx', 'markdown'], languageIds: ['markdown'] },
  { key: 'py', color: '#4b8bbe', label: 'PY', extensions: ['py', 'pyi'], languageIds: ['python'] },
  { key: 'go', color: '#00add8', label: 'GO', extensions: ['go'], languageIds: ['go'] },
  { key: 'rs', color: '#d9a06a', label: 'RS', extensions: ['rs'], languageIds: ['rust'] },
  { key: 'java', color: '#d08b2c', label: 'JV', extensions: ['java'], languageIds: ['java'] },
  { key: 'c', color: '#599eff', label: 'C', extensions: ['c', 'h'], languageIds: ['c'] },
  { key: 'cpp', color: '#f34b7d', label: 'C+', extensions: ['cc', 'cpp', 'cxx', 'hpp', 'hh'], languageIds: ['cpp'] },
  { key: 'sh', color: '#89e051', glyph: '<path d="M5.4 6.5l1.5 1.6-1.5 1.6M8.5 9.9h2.3" fill="none" stroke="#89e051" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>', extensions: ['sh', 'bash', 'zsh', 'fish'], languageIds: ['shell', 'shellscript', 'bash'] },
  { key: 'yaml', color: '#d6b45f', label: 'Y', extensions: ['yaml', 'yml'], languageIds: ['yaml'] },
  { key: 'xml', color: '#d98f5a', label: 'X', extensions: ['xml', 'plist', 'xhtml'], languageIds: ['xml'] },
  // 三字符的 SQL 放不下，改用带行的「表」字形，反而更像数据库。
  { key: 'sql', color: '#e38c00', glyph: '<rect x="4.7" y="5.9" width="6.4" height="4.6" rx="0.8" fill="none" stroke="#e38c00" stroke-width="1.05"/><path d="M4.7 7.5h6.4M4.7 9.1h6.4" stroke="#e38c00" stroke-width="0.95"/>', extensions: ['sql'], languageIds: ['sql'] },
  { key: 'php', color: '#a97bff', label: 'P', extensions: ['php'], languageIds: ['php'] },
  { key: 'ruby', color: '#cc342d', label: 'R', extensions: ['rb', 'erb'], languageIds: ['ruby'] },
  { key: 'swift', color: '#f05138', label: 'S', extensions: ['swift'], languageIds: ['swift'] },
  { key: 'kotlin', color: '#a97bff', label: 'K', extensions: ['kt', 'kts'], languageIds: ['kotlin'] },
  { key: 'lua', color: '#51a0cf', label: 'L', extensions: ['lua'], languageIds: ['lua'] },
  { key: 'vue', color: '#41b883', label: 'V', extensions: ['vue'], languageIds: ['vue'] },
  { key: 'txt', color: '#8a8a8a', label: 'T', extensions: ['txt', 'log', 'text'], languageIds: ['plaintext'] },
  { key: 'image', color: '#a074c4', glyph: '<circle cx="6.1" cy="6.8" r="0.95" fill="#a074c4"/><path d="M4.6 10.4l1.8-2.2 1.3 1.5 1.1-1.3 1.5 2z" fill="#a074c4"/>', extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'bmp', 'ico'], languageIds: [] },

  // 有专属造型的文件名：这些是打开项目第一眼就会看到的文件，值得单独出图。
  { key: 'npm', color: '#cb3837', label: 'N', fileNames: ['package.json', 'package-lock.json'], extensions: [], languageIds: [] },
  { key: 'lock', color: '#8a8a8a', glyph: '<rect x="5.2" y="7.2" width="5" height="3.9" rx="0.9" fill="none" stroke="#8a8a8a" stroke-width="1.05"/><path d="M6.5 7.2V6.1a1.4 1.4 0 012.8 0v1.1" fill="none" stroke="#8a8a8a" stroke-width="1.05"/>', fileNames: ['yarn.lock', 'pnpm-lock.yaml', 'Cargo.lock', 'Gemfile.lock'], extensions: [], languageIds: [] },
  { key: 'git', color: '#f14e32', glyph: '<circle cx="5.4" cy="5.6" r="1.25" fill="none" stroke="#f14e32" stroke-width="1.05"/><circle cx="5.4" cy="10.6" r="1.25" fill="none" stroke="#f14e32" stroke-width="1.05"/><circle cx="10.3" cy="6.7" r="1.25" fill="none" stroke="#f14e32" stroke-width="1.05"/><path d="M5.4 6.85v2.5M6.6 6.4l2.5.2" fill="none" stroke="#f14e32" stroke-width="1.05"/>', fileNames: ['.gitignore', '.gitattributes', '.gitmodules'], extensions: [], languageIds: [] },
  { key: 'docker', color: '#2496ed', glyph: '<path d="M4.2 9.9V8.6h7.4c0 1.6-1 2.6-2.7 2.6H5.4a1.2 1.2 0 01-1.2-1.3z" fill="none" stroke="#2496ed" stroke-width="1.05" stroke-linejoin="round"/><path d="M5.8 8.6V7.4h1.3v1.2M7.8 8.6V7.4h1.3v1.2" fill="none" stroke="#2496ed" stroke-width="0.95"/>', fileNames: ['Dockerfile', 'docker-compose.yml', 'docker-compose.yaml', '.dockerignore'], extensions: [], languageIds: [] },
  { key: 'license', color: '#d4b26a', glyph: '<path d="M5.4 9.5l1.1 1.3 2-2.6" fill="none" stroke="#d4b26a" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.6 6.2h6.4" stroke="#d4b26a" stroke-width="1.05" stroke-linecap="round"/>', fileNames: ['LICENSE', 'LICENSE.md', 'LICENCE', 'COPYING'], extensions: [], languageIds: [] },
  { key: 'env', color: '#d9c93a', label: 'E', fileNames: ['.env', '.env.local', '.env.example'], extensions: ['env'], languageIds: [] },
  // tsconfig 与 .ts 同色会混淆，这里用深一点的蓝并带 TS 字标，靠文件名精确匹配命中。
  { key: 'tsconfig', color: '#5a9fd4', label: 'TS', fileNames: ['tsconfig.json', 'tsconfig.node.json'], extensions: [], languageIds: [] }
];

/** 目录：name → 图标键映射。展开态与收起态各一张图。 */
const FOLDERS = [
  { key: 'folder', color: '#dcb67a', open: false },
  { key: 'folder-open', color: '#dcb67a', open: true },
  { key: 'src', color: '#4b9fd5', open: false },
  { key: 'src-open', color: '#4b9fd5', open: true },
  { key: 'node', color: '#6bbf59', open: false },
  { key: 'node-open', color: '#6bbf59', open: true },
  { key: 'git', color: '#f14e32', open: false },
  { key: 'git-open', color: '#f14e32', open: true },
  { key: 'dist', color: '#9a9a9a', open: false },
  { key: 'dist-open', color: '#9a9a9a', open: true },
  { key: 'test', color: '#c586c0', open: false },
  { key: 'test-open', color: '#c586c0', open: true }
];

const FOLDER_NAMES = {
  src: 'src', lib: 'src', app: 'src',
  node_modules: 'node',
  dist: 'dist', build: 'dist', out: 'dist', '.next': 'dist', target: 'dist',
  test: 'test', tests: 'test', __tests__: 'test', spec: 'test',
  '.git': 'git'
};

// 目录定义的键统一带 folder- 前缀（与 iconDefinitions 对齐）。
// 早前版本漏了这个前缀，导致所有 folderNames 都指向不存在的定义，
// 于是每个目录都静默回退成默认文件夹——图标能显示，但分类全部失效。
const folderDefinitionKey = (key) => `folder-${key}`;

const FOLDER_NAMES_MAPPING = Object.fromEntries(
  Object.entries(FOLDER_NAMES).map(([name, key]) => [name, folderDefinitionKey(key)])
);

const FOLDER_NAMES_EXPANDED = Object.fromEntries(
  Object.entries(FOLDER_NAMES).map(([name, key]) => [name, `${folderDefinitionKey(key)}-open`])
);

await mkdir(iconRoot, { recursive: true });

// 通用文件与目录
await writeFile(path.join(iconRoot, 'file.svg'), fileIcon({ color: '#8a8a8a', label: '' }), 'utf8');
for (const folder of FOLDERS) {
  await writeFile(path.join(iconRoot, `folder-${folder.key}.svg`), folderIcon(folder), 'utf8');
}

// 语言与具名文件
const iconDefinitions = {};
const fileExtensions = {};
const fileNames = {};
const languageIds = {};

for (const language of LANGUAGES) {
  const svg = language.label
    ? fileIcon({ color: language.color, label: language.label })
    : glyphIcon({ color: language.color, glyph: language.glyph });
  await writeFile(path.join(iconRoot, `${language.key}.svg`), svg, 'utf8');

  iconDefinitions[language.key] = { iconPath: `./icons/${language.key}.svg` };
  for (const extension of language.extensions) fileExtensions[extension] = language.key;
  for (const languageId of language.languageIds) languageIds[languageId] = language.key;
  for (const fileName of language.fileNames ?? []) fileNames[fileName] = language.key;
}

// 目录定义
for (const folder of FOLDERS) {
  iconDefinitions[`folder-${folder.key}`] = { iconPath: `./icons/folder-${folder.key}.svg` };
}
iconDefinitions.file = { iconPath: './icons/file.svg' };

const manifest = {
  name: '内置图标',
  iconDefinitions,
  fileNames,
  fileExtensions,
  languageIds,
  folderNames: FOLDER_NAMES_MAPPING,
  folderNamesExpanded: FOLDER_NAMES_EXPANDED,
  file: 'file',
  folder: 'folder-folder',
  folderExpanded: 'folder-folder-open'
};

await writeFile(path.join(themeRoot, 'icon-theme.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log(`生成完成：${Object.keys(iconDefinitions).length} 个定义，${LANGUAGES.length} 个类型图标，${FOLDERS.length} 个目录图标`);
console.log(`输出目录：${path.relative(projectRoot, themeRoot)}`);
