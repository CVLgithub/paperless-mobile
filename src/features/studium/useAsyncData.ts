import { useCallback, useEffect, useRef, useState } from 'react';
import { describeApiError } from '../../api/client';
import { appResponseCache, type CacheOptions } from '../../lib/responseCache';
import { useSessionScope } from '../../state/AuthContext';

export interface AsyncCacheOptions extends CacheOptions {
  /** Cache key within the active session scope. Omit to disable response caching. */
  cacheKey?: string;
}

interface LoadState<T> {
  /** the loader whose result `data` is */
  source: unknown;
  nonce: number;
  data: T | undefined;
  error: string | null;
  /** HTTP status of the last error (403 texts), 0 = none/unknown */
  status: number;
}

export interface AsyncData<T> {
  /** last loaded or cached value; stays while a newer request runs (no flicker on reloads) */
  data: T | undefined;
  error: string | null;
  errorStatus: number;
  /** a request for the current loader is running */
  loading: boolean;
  /** loads again with the same loader (forces fresh network fetch) */
  reload: () => void;
  /** local update after a write (updates both state and cache) */
  mutate: (update: (previous: T | undefined) => T | undefined) => void;
}

/**
 * Loads data with a memoised loader (`useCallback` with the revision and the
 * parameters in its deps). `null` = nothing to load.
 *
 * When `cache.cacheKey` is given, renders immediately from the account-scoped
 * SWR cache (memory + cold-start hydrated AsyncStorage), deduplicates in-flight
 * requests, and revalidates in the background when stale or invalidated.
 */
export function useAsyncData<T>(
  load: (() => Promise<T>) | null,
  fallbackError = 'Laden fehlgeschlagen.',
  cache?: AsyncCacheOptions,
): AsyncData<T> {
  const scope = useSessionScope();
  const cacheKey = cache?.cacheKey;
  const staleTimeMs = cache?.staleTimeMs;
  const persist = cache?.persist;
  const tagsRef = useRef(cache?.tags);
  useEffect(() => {
    tagsRef.current = cache?.tags;
  }, [cache?.tags]);

  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<LoadState<T>>(() => {
    const cached = cacheKey && scope ? appResponseCache.peek<T>(scope, cacheKey) : undefined;
    return { source: null, nonce: -1, data: cached, error: null, status: 0 };
  });

  useEffect(() => {
    if (!load) return;
    let alive = true;
    const run =
      cacheKey && scope
        ? appResponseCache.fetch<T>(scope, cacheKey, load, {
            staleTimeMs,
            tags: tagsRef.current,
            persist,
            force: nonce > 0,
          })
        : load();

    run.then(
      (data) => {
        if (alive) setState({ source: load, nonce, data, error: null, status: 0 });
      },
      (error: unknown) => {
        if (!alive) return;
        const status = typeof (error as { status?: unknown })?.status === 'number' ? (error as { status: number }).status : 0;
        setState((previous) => ({
          source: load,
          nonce,
          data: previous.data,
          error: [fallbackError, describeApiError(error, '')].filter(Boolean).join(' '),
          status,
        }));
      },
    );
    return () => {
      alive = false;
    };
  }, [load, nonce, fallbackError, cacheKey, scope, staleTimeMs, persist]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const mutate = useCallback(
    (update: (previous: T | undefined) => T | undefined) =>
      setState((previous) => {
        const base = previous.data ?? (cacheKey && scope ? appResponseCache.peek<T>(scope, cacheKey) : undefined);
        const next = update(base);
        if (cacheKey && scope && next !== undefined) {
          appResponseCache.set(scope, cacheKey, next, {
            staleTimeMs,
            tags: tagsRef.current,
            persist,
          });
        }
        return { ...previous, data: next };
      }),
    [cacheKey, scope, staleTimeMs, persist],
  );

  const current = state.source === load && state.nonce === nonce;
  const cachedForKey = cacheKey && scope ? appResponseCache.peek<T>(scope, cacheKey) : undefined;
  const resolvedData = current ? state.data : (cachedForKey ?? state.data);

  return {
    data: resolvedData,
    error: current ? state.error : null,
    errorStatus: current ? state.status : 0,
    loading: !!load && !current,
    reload,
    mutate,
  };
}
