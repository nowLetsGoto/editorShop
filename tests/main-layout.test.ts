import { describe, expect, it } from 'vitest';
import { mainLayoutMode } from '../preFix/workbench/main-layout';

describe('main area layout mode', () => {
  it('uses a full-height workspace track for a diff pair without changing other routes', () => {
    expect(mainLayoutMode(false, true)).toBe('diff-workspace');
    expect(mainLayoutMode(false, false)).toBe('editor');
    expect(mainLayoutMode(true, true)).toBe('details');
  });
});
