import { describe, expect, it } from 'vitest';
import { languageIdForPath } from '../shared/language-id';

describe('语言 id 映射', () => {
  it('按扩展名映射常见语言', () => {
    expect(languageIdForPath('/repo/a.ts')).toBe('typescript');
    expect(languageIdForPath('/repo/a.tsx')).toBe('typescript');
    expect(languageIdForPath('/repo/a.mjs')).toBe('javascript');
    expect(languageIdForPath('/repo/a.json')).toBe('json');
    expect(languageIdForPath('/repo/a.md')).toBe('markdown');
  });

  it('未知扩展名与无扩展名回退 plaintext', () => {
    expect(languageIdForPath('/repo/a.xyz')).toBe('plaintext');
    expect(languageIdForPath('/repo/Makefile')).toBe('plaintext');
  });
});
