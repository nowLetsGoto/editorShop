export type MainLayoutMode = 'editor' | 'diff-workspace' | 'details';

/** Select a main-area grid matching its direct child structure. */
export function mainLayoutMode(detailsOpen: boolean, diffWorkspaceOpen: boolean): MainLayoutMode {
  if (detailsOpen) return 'details';
  if (diffWorkspaceOpen) return 'diff-workspace';
  return 'editor';
}
