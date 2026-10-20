import fs from 'node:fs';
import type { WatchAdapter } from './contracts';
export const watchAdapter: WatchAdapter = { watch(uri, callback) { const watcher = fs.watch(uri, (event) => callback(event === 'rename' ? 'deleted' : 'changed')); return () => watcher.close(); } };
