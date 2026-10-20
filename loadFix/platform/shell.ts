import { shell } from 'electron';

export interface ShellAdapter {
  showItemInFolder(uri: string): void;
  trashItem(uri: string): Promise<void>;
}

export const shellAdapter: ShellAdapter = {
  showItemInFolder(uri) {
    shell.showItemInFolder(uri);
  },
  async trashItem(uri) {
    await shell.trashItem(uri);
  }
};
