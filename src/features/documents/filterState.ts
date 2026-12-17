/**
 * Filter state of the document list (pure, no React Native): include /
 * exclude sets per taxonomy plus a created date range, the quick-filter
 * toggle semantics of the web Redesign and the `/api/documents/` parameters.
 */
import type { PaperlessDocument } from '../../api/types';

export interface IdFilter {
  include: number[];
  exclude: number[];
}

export type FilterKind = 'correspondents' | 'documentTypes' | 'tags' | 'storagePaths';

export interface DocumentFilterState {
  correspondents: IdFilter;
  documentTypes: IdFilter;
  tags: IdFilter;
  storagePaths: IdFilter;
  /** `YYYY-MM-DD`, inclusive */
  createdFrom: string | null;
  createdTo: string | null;
}

export const EMPTY_ID_FILTER: IdFilter = { include: [], exclude: [] };

export function emptyFilterState(): DocumentFilterState {
  return {
    correspondents: EMPTY_ID_FILTER,
    documentTypes: EMPTY_ID_FILTER,
    tags: EMPTY_ID_FILTER,
    storagePaths: EMPTY_ID_FILTER,
    createdFrom: null,
    createdTo: null,
  };
}

export type QuickFilterState = 'none' | 'include' | 'exclude';

export function quickFilterState(filter: IdFilter, id: number): QuickFilterState {
  if (filter.include.includes(id)) return 'include';
  if (filter.exclude.includes(id)) return 'exclude';
  return 'none';
}

/**
 * Tap on a quick filter pill, as in the web Redesign:
 * - excluded -> cleared;
 * - the only active include -> flips to exclude;
 * - one of several includes -> removed;
 * - inactive -> include, or exclude while only excludes are active.
 */
export function toggleQuickFilter(filter: IdFilter, id: number): IdFilter {
  if (filter.exclude.includes(id)) {
    return { include: filter.include, exclude: filter.exclude.filter((x) => x !== id) };
  }
  if (filter.include.includes(id)) {
    if (filter.include.length === 1) {
      return { include: [], exclude: [...filter.exclude, id] };
    }
    return { include: filter.include.filter((x) => x !== id), exclude: filter.exclude };
  }
  if (filter.include.length === 0 && filter.exclude.length > 0) {
    return { include: filter.include, exclude: [...filter.exclude, id] };
  }
  return { include: [...filter.include, id], exclude: filter.exclude };
}

/** Long press: exclude directly (again: clear). */
export function excludeQuickFilter(filter: IdFilter, id: number): IdFilter {
  if (filter.exclude.includes(id)) {
    return { include: filter.include, exclude: filter.exclude.filter((x) => x !== id) };
  }
  return { include: filter.include.filter((x) => x !== id), exclude: [...filter.exclude, id] };
}

export function activeFilterCount(state: DocumentFilterState): number {
  const ids = (f: IdFilter) => f.include.length + f.exclude.length;
  return (
    ids(state.correspondents) +
    ids(state.documentTypes) +
    ids(state.tags) +
    ids(state.storagePaths) +
    (state.createdFrom ? 1 : 0) +
    (state.createdTo ? 1 : 0)
  );
}

export function hasActiveFilters(state: DocumentFilterState): boolean {
  return activeFilterCount(state) > 0;
}

const FILTER_VARS: Record<FilterKind, { include: string; exclude: string }> = {
  correspondents: { include: 'correspondent__id__in', exclude: 'correspondent__id__none' },
  documentTypes: { include: 'document_type__id__in', exclude: 'document_type__id__none' },
  // the web filter editor defaults to "all of these tags"
  tags: { include: 'tags__id__all', exclude: 'tags__id__none' },
  storagePaths: { include: 'storage_path__id__in', exclude: 'storage_path__id__none' },
};

/** `/api/documents/` parameters of a filter state. */
export function filterQueryParams(state: DocumentFilterState): Record<string, string> {
  const params: Record<string, string> = {};
  for (const kind of Object.keys(FILTER_VARS) as FilterKind[]) {
    const filter = state[kind];
    if (filter.include.length) params[FILTER_VARS[kind].include] = filter.include.join(',');
    if (filter.exclude.length) params[FILTER_VARS[kind].exclude] = filter.exclude.join(',');
  }
  if (state.createdFrom) params.created__date__gte = state.createdFrom;
  if (state.createdTo) params.created__date__lte = state.createdTo;
  return params;
}

/** Positive integer of a route parameter, else `null`. */
export function parseIdParam(value: string | string[] | undefined | null): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** `1,2,3` -> `[1, 2, 3]` (invalid entries dropped, order kept, no duplicates). */
export function parseIdList(value: string | string[] | undefined | null): number[] {
  const raw = Array.isArray(value) ? value.join(',') : value;
  if (!raw) return [];
  const ids: number[] = [];
  for (const part of raw.split(',')) {
    const id = parseIdParam(part.trim());
    if (id !== null && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Filter state from the `/(tabs)/dokumente` route parameters. */
export function filterStateFromRouteParams(params: {
  tagId?: string | null;
  correspondentId?: string | null;
  documentTypeId?: string | null;
  storagePathId?: string | null;
  tags__id__all?: string | null;
  correspondent__id__in?: string | null;
  document_type__id__in?: string | null;
  storage_path__id__in?: string | null;
}): DocumentFilterState {
  const state = emptyFilterState();
  const listOf = (primary: string | null | undefined, fallback: string | null | undefined): IdFilter => {
    const ids = parseIdList(primary ?? fallback);
    return ids.length === 0 ? EMPTY_ID_FILTER : { include: ids, exclude: [] };
  };
  return {
    ...state,
    tags: listOf(params.tagId, params.tags__id__all),
    correspondents: listOf(params.correspondentId, params.correspondent__id__in),
    documentTypes: listOf(params.documentTypeId, params.document_type__id__in),
    storagePaths: listOf(params.storagePathId, params.storage_path__id__in),
  };
}

export type SortField = 'created' | 'title' | 'document_type__name';

export const SORT_OPTIONS: readonly { value: SortField; label: string }[] = [
  { value: 'created', label: 'Datum' },
  { value: 'title', label: 'Name' },
  { value: 'document_type__name', label: 'Typ' },
];

export function isSortField(value: string | null | undefined): value is SortField {
  return value === 'created' || value === 'title' || value === 'document_type__name';
}

/** Fields of list and card views (`?fields=`). */
export const DOCUMENT_LIST_FIELDS =
  'id,title,created,added,modified,correspondent,document_type,storage_path,tags,page_count,versions,mime_type,archive_serial_number,root_document';

/** Up to `max` tags that are not inbox tags, in document order. */
export function visibleTagIds(doc: Pick<PaperlessDocument, 'tags'>, inboxTagIds: readonly number[], max = 5): number[] {
  return (doc.tags ?? []).filter((id) => !inboxTagIds.includes(id)).slice(0, max);
}

/** Splits items into rows of `columns` (grid rendering in a FlatList). */
export function chunkRows<T>(items: readonly T[], columns: number): T[][] {
  const size = Math.max(1, Math.floor(columns));
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

/** Number of grid columns for a content width. */
export function gridColumns(width: number): number {
  if (width >= 1100) return 4;
  if (width >= 700) return 3;
  return 2;
}

/** Saved-view ids of the user's sidebar order (`ui_settings`), falling back to all views. */
export function orderedSavedViewIds(settings: Record<string, unknown> | null | undefined, allIds: readonly number[]): number[] {
  const nested = (settings?.saved_views ?? null) as Record<string, unknown> | null;
  const read = (key: string): number[] | null => {
    const value = nested?.[key] ?? settings?.[`saved_views.${key}`];
    return Array.isArray(value) ? value.filter((x): x is number => typeof x === 'number') : null;
  };
  const visible = read('sidebar_views_visible_ids');
  const order = read('sidebar_views_sort_order');
  let ids = visible ? allIds.filter((id) => visible.includes(id)) : [...allIds];
  if (!ids.length && !visible) ids = [...allIds];
  if (order?.length) {
    const rank = (id: number) => {
      const index = order.indexOf(id);
      return index === -1 ? Number.MAX_SAFE_INTEGER : index;
    };
    ids = [...ids].sort((a, b) => rank(a) - rank(b));
  }
  return ids;
}

/**
 * Merges list parameters; the same comma list parameter of two sources
 * (saved view + quick filter) is joined, scalars of `extra` win.
 */
export function mergeListParams(
  base: Record<string, string | number>,
  extra: Record<string, string | number>,
): Record<string, string | number> {
  const result: Record<string, string | number> = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    const previous = result[key];
    if (previous !== undefined && previous !== '' && /__(in|all|none)$/.test(key)) {
      const ids = new Set(`${previous},${value}`.split(',').filter(Boolean));
      result[key] = Array.from(ids).join(',');
    } else {
      result[key] = value;
    }
  }
  return result;
}

/** Up to `max` ids around `index` (prev/next stepping in the detail view). */
export function neighbourIds(ids: readonly number[], index: number, max = 120): number[] {
  if (ids.length <= max) return [...ids];
  const half = Math.floor(max / 2);
  const start = Math.max(0, Math.min(index - half, ids.length - max));
  return ids.slice(start, start + max);
}
