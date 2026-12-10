export type MainLayoutMode = 'editor' | 'diff-workspace';

/** Select a main-area grid matching its direct child structure. */
export function mainLayoutMode(diffWorkspaceOpen: boolean): MainLayoutMode {
  return diffWorkspaceOpen ? 'diff-workspace' : 'editor';
}
