import { useCallback, useEffect, useRef, useState } from 'react';
import { describeApiError } from '../../api/client';
import type { Results } from '../../api/types';

interface ListState<T> {
  items: T[];
  count: number;
  /** first answer (or first error) has arrived */
  loaded: boolean;
  error: string | null;
}

export interface PagedList<T> extends ListState<T> {
  hasMore: boolean;
  loadingMore: boolean;
  /** pull to refresh is running */
  refreshing: boolean;
  /** silently reloads everything that is currently loaded */
  reload: () => Promise<void>;
  /** `reload` with the pull-to-refresh spinner */
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
}

/**
 * Page-wise list of a DRF endpoint. A reload fetches all loaded pages in one
 * request, so the list keeps its length after mutations and while polling.
 * `fetchPage` must be stable (`useCallback`); a new `revision` reloads.
 */
export function usePagedList<T extends { id: number }>(
  fetchPage: (page: number, pageSize: number) => Promise<Results<T>>,
  pageSize: number,
  revision: number,
  errorMessage: string,
): PagedList<T> {
  const [state, setState] = useState<ListState<T>>({ items: [], count: 0, loaded: false, error: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const sequence = useRef(0);
  const pages = useRef(1);
  const moreRunning = useRef(false);

  const reload = useCallback(async () => {
    sequence.current += 1;
    const run = sequence.current;
    const requested = pages.current;
    try {
      const response = await fetchPage(1, pageSize * requested);
      if (run !== sequence.current) return;
      pages.current = requested;
      setState({ items: response.results ?? [], count: response.count, loaded: true, error: null });
    } catch (error) {
      if (run !== sequence.current) return;
      setState((prev) => ({ ...prev, loaded: true, error: describeApiError(error, errorMessage) }));
    }
  }, [fetchPage, pageSize, errorMessage]);

  useEffect(() => {
    // state is only set after the request has answered
    void Promise.resolve().then(reload);
  }, [reload, revision]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const loadMore = useCallback(async () => {
    if (moreRunning.current) return;
    moreRunning.current = true;
    setLoadingMore(true);
    const start = pages.current;
    try {
      const response = await fetchPage(start + 1, pageSize);
      // a reload changed the loaded range in the meantime
      if (pages.current !== start) return;
      sequence.current += 1;
      pages.current = start + 1;
      setState((prev) => {
        const known = new Set(prev.items.map((item) => item.id));
        const added = (response.results ?? []).filter((item) => !known.has(item.id));
        return { items: [...prev.items, ...added], count: response.count, loaded: true, error: null };
      });
    } catch (error) {
      setState((prev) => ({ ...prev, error: describeApiError(error, errorMessage) }));
    } finally {
      moreRunning.current = false;
      setLoadingMore(false);
    }
  }, [fetchPage, pageSize, errorMessage]);

  return {
    ...state,
    hasMore: state.loaded && state.items.length < state.count,
    loadingMore,
    refreshing,
    reload,
    refresh,
    loadMore,
  };
}
