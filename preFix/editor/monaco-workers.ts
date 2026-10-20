import type * as monaco from 'monaco-editor';

export type MonacoInstance = typeof monaco;

export function configureMonacoWorkers(): void {
  self.MonacoEnvironment = {
    getWorker(_workerId: string, label: string): Worker {
      return new Worker(
        new URL('monaco-editor/esm/vs/editor/editor.worker.js', import.meta.url),
        { type: 'module', name: label }
      );
    }
  };
}
