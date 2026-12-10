import { describe, expect, it } from 'vitest';
import { defaultPreferences } from '../shared/protocol';
import { toMonacoOptions } from '../preFix/editor/monaco-options';

describe('toMonacoOptions', () => {
  it('maps booleans to on/off strings and keeps numeric fields as-is', () => {
    expect(toMonacoOptions({
      fontSize: 18,
      wordWrap: true,
      lineNumbers: false,
      tabSize: 2,
      theme: 'default',
      gitBlameInline: true,
      autoSave: 'onBlur',
      locale: 'zh-CN'
    })).toEqual({ fontSize: 18, wordWrap: 'on', lineNumbers: 'off', tabSize: 2 });
  });

  it('turns both switches off when disabled', () => {
    expect(toMonacoOptions({ ...defaultPreferences, wordWrap: false, lineNumbers: false }))
      .toEqual({ fontSize: 14, wordWrap: 'off', lineNumbers: 'off', tabSize: 4 });
  });

  it('matches the defaults shipped in shared', () => {
    expect(toMonacoOptions(defaultPreferences))
      .toEqual({ fontSize: 14, wordWrap: 'off', lineNumbers: 'on', tabSize: 4 });
  });
});
