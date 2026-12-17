import { describe, expect, it } from 'vitest';
import { zhT } from '../preFix/i18n/translate';
import { validateEntryName } from '../preFix/workbench/entry-name-validation';

describe('validateEntryName', () => {
  it('合法名称返回 null，非法名称返回 error 文案', () => {
    expect(validateEntryName('a.txt', zhT)).toBeNull();
    expect(validateEntryName('', zhT)?.severity).toBe('error');
    expect(validateEntryName('', zhT)?.message).toBe('文件名不能为空');
    expect(validateEntryName('a/b', zhT)?.message).toContain('/');
  });
});
