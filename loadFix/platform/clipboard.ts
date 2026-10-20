import { clipboard } from 'electron';

export interface ClipboardAdapter {
  writeText(text: string): void;
  readText(): string;
}

export const clipboardAdapter: ClipboardAdapter = {
  writeText(text) {
    clipboard.writeText(text);
  },
  readText() {
    return clipboard.readText();
  }
};
