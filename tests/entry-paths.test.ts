import { describe, expect, it } from 'vitest';
import { childUri, createTargetDirectory, isSameOrInside, parentOf } from '../preFix/workbench/entry-paths';

describe('isSameOrInside', () => {
  it('自身与子路径都算在内', () => {
    expect(isSameOrInside('/a/b', '/a/b')).toBe(true);
    expect(isSameOrInside('/a/b', '/a/b/c.txt')).toBe(true);
  });

  it('前缀相同的兄弟路径不算在内', () => {
    // 裸 startsWith 会把 /a/bc 误判为在 /a/b 内
    expect(isSameOrInside('/a/b', '/a/bc')).toBe(false);
    expect(isSameOrInside('/a/b', '/a/bc/d')).toBe(false);
  });

  it('兼容反斜杠分隔符', () => {
    expect(isSameOrInside('C:\\a\\b', 'C:\\a\\b\\c.txt')).toBe(true);
    expect(isSameOrInside('C:\\a\\b', 'C:\\a\\bc')).toBe(false);
  });

  it('父路径不在目标路径内时返回 false', () => {
    expect(isSameOrInside('/a/b/c', '/a/b')).toBe(false);
    expect(isSameOrInside('/a', '/b')).toBe(false);
  });
});

describe('parentOf', () => {
  it('取文件所在目录', () => {
    expect(parentOf('/a/b/c.txt')).toBe('/a/b');
  });

  it('根目录返回自身', () => {
    expect(parentOf('/')).toBe('/');
  });

  it('带尾分隔符时去掉最后一段', () => {
    expect(parentOf('/a/b/')).toBe('/a/b');
  });

  it('兼容反斜杠', () => {
    expect(parentOf('C:\\a\\b.txt')).toBe('C:\\a');
  });
});

describe('createTargetDirectory', () => {
  const dir = (uri: string) => ({ uri, type: 'directory' as const });
  const file = (uri: string) => ({ uri, type: 'file' as const });

  it('定位到目录时建在该目录内部', () => {
    expect(createTargetDirectory('/w', dir('/w/src'))).toBe('/w/src');
  });

  it('定位到文件时建在其所在目录（同级）', () => {
    expect(createTargetDirectory('/w', file('/w/src/a.ts'))).toBe('/w/src');
  });

  it('没有定位时落在根目录', () => {
    expect(createTargetDirectory('/w')).toBe('/w');
    expect(createTargetDirectory('/w', undefined)).toBe('/w');
  });
});

describe('childUri', () => {
  it('斜杠路径拼接子条目', () => {
    expect(childUri('/w', 'src')).toBe('/w/src');
    expect(childUri('/w/', 'src')).toBe('/w/src');
  });

  it('反斜杠路径沿用反斜杠分隔符', () => {
    expect(childUri('C:\\w', 'src')).toBe('C:\\w\\src');
  });
});
