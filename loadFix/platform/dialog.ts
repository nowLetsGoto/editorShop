import { dialog } from 'electron';
import type { DialogAdapter } from './contracts';
export const dialogAdapter: DialogAdapter = {
  async chooseFiles() {
    const result = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] });
    return result.canceled ? [] : result.filePaths;
  },
  async chooseFolder() {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0] ?? null;
  },
  async chooseSaveTarget(initial) {
    const result = await dialog.showSaveDialog({ defaultPath: initial });
    return result.canceled ? null : result.filePath ?? null;
  }
};
