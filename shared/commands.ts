export const COMMANDS = { openFile: 'file.open', openFolder: 'folder.open', save: 'file.save', saveAs: 'file.saveAs', find: 'editor.find', undo: 'editor.undo', redo: 'editor.redo' } as const;
export type CommandId = typeof COMMANDS[keyof typeof COMMANDS];
