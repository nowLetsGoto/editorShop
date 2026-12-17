export const ENTRY_NAME_MAX_BYTES = 255;
/** 多段相对路径（如 a/b/c.ts）的总长度上限，挡住异常输入。 */
export const ENTRY_PATH_MAX_BYTES = 1024;

/** 名称/路径不合法的问题码：主进程据此抛错，渲染层据此映射本地化文案。 */
export type EntryNameIssueCode =
  | 'empty'
  | 'whitespaceOnly'
  | 'startsWithSlash'
  | 'dot'
  | 'edgeWhitespace'
  | 'slash'
  | 'reservedChar'
  | 'tooLong'
  | 'invalidSegment'
  | 'tooLongPath';

/**
 * 名称规范化，对齐 VS Code `getWellFormedFileName`：
 * 先去掉首尾制表符，再去掉尾部的路径分隔符。普通空格不在这里动——
 * 首尾空格仍由校验报错，避免把用户输入悄悄改掉。
 */
export function normalizeEntryName(value: string): string {
  const withoutTabs = value.replace(/^\t+|\t+$/g, '');
  return withoutTabs.replace(/[\\/]+$/, '');
}

/**
 * 跨平台安全的文件名校验（纯函数，主进程与渲染层共用口径）：
 * 宁可严格，也不要让一个在 macOS 合法、到 Windows 就炸的名字落盘。
 * 入参按原样传入；调用方提交前可先用 normalizeEntryName 规范化。
 */
export function checkEntryName(name: string): { code: EntryNameIssueCode } | null {
  if (name.length === 0) return { code: 'empty' };
  if (/^\s+$/.test(name)) return { code: 'whitespaceOnly' };
  if (name === '.' || name === '..') return { code: 'dot' };
  if (name[0] === '/' || name[0] === '\\') return { code: 'startsWithSlash' };
  if (name !== name.trim()) return { code: 'edgeWhitespace' };
  if (/[/\\\0]/.test(name)) return { code: 'slash' };
  if (/[:*?"<>|]/.test(name)) return { code: 'reservedChar' };
  if (new TextEncoder().encode(name).length > ENTRY_NAME_MAX_BYTES) return { code: 'tooLong' };
  return null;
}

/**
 * 按 / 或 \ 拆分相对路径；只用于已经通过 checkEntryPath 的输入。
 * 连续分隔符会被过滤掉（校验阶段已拒绝空段，这里只是防御）。
 */
export function splitEntryPath(path: string): string[] {
  return path.split(/[\\/]/).filter((segment) => segment.length > 0);
}

/**
 * 多段相对路径校验（新建条目用，对齐 VS Code 允许 `a/b.ts` 的行为）：
 * - 单段时完全复用 checkEntryName，报错文案与既有行为一致；
 * - 多段时禁止以分隔符开头（绝对路径）、空段、`.`/`..` 段，
 *   每一段单独按单段规则校验（长度上限按段算，总长度另有上限）。
 */
export function checkEntryPath(input: string): { code: EntryNameIssueCode } | null {
  const name = normalizeEntryName(input);
  if (name.length === 0) return { code: 'empty' };
  if (/^\s+$/.test(name)) return { code: 'whitespaceOnly' };
  if (name[0] === '/' || name[0] === '\\') return { code: 'startsWithSlash' };

  const rawSegments = name.split(/[\\/]/);
  if (rawSegments.length === 1) return checkEntryName(rawSegments[0]);

  if (new TextEncoder().encode(name).length > ENTRY_PATH_MAX_BYTES) return { code: 'tooLongPath' };
  for (const segment of rawSegments) {
    // 空段（a//b）、`.`、`..`、以及任何不合法的段统一报「路径段无效」。
    if (segment.length === 0 || segment === '.' || segment === '..' || checkEntryName(segment)) {
      return { code: 'invalidSegment' };
    }
  }
  return null;
}
