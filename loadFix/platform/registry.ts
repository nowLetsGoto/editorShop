import { app } from 'electron';
import { linuxProfile } from './linux/profile';
import { macOSProfile } from './macos/profile';
import { windowsProfile } from './windows/profile';
import type { PlatformProfile } from './contracts';

export const platformProfile: PlatformProfile = process.platform === 'darwin'
  ? macOSProfile
  : process.platform === 'win32'
    ? windowsProfile
    : linuxProfile;

if (process.platform !== 'darwin' && process.platform !== 'win32' && process.platform !== 'linux') {
  throw new Error(`不支持的桌面平台：${process.platform}`);
}

export function recoveryDirectory(): string {
  return platformProfile.appDataDirectory(app.getPath('userData'));
}
