import { describe, expect, it } from 'vitest';
import { fileIconColor, fileIconKind } from '../preFix/workbench/file-icon';

describe('fileIconKind', () => {
  it('按扩展名分类', () => {
    expect(fileIconKind('src/App.tsx')).toBe('code');
    expect(fileIconKind('styles/main.scss')).toBe('style');
    expect(fileIconKind('package.json')).toBe('data');
    expect(fileIconKind('README.md')).toBe('doc');
    expect(fileIconKind('assets/logo.png')).toBe('image');
  });

  it('扩展名大小写不敏感', () => {
    expect(fileIconKind('A.TS')).toBe('code');
    expect(fileIconKind('photo.JPEG')).toBe('image');
  });

  it('取最后一段扩展名，多点文件名不会误判', () => {
    expect(fileIconKind('a.b.spec.ts')).toBe('code');
    expect(fileIconKind('archive.tar.gz')).toBe('plain');
  });

  it('点文件按配置类着色，而不是灰掉', () => {
    expect(fileIconKind('.prettierignore')).toBe('data');
    expect(fileIconKind('config/.eslintrc')).toBe('data');
  });

  it('无扩展名与结尾带点的文件退回 plain', () => {
    expect(fileIconKind('LICENSE')).toBe('plain');
    expect(fileIconKind('weird.')).toBe('plain');
  });

  it('未知扩展名不猜测', () => {
    expect(fileIconKind('binary.xyz')).toBe('plain');
  });
});

describe('fileIconColor', () => {
  it('同类别同色，不同类别不同色', () => {
    expect(fileIconColor('a.ts')).toBe(fileIconColor('b.tsx'));
    expect(fileIconColor('a.ts')).not.toBe(fileIconColor('a.css'));
  });
});
