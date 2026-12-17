import { describe, expect, it } from 'vitest';
import { zhT } from '../preFix/i18n/translate';
import { validateEntryName, validateEntryPath } from '../preFix/workbench/entry-name-validation';

describe('validateEntryName', () => {
  it('合法名称返回 null，非法名称返回 error 文案', () => {
    expect(validateEntryName('a.txt', zhT)).toBeNull();
    expect(validateEntryName('', zhT)?.severity).toBe('error');
    expect(validateEntryName('', zhT)?.message).toBe('文件名不能为空');
    expect(validateEntryName('a/b', zhT)?.message).toContain('/');
  });
});

describe('validateEntryPath', () => {
  it('允许相对子路径，拒绝非法段', () => {
    expect(validateEntryPath('a/b.ts', zhT)).toBeNull();
    expect(validateEntryPath('a/../b', zhT)?.severity).toBe('error');
    expect(validateEntryPath('a/b:c', zhT)?.message).toBe('路径中存在无效的文件夹或文件名');
  });
});
