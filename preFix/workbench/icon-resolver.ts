import type { IconQuery, IconTheme } from '../../shared/icon-theme';

/**
 * 图标解析：一次查询 → 一个 icon:// URL。
 *
 * 抽成纯函数是刻意的：三级查找的边界条件（精确名压过扩展名、大小写、多段扩展名、
 * 目录展开态、缺失回退链）最容易写错，纯函数才能低成本覆盖；
 * 组件只管把拿到的 URL 画出来，不参与任何判定。
 *
 * 回退链自上而下，任一层命中即止：
 *   文件 → fileNames → fileExtensions → languageIds → defaults.file
 *   目录 → (展开 ? folderNamesExpanded : folderNames) → defaults.folder
 */
export function resolveIconUrl(
  theme: IconTheme | undefined,
  query: IconQuery,
  /** 语言 id 由调用方提供（复用现有 languageFor），解析器不自己猜扩展名对应的语言。 */
  languageId?: string
): string | undefined {
  if (!theme) return undefined;

  const base = baseName(query.path);
  const definitionKey = query.kind === 'folder'
    ? resolveFolderKey(theme, base, query.expanded === true)
    : resolveFileKey(theme, base, languageId);

  if (!definitionKey) return undefined;
  return theme.definitions[definitionKey]?.url;
}

/** 目录：展开态与收起态各自一张表，展开态缺失时回落收起态。 */
function resolveFolderKey(theme: IconTheme, name: string, expanded: boolean): string | undefined {
  const expandedKey = expanded ? theme.folderNamesExpanded[name] : undefined;
  return expandedKey ?? theme.folderNames[name] ?? (expanded ? theme.defaults.folderExpanded : theme.defaults.folder);
}

/** 文件：精确文件名 → 扩展名 → 语言 id → 默认文件图标。 */
function resolveFileKey(theme: IconTheme, name: string, languageId?: string): string | undefined {
  // 文件名精确匹配放最前：package.json 必须压过 .json 扩展名，否则项目根目录里
  // 最显眼的两个文件会被画成通用的 JSON 图标。
  const byName = theme.fileNames[name];
  if (byName) return byName;

  const extension = extensionOf(name);
  if (extension) {
    const byExtension = theme.fileExtensions[extension];
    if (byExtension) return byExtension;
  }

  if (languageId) {
    const byLanguage = theme.languageIds[languageId];
    if (byLanguage) return byLanguage;
  }

  return theme.defaults.file;
}

/** 取最后一段路径；同时接受 / 与 \，因为 Git 面板给的是仓库相对路径、文件树给的是绝对路径。 */
function baseName(path: string): string {
  const index = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return index === -1 ? path : path.slice(index + 1);
}

/**
 * 取最后一段扩展名并转小写：`a.b.spec.TS` → `ts`。
 * 点文件（`.gitignore`）没有扩展名，返回空串——它应该由 fileNames 精确匹配处理，
 * 而不是被当成扩展名为 gitignore 的普通文件。
 */
function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}
