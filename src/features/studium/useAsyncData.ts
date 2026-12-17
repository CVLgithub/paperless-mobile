import { useCallback, useEffect, useState } from 'react';
import { describeApiError } from '../../api/client';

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
  /** last loaded value; stays while a newer request runs (no flicker on reloads) */
  data: T | undefined;
  error: string | null;
  errorStatus: number;
  /** a request for the current loader is running */
  loading: boolean;
  /** loads again with the same loader */
  reload: () => void;
  /** local update after a write (the next reload replaces it) */
  mutate: (update: (previous: T | undefined) => T | undefined) => void;
}

/**
 * Loads data with a memoised loader (`useCallback` with the revision and the
 * parameters in its deps). `null` = nothing to load. State is only set from
 * the promise callbacks, so it fits the React Compiler rules (no synchronous
 * setState in effects); `loading` is derived from which loader the data
 * belongs to.
 */
export function useAsyncData<T>(load: (() => Promise<T>) | null, fallbackError = 'Laden fehlgeschlagen.'): AsyncData<T> {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<LoadState<T>>({ source: null, nonce: -1, data: undefined, error: null, status: 0 });

  useEffect(() => {
    if (!load) return;
    let alive = true;
    load().then(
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
  }, [load, nonce, fallbackError]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const mutate = useCallback(
    (update: (previous: T | undefined) => T | undefined) => setState((previous) => ({ ...previous, data: update(previous.data) })),
    [],
  );

  const current = state.source === load && state.nonce === nonce;
  return {
    data: state.data,
    error: current ? state.error : null,
    errorStatus: current ? state.status : 0,
    loading: !!load && !current,
    reload,
    mutate,
  };
}
