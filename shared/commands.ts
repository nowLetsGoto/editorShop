export const COMMANDS = {
  openFile: 'file.open',
  openFolder: 'folder.open',
  newWindow: 'window.new',
  save: 'file.save',
  saveAs: 'file.saveAs',
  find: 'editor.find',
  splitEditor: 'editor.split',
  undo: 'editor.undo',
  redo: 'editor.redo'
} as const;
export type CommandId = typeof COMMANDS[keyof typeof COMMANDS];
