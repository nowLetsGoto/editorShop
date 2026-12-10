import { describe, expect, it } from 'vitest';
import { globToRegExp, matchesGlob, toPosixPath } from '../loadFix/extensions/glob';

describe('glob 匹配', () => {
  it('**/ 允许零层目录', () => {
    expect(matchesGlob('a.ts', '**/*.ts')).toBe(true);
    expect(matchesGlob('src/a.ts', '**/*.ts')).toBe(true);
    expect(matchesGlob('src/deep/a.ts', '**/*.ts')).toBe(true);
    expect(matchesGlob('src/a.js', '**/*.ts')).toBe(false);
  });

  it('* 不跨目录，? 匹配单字符', () => {
    expect(matchesGlob('a.ts', '*.ts')).toBe(true);
    expect(matchesGlob('src/a.ts', '*.ts')).toBe(false);
    expect(matchesGlob('a1.ts', 'a?.ts')).toBe(true);
    expect(matchesGlob('a12.ts', 'a?.ts')).toBe(false);
  });

  it('支持 {a,b} 与目录前缀', () => {
    expect(matchesGlob('src/a.ts', '**/*.{ts,js}')).toBe(true);
    expect(matchesGlob('src/a.js', '**/*.{ts,js}')).toBe(true);
    expect(matchesGlob('src/a.md', '**/*.{ts,js}')).toBe(false);
    expect(matchesGlob('src/a/b.ts', 'src/**')).toBe(true);
    expect(matchesGlob('test/a.ts', 'src/**')).toBe(false);
  });

  it('排除规则能命中 node_modules', () => {
    const exclude = globToRegExp('**/node_modules/**');
    expect(exclude.test('node_modules/a.js')).toBe(true);
    expect(exclude.test('packages/x/node_modules/a.js')).toBe(true);
    expect(exclude.test('src/a.js')).toBe(false);
  });

  it('反斜杠路径先归一化', () => {
    expect(toPosixPath('src\\a.ts')).toBe('src/a.ts');
  });
});
