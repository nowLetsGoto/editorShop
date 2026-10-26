import { describe, expect, it, vi } from 'vitest';
import {
  DocumentWatchManager,
  type DocumentWatchAdapter,
  type DocumentWatchRequest
} from '../preFix/workbench/document-watch-manager';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolvePromise: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => { resolvePromise = resolve; });
  return { promise, resolve: resolvePromise };
}

const request: DocumentWatchRequest = {
  documentId: 'document-1',
  uri: '/repo/src/file.ts',
  grantId: 'grant-1'
};

function makeAdapter(watch: (value: DocumentWatchRequest) => Promise<string>): {
  adapter: DocumentWatchAdapter;
  emitExternal: () => void;
  unsubscribe: ReturnType<typeof vi.fn>;
  unwatch: ReturnType<typeof vi.fn>;
  onExternal: ReturnType<typeof vi.fn>;
  watch: ReturnType<typeof vi.fn>;
} {
  let listener: (() => void) | undefined;
  const unsubscribe = vi.fn(() => { listener = undefined; });
  const onExternal = vi.fn((_documentId: string, callback: () => void) => {
    listener = callback;
    return unsubscribe;
  });
  const watchMock = vi.fn(watch);
  const unwatch = vi.fn(async (_watchId: string) => undefined);
  return {
    adapter: { onExternal, watch: watchMock, unwatch },
    emitExternal: () => listener?.(),
    unsubscribe,
    unwatch,
    onExternal,
    watch: watchMock
  };
}

describe('DocumentWatchManager', () => {
  it('unsubscribes immediately and releases a late watch after the document closes', async () => {
    const pendingWatch = deferred<string>();
    const fixture = makeAdapter(() => pendingWatch.promise);
    const manager = new DocumentWatchManager(fixture.adapter);
    let current = true;
    const onExternal = vi.fn();
    const onFailure = vi.fn();

    const watchPromise = manager.watch(request, () => current, onExternal, onFailure);
    expect(fixture.onExternal).toHaveBeenCalledTimes(1);
    expect(fixture.unsubscribe).not.toHaveBeenCalled();

    current = false;
    manager.close(request.documentId);
    expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);

    pendingWatch.resolve('late-watch-id');
    await watchPromise;
    expect(fixture.unwatch).toHaveBeenCalledWith('late-watch-id');
    expect(fixture.unwatch).toHaveBeenCalledTimes(1);
    expect(onFailure).not.toHaveBeenCalled();
    fixture.emitExternal();
    expect(onExternal).not.toHaveBeenCalled();
  });

  it('releases a late result if the document identity became stale before resolution', async () => {
    const pendingWatch = deferred<string>();
    const fixture = makeAdapter(() => pendingWatch.promise);
    const manager = new DocumentWatchManager(fixture.adapter);
    let current = true;

    const watchPromise = manager.watch(request, () => current, vi.fn(), vi.fn());
    current = false;
    pendingWatch.resolve('stale-watch-id');
    await watchPromise;

    expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.unwatch).toHaveBeenCalledWith('stale-watch-id');
  });

  it('deduplicates concurrent watch requests for one document', async () => {
    const pendingWatch = deferred<string>();
    const fixture = makeAdapter(() => pendingWatch.promise);
    const manager = new DocumentWatchManager(fixture.adapter);
    const onExternal = vi.fn();
    const onFailure = vi.fn();

    const first = manager.watch(request, () => true, onExternal, onFailure);
    const second = manager.watch(request, () => true, onExternal, onFailure);
    expect(fixture.onExternal).toHaveBeenCalledTimes(1);
    expect(fixture.watch).toHaveBeenCalledTimes(1);

    pendingWatch.resolve('active-watch-id');
    await Promise.all([first, second]);
    expect(onFailure).not.toHaveBeenCalled();
    fixture.emitExternal();
    expect(onExternal).toHaveBeenCalledTimes(1);

    manager.close(request.documentId);
    expect(fixture.unsubscribe).toHaveBeenCalledTimes(1);
    expect(fixture.unwatch).toHaveBeenCalledWith('active-watch-id');
  });
});
