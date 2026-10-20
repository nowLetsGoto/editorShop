import path from 'node:path';
import type { PlatformProfile } from '../contracts';

export const windowsProfile: PlatformProfile = {
  id: 'windows',
  path: {
    normalize: (uri) => path.win32.resolve(uri),
    same: (left, right) => path.win32.resolve(left).toLowerCase() === path.win32.resolve(right).toLowerCase(),
    inside(root, target) {
      const relative = path.win32.relative(path.win32.resolve(root), path.win32.resolve(target));
      return relative === '' || (!relative.startsWith('..') && !path.win32.isAbsolute(relative));
    }
  },
  shortcut: { modifier: () => 'Control' },
  window: { width: 1280, height: 820, minWidth: 900, minHeight: 600 },
  appDataDirectory: (userData) => path.win32.join(userData, 'recovery')
};
