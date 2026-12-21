import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { describeApiError } from '../api/client';
import type { Correspondent, CustomField, DocumentType, SavedView, StoragePath, Tag, TaxonomyKind } from '../api/types';
import { appResponseCache } from '../lib/responseCache';
import { correspondentColor } from '../theme/colorUtils';
import { useAuth } from './AuthContext';

export type TaxonomyListKind = TaxonomyKind | 'saved_views';

export interface TaxonomyData {
  tags: Tag[];
  correspondents: Correspondent[];
  document_types: DocumentType[];
  storage_paths: StoragePath[];
  custom_fields: CustomField[];
  saved_views: SavedView[];
}

export interface TaxonomyLookupValue extends TaxonomyData {
  tagById: (id: number | null | undefined) => Tag | undefined;
  correspondentById: (id: number | null | undefined) => Correspondent | undefined;
  documentTypeById: (id: number | null | undefined) => DocumentType | undefined;
  storagePathById: (id: number | null | undefined) => StoragePath | undefined;
  customFieldById: (id: number | null | undefined) => CustomField | undefined;
  savedViewById: (id: number | null | undefined) => SavedView | undefined;
  /** name or `–` */
  correspondentName: (id: number | null | undefined) => string;
  documentTypeName: (id: number | null | undefined) => string;
  storagePathName: (id: number | null | undefined) => string;
  /** module colour of a correspondent (web sidebar palette) */
  correspondentColor: (id: number | null | undefined) => string;
  /** ids of the inbox tags */
  inboxTagIds: number[];
}

export interface TaxonomyContextValue extends TaxonomyLookupValue {
  loading: boolean;
  /** `true` after the first complete load (or cold-start cache hydration) */
  loaded: boolean;
  error: string | null;
  /** reloads one list or all of them */
  refresh: (kind?: TaxonomyListKind) => Promise<void>;
  /** saved views shown on the dashboard / in the sidebar, by name */
  dashboardViews: SavedView[];
  sidebarViews: SavedView[];
}

const EMPTY: TaxonomyData = {
  tags: [],
  correspondents: [],
  document_types: [],
  storage_paths: [],
  custom_fields: [],
  saved_views: [],
};

const ALL_KINDS: readonly TaxonomyListKind[] = [
  'tags',
  'correspondents',
  'document_types',
  'storage_paths',
  'custom_fields',
  'saved_views',
];

const TAXONOMY_ALL_KEY = 'taxonomy:all';
const TAXONOMY_STALE_MS = 5 * 60_000;

const TaxonomyContext = createContext<TaxonomyContextValue | null>(null);
/** Split lookup context: isolated from `loading`, `error`, and `uiSettings` changes. */
const TaxonomyLookupContext = createContext<TaxonomyLookupValue | null>(null);

export function useTaxonomy(): TaxonomyContextValue {
  const value = useContext(TaxonomyContext);
  if (!value) throw new Error('useTaxonomy() außerhalb von <TaxonomyProvider>.');
  return value;
}

/**
 * Lightweight lookup hook for list/card rows (`DocumentCard`, `DocumentListRow`,
 * `SearchResultRow`): does not re-render when `loading` toggles or `uiSettings` updates.
 */
export function useTaxonomyLookup(): TaxonomyLookupValue {
  const value = useContext(TaxonomyLookupContext);
  if (!value) throw new Error('useTaxonomyLookup() außerhalb von <TaxonomyProvider>.');
  return value;
}

function indexById<T extends { id: number }>(items: T[]): Map<number, T> {
  return new Map(items.map((item) => [item.id, item]));
}

/** Preserves previous array references when a background refresh returns identical items. */
function mergeTaxonomyData(prev: TaxonomyData, patch: Partial<TaxonomyData>): TaxonomyData {
  let changed = false;
  const next: TaxonomyData = { ...prev };
  for (const kind of ALL_KINDS) {
    const incoming = patch[kind];
    if (!incoming) continue;
    const current = prev[kind];
    if (current.length === incoming.length && JSON.stringify(current) === JSON.stringify(incoming)) {
      continue;
    }
    (next as Record<TaxonomyListKind, unknown>)[kind] = incoming;
    changed = true;
  }
  return changed ? next : prev;
}

/** Tags, correspondents, types, storage paths, custom fields and saved views, cached per session with cold-start hydration. */
export function TaxonomyProvider({ children }: { children: ReactNode }) {
  const { status, session, sessionScope, api, uiSettings } = useAuth();
  // Lists belong to one session (server + user + token); a new session starts empty or hydrated from its scope.
  const sessionKey = status === 'signedIn' && session ? `${session.serverUrl}|${session.username}|${session.token}` : null;

  const [store, setStore] = useState<{ key: string | null; data: TaxonomyData; loaded: boolean; error: string | null }>(() => {
    if (sessionKey && sessionScope) {
      const cached = appResponseCache.peek<TaxonomyData>(sessionScope, TAXONOMY_ALL_KEY);
      if (cached) return { key: sessionKey, data: cached, loaded: true, error: null };
    }
    return { key: null, data: EMPTY, loaded: false, error: null };
  });
  const [refreshing, setRefreshing] = useState(0);
  const activeKey = useRef<string | null>(null);

  // If session switched and persisted cache already exists for the new scope, read it synchronously before effect finishes.
  const cachedForSession = useMemo(
    () => (sessionKey && sessionScope ? appResponseCache.peek<TaxonomyData>(sessionScope, TAXONOMY_ALL_KEY) ?? null : null),
    [sessionKey, sessionScope],
  );

  const current = store.key === sessionKey && sessionKey !== null;
  const data = current ? store.data : (cachedForSession ?? EMPTY);
  const loaded = current ? store.loaded : cachedForSession !== null;
  const error = current ? store.error : null;
  const loading = refreshing > 0 || (sessionKey !== null && !loaded);

  const loadKind = useCallback(
    async (scope: string, kind: TaxonomyListKind, force: boolean): Promise<Partial<TaxonomyData>> => {
      if (kind === 'saved_views') {
        const items = await appResponseCache.fetch(scope, `taxonomy:${kind}`, () => api.paperless.savedViews.listAll(), {
          staleTimeMs: TAXONOMY_STALE_MS,
          tags: ['taxonomy', `taxonomy:${kind}`],
          force,
        });
        return { saved_views: items };
      }
      const items = await appResponseCache.fetch(scope, `taxonomy:${kind}`, () => api.paperless.taxonomy.listAll(kind), {
        staleTimeMs: TAXONOMY_STALE_MS,
        tags: ['taxonomy', `taxonomy:${kind}`],
        force,
      });
      return { [kind]: items } as Partial<TaxonomyData>;
    },
    [api],
  );

  /** Loads lists of the session `key`; results of an older session are dropped. */
  const load = useCallback(
    async (key: string, scope: string, kind?: TaxonomyListKind, force = false) => {
      const kinds: readonly TaxonomyListKind[] = kind ? [kind] : ALL_KINDS;
      // Load independently: a missing permission for one list must not hide the others.
      const results = await Promise.allSettled(kinds.map((k) => loadKind(scope, k, force)));
      if (key !== activeKey.current) return;
      const patch: Partial<TaxonomyData> = {};
      let firstError: unknown = null;
      let anyFulfilled = false;
      for (const result of results) {
        if (result.status === 'fulfilled') {
          anyFulfilled = true;
          Object.assign(patch, result.value);
        } else {
          firstError ??= result.reason;
        }
      }
      const errMsg = firstError ? describeApiError(firstError, 'Stammdaten konnten nicht geladen werden.') : null;
      setStore((prev) => {
        const baseData = prev.key === key ? prev.data : (appResponseCache.peek<TaxonomyData>(scope, TAXONOMY_ALL_KEY) ?? EMPTY);
        const merged = mergeTaxonomyData(baseData, patch);
        if (anyFulfilled && scope) {
          appResponseCache.set(scope, TAXONOMY_ALL_KEY, merged, {
            staleTimeMs: TAXONOMY_STALE_MS,
            tags: ['taxonomy'],
            persist: true,
          });
        }
        const nextLoaded = (prev.key === key ? prev.loaded : false) || !kind || anyFulfilled;
        if (prev.key === key && merged === prev.data && prev.loaded === nextLoaded && prev.error === errMsg) {
          return prev;
        }
        return { key, data: merged, loaded: nextLoaded, error: errMsg };
      });
    },
    [loadKind],
  );

  const refresh = useCallback(
    async (kind?: TaxonomyListKind) => {
      if (!sessionKey || !sessionScope) return;
      setRefreshing((count) => count + 1);
      try {
        await load(sessionKey, sessionScope, kind, true);
      } finally {
        setRefreshing((count) => count - 1);
      }
    },
    [load, sessionKey, sessionScope],
  );

  useEffect(() => {
    activeKey.current = sessionKey;
    if (sessionKey && sessionScope) {
      // Revalidate in background (forced when cache was hydrated from disk as stale)
      void load(sessionKey, sessionScope, undefined, false);
    }
  }, [sessionKey, sessionScope, load]);

  const lookupValue = useMemo<TaxonomyLookupValue>(() => {
    const tags = indexById(data.tags);
    const correspondents = indexById(data.correspondents);
    const documentTypes = indexById(data.document_types);
    const storagePaths = indexById(data.storage_paths);
    const customFields = indexById(data.custom_fields);
    const savedViews = indexById(data.saved_views);
    const lookup =
      <T,>(map: Map<number, T>) =>
      (id: number | null | undefined) =>
        id === null || id === undefined ? undefined : map.get(id);
    return {
      ...data,
      tagById: lookup(tags),
      correspondentById: lookup(correspondents),
      documentTypeById: lookup(documentTypes),
      storagePathById: lookup(storagePaths),
      customFieldById: lookup(customFields),
      savedViewById: lookup(savedViews),
      correspondentName: (id) => lookup(correspondents)(id)?.name ?? '–',
      documentTypeName: (id) => lookup(documentTypes)(id)?.name ?? '–',
      storagePathName: (id) => lookup(storagePaths)(id)?.name ?? '–',
      correspondentColor: (id) => correspondentColor(id),
      inboxTagIds: data.tags.filter((tag) => tag.is_inbox_tag).map((tag) => tag.id),
    };
  }, [data]);

  const views = useMemo(() => {
    const byName = (a: SavedView, b: SavedView) => a.name.localeCompare(b.name, 'de');
    const settingsBlob = uiSettings?.settings as Record<string, unknown> | undefined;
    const savedViewsSettings = (settingsBlob?.saved_views ?? null) as Record<string, unknown> | null;
    const readIds = (key: string): number[] | null => {
      const val = savedViewsSettings?.[key] ?? settingsBlob?.[`saved_views.${key}`];
      return Array.isArray(val) ? val.filter((x): x is number => typeof x === 'number') : null;
    };
    const resolveViews = (
      visibleKey: string,
      sortKey: string,
      legacyFlag: 'show_on_dashboard' | 'show_in_sidebar',
    ): SavedView[] => {
      const visible = readIds(visibleKey);
      const order = readIds(sortKey);
      let list = visible
        ? data.saved_views.filter((view) => visible.includes(view.id))
        : data.saved_views.filter((view) => Boolean(view[legacyFlag]));
      if (order?.length) {
        const rank = (id: number) => {
          const index = order.indexOf(id);
          return index === -1 ? Number.MAX_SAFE_INTEGER : index;
        };
        list = [...list].sort((a, b) => rank(a.id) - rank(b.id) || byName(a, b));
      } else {
        list = [...list].sort(byName);
      }
      return list;
    };
    return {
      dashboardViews: resolveViews('dashboard_views_visible_ids', 'dashboard_views_sort_order', 'show_on_dashboard'),
      sidebarViews: resolveViews('sidebar_views_visible_ids', 'sidebar_views_sort_order', 'show_in_sidebar'),
    };
  }, [data.saved_views, uiSettings]);

  const value = useMemo<TaxonomyContextValue>(
    () => ({
      ...lookupValue,
      loading,
      loaded,
      error,
      refresh,
      dashboardViews: views.dashboardViews,
      sidebarViews: views.sidebarViews,
    }),
    [lookupValue, loading, loaded, error, refresh, views],
  );

  return (
    <TaxonomyLookupContext.Provider value={lookupValue}>
      <TaxonomyContext.Provider value={value}>{children}</TaxonomyContext.Provider>
    </TaxonomyLookupContext.Provider>
  );
}
