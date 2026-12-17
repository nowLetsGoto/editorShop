import { checkEntryName, checkEntryPath } from '../../shared/entry-name';
import type { Translate } from '../i18n/translate';

/** 输入框下展示的校验结果；error 会阻止提交，warning 仅提示。 */
export interface NameValidation {
  message: string;
  severity: 'error' | 'warning';
}

/**
 * 把共享名称规则翻译成当前语言的提示。
 * 规则只维护在 shared/entry-name 一处，这里只做「问题码 → 文案」的映射。
 */
export function validateEntryName(name: string, t: Translate): NameValidation | null {
  return describeIssue(checkEntryName(name), t);
}

/** 新建条目的路径校验：允许相对子路径（a/b.ts），复用同一份文案映射。 */
export function validateEntryPath(name: string, t: Translate): NameValidation | null {
  return describeIssue(checkEntryPath(name), t);
}

function describeIssue(
  issue: ReturnType<typeof checkEntryName> | ReturnType<typeof checkEntryPath>,
  t: Translate
): NameValidation | null {
  if (!issue) return null;
  switch (issue.code) {
    case 'empty':
      return { message: t('dialog.nameEmpty'), severity: 'error' };
    case 'whitespaceOnly':
      return { message: t('dialog.nameWhitespaceOnly'), severity: 'error' };
    case 'startsWithSlash':
      return { message: t('dialog.nameStartsWithSlash'), severity: 'error' };
    case 'dot':
      return { message: t('dialog.nameDot'), severity: 'error' };
    case 'edgeWhitespace':
      return { message: t('dialog.nameEdgeWhitespace'), severity: 'error' };
    case 'slash':
      return { message: t('dialog.nameSlash'), severity: 'error' };
    case 'reservedChar':
      return { message: t('dialog.nameReservedChar'), severity: 'error' };
    case 'tooLong':
      return { message: t('dialog.nameTooLong'), severity: 'error' };
    case 'invalidSegment':
      return { message: t('dialog.nameInvalidSegment'), severity: 'error' };
    case 'tooLongPath':
      return { message: t('dialog.nameTooLongPath'), severity: 'error' };
    default:
      return null;
  }
}
