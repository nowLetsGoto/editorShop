import { describe, expect, it } from 'vitest';
import { nameSelectionRange, nextNameSelectionSegment } from '../preFix/workbench/entry-name-selection';

describe('nameSelectionRange', () => {
  it('文件默认选中主文件名、不选扩展名', () => {
    expect(nameSelectionRange('button.tsx', 'prefix', false)).toEqual({ start: 0, end: 6 });
  });

  it('后缀段只选扩展名', () => {
    expect(nameSelectionRange('button.tsx', 'suffix', false)).toEqual({ start: 7, end: 10 });
  });

  it('全名段、目录、无扩展名与点文件都全选', () => {
    expect(nameSelectionRange('button.tsx', 'all', false)).toEqual({ start: 0, end: 10 });
    expect(nameSelectionRange('button.tsx', 'prefix', true)).toEqual({ start: 0, end: 10 });
    expect(nameSelectionRange('README', 'prefix', false)).toEqual({ start: 0, end: 6 });
    expect(nameSelectionRange('.gitignore', 'prefix', false)).toEqual({ start: 0, end: 10 });
  });
});

describe('nextNameSelectionSegment', () => {
  it('prefix → all → suffix → prefix 循环', () => {
    expect(nextNameSelectionSegment('prefix')).toBe('all');
    expect(nextNameSelectionSegment('all')).toBe('suffix');
    expect(nextNameSelectionSegment('suffix')).toBe('prefix');
  });
});
