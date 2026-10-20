import type { ExternalChange } from '../../shared/protocol';
import { watchAdapter } from '../platform/watch';
export class WatchService { subscribe(documentId: string, uri: string, listener: (event: ExternalChange) => void): () => void { return watchAdapter.watch(uri, (kind) => listener({ documentId, kind })); } }
