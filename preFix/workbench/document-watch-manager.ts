export interface DocumentWatchRequest {
  documentId: string;
  uri: string;
  grantId: string;
}

export interface DocumentWatchAdapter {
  onExternal(documentId: string, listener: () => void): () => void;
  watch(request: DocumentWatchRequest): Promise<string>;
  unwatch(watchId: string): Promise<void>;
}

interface ActiveWatch {
  request: DocumentWatchRequest;
  watchId: string;
  unsubscribe: () => void;
}

interface PendingWatch {
  request: DocumentWatchRequest;
  cancelled: boolean;
  unsubscribe: () => void;
  promise: Promise<void>;
}

/** Tracks pending and active filesystem watches so late IPC results are always released. */
function sameRequest(left: DocumentWatchRequest, right: DocumentWatchRequest): boolean {
  return left.documentId === right.documentId && left.uri === right.uri && left.grantId === right.grantId;
}

export class DocumentWatchManager {
  private readonly active = new Map<string, ActiveWatch>();
  private readonly pending = new Map<string, PendingWatch>();

  constructor(private readonly adapter: DocumentWatchAdapter) {}

  async watch(
    request: DocumentWatchRequest,
    isCurrent: () => boolean,
    onExternal: () => void,
    onFailure: () => void
  ): Promise<void> {
    const { documentId } = request;
    const active = this.active.get(documentId);
    if (active) {
      if (sameRequest(active.request, request) && isCurrent()) return;
      this.close(documentId);
      if (!isCurrent()) return;
    }

    const existingPending = this.pending.get(documentId);
    if (existingPending) {
      if (sameRequest(existingPending.request, request) && isCurrent()) {
        await existingPending.promise;
        return;
      }
      this.close(documentId);
      if (!isCurrent()) return;
    }

    const unsubscribe = this.adapter.onExternal(documentId, onExternal);
    const entry: PendingWatch = {
      request,
      cancelled: false,
      unsubscribe,
      promise: Promise.resolve()
    };
    this.pending.set(documentId, entry);
    entry.promise = this.startWatch(request, entry, isCurrent, onFailure);
    await entry.promise;
  }

  /** Cancel pending listeners immediately and release active host subscriptions. */
  close(documentId: string): void {
    const pending = this.pending.get(documentId);
    if (pending) {
      pending.cancelled = true;
      pending.unsubscribe();
      this.pending.delete(documentId);
    }

    const active = this.active.get(documentId);
    if (!active) return;
    this.active.delete(documentId);
    active.unsubscribe();
    void this.adapter.unwatch(active.watchId).catch(() => undefined);
  }

  /** Release every subscription when the owning renderer is torn down. */
  dispose(): void {
    const documentIds = new Set([...this.pending.keys(), ...this.active.keys()]);
    for (const documentId of documentIds) this.close(documentId);
  }

  private async startWatch(
    request: DocumentWatchRequest,
    entry: PendingWatch,
    isCurrent: () => boolean,
    onFailure: () => void
  ): Promise<void> {
    try {
      const watchId = await this.adapter.watch(request);
      const stillCurrent = !entry.cancelled
        && this.pending.get(request.documentId) === entry
        && isCurrent();
      if (!stillCurrent) {
        entry.unsubscribe();
        await this.adapter.unwatch(watchId).catch(() => undefined);
        return;
      }
      this.active.set(request.documentId, { request, watchId, unsubscribe: entry.unsubscribe });
    } catch {
      entry.unsubscribe();
      if (!entry.cancelled && this.pending.get(request.documentId) === entry && isCurrent()) onFailure();
    } finally {
      if (this.pending.get(request.documentId) === entry) this.pending.delete(request.documentId);
    }
  }
}
