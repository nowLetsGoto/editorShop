import { describe, expect, it } from 'vitest';
import { linuxProfile } from '../loadFix/platform/linux/profile';
import { macOSProfile } from '../loadFix/platform/macos/profile';
import { windowsProfile } from '../loadFix/platform/windows/profile';

describe('platform profiles', () => {
  it('keeps platform-specific shortcut modifiers isolated', () => {
    expect(macOSProfile.shortcut.modifier()).toBe('Meta');
    expect(windowsProfile.shortcut.modifier()).toBe('Control');
    expect(linuxProfile.shortcut.modifier()).toBe('Control');
  });

  it('compares Windows paths case-insensitively and respects drive boundaries', () => {
    expect(windowsProfile.path.same('C:\\Work\\App.ts', 'c:\\work\\app.ts')).toBe(true);
    expect(windowsProfile.path.inside('C:\\Work', 'C:\\Work\\App.ts')).toBe(true);
    expect(windowsProfile.path.inside('C:\\Work', 'C:\\Workspace\\App.ts')).toBe(false);
    expect(windowsProfile.path.inside('C:\\Work', 'D:\\Work\\App.ts')).toBe(false);
  });

  it('keeps POSIX path case sensitivity on macOS and Linux', () => {
    expect(macOSProfile.path.same('/work/File.ts', '/work/file.ts')).toBe(false);
    expect(linuxProfile.path.inside('/work', '/work/src/App.ts')).toBe(true);
    expect(linuxProfile.path.inside('/work', '/workspace/App.ts')).toBe(false);
  });
});
