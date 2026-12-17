import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { describeApiError } from '../api/client';
import type { Correspondent, CustomField, DocumentType, SavedView, StoragePath, Tag, TaxonomyKind } from '../api/types';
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

export interface TaxonomyContextValue extends TaxonomyData {
  loading: boolean;
  /** `true` after the first complete load */
  loaded: boolean;
  error: string | null;
  /** reloads one list or all of them */
  refresh: (kind?: TaxonomyListKind) => Promise<void>;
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

const TaxonomyContext = createContext<TaxonomyContextValue | null>(null);

export function useTaxonomy(): TaxonomyContextValue {
  const value = useContext(TaxonomyContext);
  if (!value) throw new Error('useTaxonomy() außerhalb von <TaxonomyProvider>.');
  return value;
}

function indexById<T extends { id: number }>(items: T[]): Map<number, T> {
  return new Map(items.map((item) => [item.id, item]));
}

/** Tags, correspondents, types, storage paths, custom fields and saved views, cached per session. */
export function TaxonomyProvider({ children }: { children: ReactNode }) {
  const { status, session, api, uiSettings } = useAuth();
  // Lists belong to one session (server + user + token); a new session starts empty.
  const sessionKey = status === 'signedIn' && session ? `${session.serverUrl}|${session.username}|${session.token}` : null;
  const [store, setStore] = useState<{ key: string | null; data: TaxonomyData; loaded: boolean; error: string | null }>({
    key: null,
    data: EMPTY,
    loaded: false,
    error: null,
  });
  const [refreshing, setRefreshing] = useState(0);
  const activeKey = useRef<string | null>(null);
  const current = store.key === sessionKey && sessionKey !== null;
  const data = current ? store.data : EMPTY;
  const loaded = current && store.loaded;
  const error = current ? store.error : null;
  const loading = refreshing > 0 || (sessionKey !== null && !loaded);

  const loadKind = useCallback(
    async (kind: TaxonomyListKind): Promise<Partial<TaxonomyData>> => {
      if (kind === 'saved_views') return { saved_views: await api.paperless.savedViews.listAll() };
      const items = await api.paperless.taxonomy.listAll(kind);
      return { [kind]: items } as Partial<TaxonomyData>;
    },
    [api],
  );

  /** Loads lists of the session `key`; results of an older session are dropped. */
  const load = useCallback(
    async (key: string, kind?: TaxonomyListKind) => {
      const kinds: TaxonomyListKind[] = kind
        ? [kind]
        : ['tags', 'correspondents', 'document_types', 'storage_paths', 'custom_fields', 'saved_views'];
      // Load independently: a missing permission for one list must not hide the others.
      const results = await Promise.allSettled(kinds.map(loadKind));
      if (key !== activeKey.current) return;
      const patch: Partial<TaxonomyData> = {};
      let firstError: unknown = null;
      for (const result of results) {
        if (result.status === 'fulfilled') Object.assign(patch, result.value);
        else firstError ??= result.reason;
      }
      const error = firstError ? describeApiError(firstError, 'Stammdaten konnten nicht geladen werden.') : null;
      setStore((prev) =>
        prev.key === key
          ? { key, data: { ...prev.data, ...patch }, loaded: prev.loaded || !kind, error }
          : { key, data: { ...EMPTY, ...patch }, loaded: !kind, error },
      );
    },
    [loadKind],
  );

  const refresh = useCallback(
    async (kind?: TaxonomyListKind) => {
      if (!sessionKey) return;
      setRefreshing((count) => count + 1);
      try {
        await load(sessionKey, kind);
      } finally {
        setRefreshing((count) => count - 1);
      }
    },
    [load, sessionKey],
  );

  useEffect(() => {
    activeKey.current = sessionKey;
    if (sessionKey) void load(sessionKey);
  }, [sessionKey, load]);

  const value = useMemo<TaxonomyContextValue>(() => {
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
      ...data,
      loading,
      loaded,
      error,
      refresh,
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
      dashboardViews: resolveViews('dashboard_views_visible_ids', 'dashboard_views_sort_order', 'show_on_dashboard'),
      sidebarViews: resolveViews('sidebar_views_visible_ids', 'sidebar_views_sort_order', 'show_in_sidebar'),
    };
  }, [data, loading, loaded, error, refresh, uiSettings]);

  return <TaxonomyContext.Provider value={value}>{children}</TaxonomyContext.Provider>;
}
