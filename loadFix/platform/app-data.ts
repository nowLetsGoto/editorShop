import { recoveryDirectory } from './registry';
import type { AppDataAdapter } from './contracts';

export const appDataAdapter: AppDataAdapter = {
  root: recoveryDirectory
};
