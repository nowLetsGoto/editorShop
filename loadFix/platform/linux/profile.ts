import path from 'node:path';
import type { PlatformProfile } from '../contracts';

export const linuxProfile: PlatformProfile = {
  id: 'linux',
  path: {
    normalize: (uri) => path.posix.resolve(uri),
    same: (left, right) => path.posix.resolve(left) === path.posix.resolve(right),
    inside(root, target) {
      const relative = path.posix.relative(path.posix.resolve(root), path.posix.resolve(target));
      return relative === '' || (!relative.startsWith('..') && !path.posix.isAbsolute(relative));
    }
  },
  shortcut: { modifier: () => 'Control' },
  window: { width: 1280, height: 820, minWidth: 900, minHeight: 600 },
  appDataDirectory: (userData) => path.posix.join(userData, 'recovery')
};
