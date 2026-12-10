import { describe, expect, it } from 'vitest';
import { mainLayoutMode } from '../preFix/workbench/main-layout';

describe('main area layout mode', () => {
  it('only switches to the full-height workspace track for a diff pair', () => {
    expect(mainLayoutMode(true)).toBe('diff-workspace');
    expect(mainLayoutMode(false)).toBe('editor');
  });
});
