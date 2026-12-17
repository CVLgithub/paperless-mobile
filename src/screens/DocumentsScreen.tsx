import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  RefreshControl,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActionMenuButton,
  Banner,
  Chip,
  CollapsingBar,
  EmptyState,
  GlassCircleButton,
  NAV_BAR_HEIGHT,
  ScreenHeader,
  SegmentedControl,
  Text,
  useScreenGutter,
  useToast,
} from '../components';
import { describeApiError } from '../api/client';
import type { PaperlessDocument } from '../api/types';
import { BulkEditSheet } from '../features/documents/BulkEditSheet';
import { DocumentCard } from '../features/documents/DocumentCard';
import { DocumentListRow } from '../features/documents/DocumentListRow';
import { FilterSheet } from '../features/documents/FilterSheet';
import {
  DOCUMENT_LIST_FIELDS,
  SORT_OPTIONS,
  chunkRows,
  emptyFilterState,
  filterQueryParams,
  filterStateFromRouteParams,
  gridColumns,
  hasActiveFilters,
  isSortField,
  mergeListParams,
  neighbourIds,
  orderedSavedViewIds,
  parseIdParam,
  type DocumentFilterState,
  type SortField,
} from '../features/documents/filterState';
import { FilterButton } from '../features/documents/FilterButton';
import { QuickFilterBar } from '../features/documents/QuickFilterBar';
import { useStudiumBadges } from '../features/documents/useStudiumBadges';
import { groupDocumentsByRecency } from '../lib/documentGroups';
import { orderingParam, queryParamsFromFilterRules } from '../lib/filterRules';
import { formatNumber } from '../lib/format';
import { impactMedium } from '../lib/haptics';
import { appResponseCache } from '../lib/responseCache';
import { prefetchThumbnails } from '../lib/thumbnailPrefetch';
import { useAppActions, useDocumentUnread, useRevision, useSelection } from '../state/AppStateContext';
import { useApi, useAuth, useSessionScope } from '../state/AuthContext';
import { useTaxonomy } from '../state/TaxonomyContext';
import type { StudiumAssignmentBadge } from '../studium/types';
import { savedViewIconName, useTheme } from '../theme';

const PAGE_SIZE = 40;
const VIEW_MODE_KEY = 'paperless:documents:viewMode';
const DOC_LIST_STALE_MS = 30_000;
const PREFETCH_AHEAD_ROWS = 4;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 20, minimumViewTime: 60 };

type ViewMode = 'grid' | 'list';
type ListMode = 'all' | 'inbox';

type Row =
  | { type: 'header'; key: string; label: string }
  | { type: 'grid'; key: string; docs: PaperlessDocument[] }
  | { type: 'list'; key: string; doc: PaperlessDocument; first: boolean; last: boolean };

interface PageState {
  key: string;
  docs: PaperlessDocument[];
  count: number;
  page: number;
  hasMore: boolean;
  error: string | null;
}

interface CachedListPage {
  docs: PaperlessDocument[];
  count: number;
  page: number;
  hasMore: boolean;
}

const EMPTY_PAGE: PageState = { key: '', docs: [], count: 0, page: 0, hasMore: false, error: null };

interface RouteParams {
  inbox?: string;
  savedViewId?: string;
  tagId?: string;
  correspondentId?: string;
  documentTypeId?: string;
  storagePathId?: string;
  tags__id__all?: string;
  correspondent__id__in?: string;
  document_type__id__in?: string;
  storage_path__id__in?: string;
  custom_field_query?: string;
  [key: string]: string | undefined;
}

const keyExtractor = (item: Row) => item.key;

const GroupHeaderRow = memo(function GroupHeaderRow({
  label,
  marginTop,
  marginBottom,
}: {
  label: string;
  marginTop: number;
  marginBottom: number;
}) {
  return (
    <Text variant="footnote" color="textSecondary" weight="600" style={[styles.groupLabel, { marginTop, marginBottom }]}>
      {label.toUpperCase()}
    </Text>
  );
});

interface GridRowProps {
  docs: PaperlessDocument[];
  cardWidth: number;
  cardGap: number;
  marginBottom: number;
  selectMode: boolean;
  selectedMask: number;
  unreadMask: number;
  badges: Map<number, StudiumAssignmentBadge>;
  onPress: (doc: PaperlessDocument) => void;
  onLongPress: (doc: PaperlessDocument) => void;
  onToggleSelect: (doc: PaperlessDocument) => void;
}

const DocumentGridRow = memo(
  function DocumentGridRow({
    docs,
    cardWidth,
    cardGap,
    marginBottom,
    selectMode,
    selectedMask,
    unreadMask,
    badges,
    onPress,
    onLongPress,
    onToggleSelect,
  }: GridRowProps) {
    return (
      <View style={[styles.gridRow, { gap: cardGap, marginBottom }]}>
        {docs.map((doc, idx) => (
          <DocumentCard
            key={doc.id}
            doc={doc}
            width={cardWidth}
            badge={badges.get(doc.id)}
            unread={(unreadMask & (1 << idx)) !== 0}
            selectMode={selectMode}
            selected={(selectedMask & (1 << idx)) !== 0}
            onPress={onPress}
            onLongPress={onLongPress}
            onToggleSelect={onToggleSelect}
          />
        ))}
      </View>
    );
  },
  (prev, next) => {
    if (
      prev.docs !== next.docs ||
      prev.cardWidth !== next.cardWidth ||
      prev.cardGap !== next.cardGap ||
      prev.marginBottom !== next.marginBottom ||
      prev.selectMode !== next.selectMode ||
      prev.selectedMask !== next.selectedMask ||
      prev.unreadMask !== next.unreadMask ||
      prev.onPress !== next.onPress ||
      prev.onLongPress !== next.onLongPress ||
      prev.onToggleSelect !== next.onToggleSelect
    ) {
      return false;
    }
    if (prev.badges !== next.badges) {
      for (const doc of next.docs) {
        if (prev.badges.get(doc.id) !== next.badges.get(doc.id)) return false;
      }
    }
    return true;
  },
);

interface ListRowWrapperProps {
  doc: PaperlessDocument;
  first: boolean;
  last: boolean;
  surfaceColor: string;
  cardRadius: number;
  marginBottom: number;
  badge?: StudiumAssignmentBadge;
  unread: boolean;
  selectMode: boolean;
  selected: boolean;
  onPress: (doc: PaperlessDocument) => void;
  onLongPress: (doc: PaperlessDocument) => void;
  onToggleSelect: (doc: PaperlessDocument) => void;
}

const DocumentListRowWrapper = memo(function DocumentListRowWrapper({
  doc,
  first,
  last,
  surfaceColor,
  cardRadius,
  marginBottom,
  badge,
  unread,
  selectMode,
  selected,
  onPress,
  onLongPress,
  onToggleSelect,
}: ListRowWrapperProps) {
  return (
    <View
      style={{
        backgroundColor: surfaceColor,
        borderTopLeftRadius: first ? cardRadius : 0,
        borderTopRightRadius: first ? cardRadius : 0,
        borderBottomLeftRadius: last ? cardRadius : 0,
        borderBottomRightRadius: last ? cardRadius : 0,
        overflow: 'hidden',
        marginBottom: last ? marginBottom : 0,
      }}
    >
      <DocumentListRow
        doc={doc}
        badge={badge}
        unread={unread}
        selectMode={selectMode}
        selected={selected}
        isLast={last}
        onPress={onPress}
        onLongPress={onLongPress}
        onToggleSelect={onToggleSelect}
      />
    </View>
  );
});

/** Tab „Dokumente“: grid/list, quick filters, sort, saved views, infinite scroll, multi-select. */
export function DocumentsScreen() {
  const params = useLocalSearchParams<RouteParams>();
  const { colors, space, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useScreenGutter();
  const { width } = useWindowDimensions();
  const api = useApi();
  const { paperless } = api;
  const scope = useSessionScope();
  const { uiSettings } = useAuth();
  const taxonomy = useTaxonomy();
  const { showToast } = useToast();
  const { selection, selectedSet } = useSelection();
  const isDocumentUnread = useDocumentUnread();
  const { startSelection, toggleSelected, setSelection, clearSelection, registerSelectionActions } = useAppActions();
  const documentsRevision = useRevision('documents');

  // --- route params -> state (re-applied whenever the params change) ----------------------
  const paramKey = JSON.stringify([
    params.inbox,
    params.savedViewId,
    params.tagId,
    params.correspondentId,
    params.documentTypeId,
    params.storagePathId,
    params.tags__id__all,
    params.correspondent__id__in,
    params.document_type__id__in,
    params.storage_path__id__in,
    params.custom_field_query,
  ]);
  const [appliedParams, setAppliedParams] = useState<string | null>(null);
  const [mode, setMode] = useState<ListMode>('all');
  const [savedViewId, setSavedViewId] = useState<number | null>(null);
  const [customFieldQuery, setCustomFieldQuery] = useState<string | null>(null);
  const [filters, setFilters] = useState<DocumentFilterState>(emptyFilterState);
  const [sortField, setSortField] = useState<SortField>('created');
  const [sortReverse, setSortReverse] = useState(true);
  const [pendingViewSort, setPendingViewSort] = useState<number | null>(null);

  if (appliedParams !== paramKey) {
    setAppliedParams(paramKey);
    setMode(params.inbox === '1' ? 'inbox' : 'all');
    const viewId = parseIdParam(params.savedViewId);
    setSavedViewId(viewId);
    setPendingViewSort(viewId);
    setCustomFieldQuery(typeof params.custom_field_query === 'string' && params.custom_field_query ? params.custom_field_query : null);
    setFilters(filterStateFromRouteParams(params));
  }

  const savedView = savedViewId ? taxonomy.savedViewById(savedViewId) : undefined;

  // take over the sort of a saved view once it is known
  if (pendingViewSort !== null && savedView && savedView.id === pendingViewSort) {
    setPendingViewSort(null);
    setSortField(isSortField(savedView.sort_field) ? savedView.sort_field : 'created');
    setSortReverse(savedView.sort_field ? savedView.sort_reverse : true);
  }

  const selectSavedView = useCallback((id: number | null) => {
    setSavedViewId(id);
    setPendingViewSort(id);
    if (id === null) {
      setSortField('created');
      setSortReverse(true);
    }
  }, []);

  // --- view mode (persisted) ----------------------------------------------------------------
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(VIEW_MODE_KEY)
      .then((value) => {
        if (alive && (value === 'grid' || value === 'list')) setViewMode(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const toggleViewMode = useCallback(() => {
    setViewMode((prev) => {
      const next: ViewMode = prev === 'grid' ? 'list' : 'grid';
      void AsyncStorage.setItem(VIEW_MODE_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  // --- query & SWR cache --------------------------------------------------------------------
  const filtersActive = hasActiveFilters(filters);
  const query = useMemo(() => {
    const viewParams = savedView ? (queryParamsFromFilterRules(savedView.filter_rules) ?? {}) : {};
    const merged = mergeListParams(viewParams, filterQueryParams(filters));
    if (customFieldQuery) merged.custom_field_query = customFieldQuery;
    if (mode === 'inbox') merged.is_in_inbox = 1;
    return {
      ...merged,
      ordering: orderingParam(sortField, sortReverse),
      fields: DOCUMENT_LIST_FIELDS,
      page_size: PAGE_SIZE,
    };
  }, [savedView, filters, customFieldQuery, mode, sortField, sortReverse]);
  const queryKey = JSON.stringify(query);
  const listCacheKey = `documents:list:${queryKey}`;
  const persistDefaultList = mode === 'all' && !filtersActive && savedViewId === null && !customFieldQuery && sortField === 'created' && sortReverse;
  const waitingForView = savedViewId !== null && !savedView && !taxonomy.loaded;
  const requestKey = `${queryKey}|${documentsRevision}`;

  const [result, setResult] = useState<PageState>(() => {
    if (scope) {
      const cached = appResponseCache.peek<CachedListPage>(scope, listCacheKey);
      if (cached) {
        return { key: `${queryKey}|cached`, docs: cached.docs, count: cached.count, page: cached.page, hasMore: cached.hasMore, error: null };
      }
    }
    return EMPTY_PAGE;
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const currentKey = useRef(requestKey);
  useEffect(() => {
    currentKey.current = requestKey;
  }, [requestKey]);

  const fetchPage = useCallback(
    (page: number) => paperless.documents.list({ ...query, page }),
    [paperless, query],
  );

  useEffect(() => {
    if (waitingForView) return;
    let alive = true;
    const loader = async (): Promise<CachedListPage> => {
      const response = await fetchPage(1);
      const list = response.results ?? [];
      return { docs: list, count: response.count ?? list.length, page: 1, hasMore: Boolean(response.next) };
    };
    const run = scope
      ? appResponseCache.fetch<CachedListPage>(scope, listCacheKey, loader, {
          staleTimeMs: DOC_LIST_STALE_MS,
          tags: ['documents'],
          persist: persistDefaultList,
        })
      : loader();

    run
      .then((pageData) => {
        if (!alive) return;
        setResult({ key: requestKey, ...pageData, error: null });
        if (scope) prefetchThumbnails(api, scope, pageData.docs.slice(0, 16), 16);
      })
      .catch((error) => {
        if (!alive) return;
        setResult((prev) => ({ ...prev, key: requestKey, error: describeApiError(error, 'Dokumente konnten nicht geladen werden.') }));
      });
    return () => {
      alive = false;
    };
  }, [fetchPage, requestKey, waitingForView, scope, listCacheKey, persistDefaultList, api]);

  // Synchronous SWR fallback when switching filters/tabs to an already-cached queryKey
  const cachedForQuery = scope ? appResponseCache.peek<CachedListPage>(scope, listCacheKey) : undefined;
  const hasCurrentQueryState = result.key.split('|')[0] === queryKey;
  const activePage = hasCurrentQueryState
    ? result
    : cachedForQuery
      ? { key: `${queryKey}|cached`, ...cachedForQuery, error: null }
      : EMPTY_PAGE;
  const loading = result.key !== requestKey && !cachedForQuery;
  const docs = activePage.docs;

  const loadMore = useCallback(async () => {
    if (result.key !== requestKey || loadingMore || !activePage.hasMore) return;
    const key = result.key;
    setLoadingMore(true);
    try {
      const response = await fetchPage(activePage.page + 1);
      if (currentKey.current !== key) return;
      const incoming = response.results ?? [];
      if (scope && incoming.length) prefetchThumbnails(api, scope, incoming.slice(0, 16), 16);
      setResult((prev) => {
        const seen = new Set(prev.docs.map((doc) => doc.id));
        const more = incoming.filter((doc) => !seen.has(doc.id));
        const nextDocs = [...prev.docs, ...more];
        const nextPage = prev.page + 1;
        const nextHasMore = Boolean(response.next);
        const nextCount = response.count ?? prev.count;
        if (scope) {
          appResponseCache.set<CachedListPage>(
            scope,
            listCacheKey,
            { docs: nextDocs, count: nextCount, page: nextPage, hasMore: nextHasMore },
            { staleTimeMs: DOC_LIST_STALE_MS, tags: ['documents'], persist: persistDefaultList },
          );
        }
        return { ...prev, docs: nextDocs, page: nextPage, hasMore: nextHasMore, count: nextCount };
      });
    } catch (error) {
      showToast(describeApiError(error, 'Weitere Dokumente konnten nicht geladen werden.'), { tone: 'error' });
    } finally {
      setLoadingMore(false);
    }
  }, [result.key, requestKey, loadingMore, activePage.hasMore, activePage.page, fetchPage, scope, api, listCacheKey, persistDefaultList, showToast]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const key = currentKey.current;
    try {
      const response = await fetchPage(1);
      if (currentKey.current !== key) return;
      const list = response.results ?? [];
      const pageData: CachedListPage = {
        docs: list,
        count: response.count ?? list.length,
        page: 1,
        hasMore: Boolean(response.next),
      };
      if (scope) {
        appResponseCache.set(scope, listCacheKey, pageData, {
          staleTimeMs: DOC_LIST_STALE_MS,
          tags: ['documents'],
          persist: persistDefaultList,
        });
        prefetchThumbnails(api, scope, list.slice(0, 16), 16);
      }
      setResult({ key, ...pageData, error: null });
      void taxonomy.refresh();
    } catch (error) {
      showToast(describeApiError(error, 'Aktualisieren fehlgeschlagen.'), { tone: 'error' });
    } finally {
      setRefreshing(false);
    }
  }, [fetchPage, scope, listCacheKey, persistDefaultList, api, taxonomy, showToast]);

  // --- Studium badges -----------------------------------------------------------------------------
  const docIds = useMemo(() => docs.map((doc) => doc.id), [docs]);
  const badges = useStudiumBadges(docIds);
  const docMap = useMemo(() => new Map(docs.map((doc) => [doc.id, doc])), [docs]);

  // --- selection ------------------------------------------------------------------------------------
  const selectMode = selection.active;
  const selectedIds = selection.ids;
  const [bulkOpen, setBulkOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);

  useFocusEffect(
    useCallback(() => registerSelectionActions(() => setBulkOpen(true)), [registerSelectionActions]),
  );

  const openDocument = useCallback(
    (doc: PaperlessDocument, tab?: string) => {
      const index = docIds.indexOf(doc.id);
      router.push({
        pathname: '/dokument/[id]',
        params: { id: String(doc.id), docIds: neighbourIds(docIds, Math.max(0, index)).join(','), ...(tab ? { tab } : null) },
      });
    },
    [docIds],
  );

  const onPressDoc = useCallback(
    (doc: PaperlessDocument) => {
      if (selectMode) toggleSelected(doc.id);
      else openDocument(doc);
    },
    [selectMode, toggleSelected, openDocument],
  );
  const onLongPressDoc = useCallback(
    (doc: PaperlessDocument) => {
      impactMedium();
      if (selectMode) toggleSelected(doc.id);
      else startSelection([doc.id]);
    },
    [selectMode, toggleSelected, startSelection],
  );
  const onToggleDoc = useCallback(
    (doc: PaperlessDocument) => {
      if (selectMode) toggleSelected(doc.id);
      else startSelection([doc.id]);
    },
    [selectMode, toggleSelected, startSelection],
  );

  // --- rows -------------------------------------------------------------------------------------------
  const contentWidth = width - gutter * 2;
  const columns = gridColumns(width);
  const cardGap = space.md;
  const cardWidth = Math.floor((contentWidth - cardGap * (columns - 1)) / columns);

  const rows = useMemo<Row[]>(() => {
    const groups = groupDocumentsByRecency(docs, sortField === 'created' ? 'created' : sortField);
    const out: Row[] = [];
    for (const group of groups) {
      if (group.label) out.push({ type: 'header', key: `h-${group.key}`, label: group.label });
      if (viewMode === 'grid') {
        chunkRows(group.documents, columns).forEach((chunk, index) =>
          out.push({ type: 'grid', key: `g-${group.key}-${index}-${chunk[0]?.id}`, docs: chunk }),
        );
      } else {
        group.documents.forEach((doc, index) =>
          out.push({ type: 'list', key: `l-${doc.id}`, doc, first: index === 0, last: index === group.documents.length - 1 }),
        );
      }
    }
    return out;
  }, [docs, sortField, viewMode, columns]);

  // Prefetch thumbnails for rows just ahead of the visible viewport while scrolling
  const rowsRef = useRef(rows);
  const apiRef = useRef(api);
  const scopeRef = useRef(scope);
  useEffect(() => {
    rowsRef.current = rows;
    apiRef.current = api;
    scopeRef.current = scope;
  }, [rows, api, scope]);

  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    if (!viewableItems.length || !scopeRef.current) return;
    let maxIdx = -1;
    for (const token of viewableItems) {
      if (typeof token.index === 'number' && token.index > maxIdx) maxIdx = token.index;
    }
    if (maxIdx < 0) return;
    const upcoming: PaperlessDocument[] = [];
    const allRows = rowsRef.current;
    const end = Math.min(allRows.length, maxIdx + 1 + PREFETCH_AHEAD_ROWS);
    for (let i = maxIdx + 1; i < end; i += 1) {
      const row = allRows[i];
      if (row.type === 'grid') upcoming.push(...row.docs);
      else if (row.type === 'list') upcoming.push(row.doc);
    }
    if (upcoming.length) prefetchThumbnails(apiRef.current, scopeRef.current, upcoming, 16);
  }, []);

  const renderRow = useCallback(
    ({ item }: { item: Row }) => {
      if (item.type === 'header') {
        return <GroupHeaderRow label={item.label} marginTop={space.md} marginBottom={space.sm} />;
      }
      if (item.type === 'grid') {
        let selectedMask = 0;
        let unreadMask = 0;
        for (let i = 0; i < item.docs.length; i += 1) {
          const d = item.docs[i];
          if (selectMode && selectedSet.has(d.id)) selectedMask |= 1 << i;
          if ((d.versions?.length ?? 0) > 1 && isDocumentUnread(d)) unreadMask |= 1 << i;
        }
        return (
          <DocumentGridRow
            docs={item.docs}
            cardWidth={cardWidth}
            cardGap={cardGap}
            marginBottom={space.lg}
            selectMode={selectMode}
            selectedMask={selectedMask}
            unreadMask={unreadMask}
            badges={badges}
            onPress={onPressDoc}
            onLongPress={onLongPressDoc}
            onToggleSelect={onToggleDoc}
          />
        );
      }
      return (
        <DocumentListRowWrapper
          doc={item.doc}
          first={item.first}
          last={item.last}
          surfaceColor={colors.surface}
          cardRadius={radius.card}
          marginBottom={space.sm}
          badge={badges.get(item.doc.id)}
          unread={(item.doc.versions?.length ?? 0) > 1 && isDocumentUnread(item.doc)}
          selectMode={selectMode}
          selected={selectMode && selectedSet.has(item.doc.id)}
          onPress={onPressDoc}
          onLongPress={onLongPressDoc}
          onToggleSelect={onToggleDoc}
        />
      );
    },
    [
      space.md,
      space.sm,
      space.lg,
      cardWidth,
      cardGap,
      colors.surface,
      radius.card,
      selectMode,
      selectedSet,
      isDocumentUnread,
      badges,
      onPressDoc,
      onLongPressDoc,
      onToggleDoc,
    ],
  );

  // --- header ------------------------------------------------------------------------------------------
  const title = mode === 'inbox' ? 'Posteingang' : (savedView?.name ?? 'Dokumente');
  const countLabel = loading && !docs.length ? 'Wird geladen …' : activePage.count === 1 ? '1 Dokument' : `${formatNumber(activePage.count)} Dokumente`;
  // the sort lives in the "…" menu: name it here unless it is the default (newest first)
  const isDefaultSort = sortField === 'created' && sortReverse;
  const subtitle = isDefaultSort ? countLabel : `${countLabel} · ${sortLabel(sortField, sortReverse)}`;
  const savedViews = useMemo(() => {
    const byId = new Map(taxonomy.saved_views.map((view) => [view.id, view]));
    return orderedSavedViewIds(uiSettings?.settings, taxonomy.saved_views.map((view) => view.id))
      .map((id) => byId.get(id))
      .filter((view): view is NonNullable<typeof view> => Boolean(view));
  }, [taxonomy.saved_views, uiSettings]);

  const trailing = (
    <>
      {selectMode ? (
        <GlassCircleButton
          icon="selectAll"
          onPress={() => setSelection(selectedIds.length === docIds.length ? [] : docIds)}
          accessibilityLabel={selectedIds.length === docIds.length ? 'Keine auswählen' : 'Alle geladenen auswählen'}
        />
      ) : (
        <ActionMenuButton
          accessibilityLabel="Ansicht, Sortierung und Auswahl"
          actions={[
            { label: 'Auswählen', icon: 'select', onPress: () => startSelection() },
            {
              label: viewMode === 'grid' ? 'Als Liste anzeigen' : 'Als Karten anzeigen',
              icon: viewMode === 'grid' ? 'list' : 'grid',
              onPress: toggleViewMode,
            },
            ...SORT_OPTIONS.map((option) => ({
              label: `Nach ${option.label} sortieren`,
              checked: sortField === option.value,
              onPress: () => setSortField(option.value),
            })),
            { label: sortLabel(sortField, !sortReverse), onPress: () => setSortReverse((value) => !value) },
          ]}
        />
      )}
      {selectMode ? (
        <GlassCircleButton icon="close" onPress={clearSelection} accessibilityLabel="Auswahl beenden" />
      ) : (
        <GlassCircleButton icon="add" onPress={() => router.push('/upload')} accessibilityLabel="Dokument hochladen" />
      )}
    </>
  );

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <ScreenHeader title={title} subtitle={subtitle} />
      <View style={[styles.modeRow, { gap: space.xs }]}>
        <FilterButton filters={filters} onOpen={() => setFilterOpen(true)} onReset={() => setFilters(emptyFilterState())} />
        <SegmentedControl<ListMode>
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'inbox', label: 'Posteingang' },
          ]}
          value={mode}
          onChange={setMode}
          style={styles.modeSwitch}
        />
      </View>
      {/* saved view / custom field chips live inside the bar: setting a filter must not push the rows below down */}
      <QuickFilterBar
        filters={filters}
        onChange={setFilters}
        inset={gutter}
        leading={
          savedView || customFieldQuery ? (
            <>
              {savedView ? (
                <Chip
                  label={savedView.name}
                  icon={savedViewIconName(savedView.icon)}
                  selected
                  onRemove={() => selectSavedView(null)}
                  accessibilityLabel={`Ansicht ${savedView.name}`}
                />
              ) : null}
              {customFieldQuery ? (
                <Chip label="Eigenes Feld" icon="customField" selected onRemove={() => setCustomFieldQuery(null)} />
              ) : null}
            </>
          ) : undefined
        }
      />
      {result.error && result.key === requestKey ? (
        <Banner tone="danger" title="Fehler beim Laden" message={result.error} actionLabel="Erneut versuchen" onAction={() => void refresh()} />
      ) : null}
    </View>
  );

  const empty =
    loading || waitingForView ? (
      <EmptyState loading title="Dokumente werden geladen …" />
    ) : result.error && result.key === requestKey ? null : (
      <EmptyState
        icon={mode === 'inbox' ? 'inbox' : 'documents'}
        title={mode === 'inbox' ? 'Posteingang ist leer' : 'Keine Dokumente'}
        message={filtersActive || savedView || customFieldQuery ? 'Für diese Filter gibt es keine Treffer.' : undefined}
        actionLabel={filtersActive || savedView || customFieldQuery ? 'Filter zurücksetzen' : undefined}
        onAction={() => {
          setFilters(emptyFilterState());
          setCustomFieldQuery(null);
          selectSavedView(null);
        }}
      />
    );

  // --- collapsing bar ------------------------------------------------------------------------------------
  const isIos = Platform.OS === 'ios';
  const [scrollY] = useState(() => new Animated.Value(0));
  const restOffset = isIos ? -insets.top : 0;
  const barScroll = useMemo(() => Animated.add(scrollY, -restOffset), [scrollY, restOffset]);
  const onScroll = useMemo(
    () => Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true }),
    [scrollY],
  );
  const extraData = useMemo(
    () => ({ selectedSet, selectMode, badges, cardWidth, isDocumentUnread }),
    [selectedSet, selectMode, badges, cardWidth, isDocumentUnread],
  );

  const handleEndReached = useCallback(() => {
    void loadMore();
  }, [loadMore]);

  return (
    <View style={[styles.flex, { backgroundColor: colors.canvas }]}>
      <Animated.FlatList
        data={rows}
        keyExtractor={keyExtractor}
        renderItem={renderRow}
        ListHeaderComponent={header}
        ListEmptyComponent={empty ?? undefined}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: space.lg }} color={colors.textSecondary} /> : undefined}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.6}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY_CONFIG}
        initialNumToRender={viewMode === 'grid' ? 6 : 12}
        maxToRenderPerBatch={viewMode === 'grid' ? 6 : 12}
        windowSize={7}
        updateCellsBatchingPeriod={40}
        contentInsetAdjustmentBehavior={isIos ? 'automatic' : undefined}
        contentContainerStyle={{
          paddingTop: isIos ? NAV_BAR_HEIGHT : insets.top + NAV_BAR_HEIGHT,
          paddingHorizontal: gutter,
          paddingBottom: space.xxl * 2,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressViewOffset={isIos ? undefined : insets.top + NAV_BAR_HEIGHT}
          />
        }
        extraData={extraData}
        removeClippedSubviews={false}
      />
      <CollapsingBar header={{ title, trailing }} scrollY={barScroll} gutter={gutter} />

      <FilterSheet
        visible={filterOpen}
        filters={filters}
        savedViews={savedViews}
        activeSavedViewId={savedViewId}
        onApply={setFilters}
        onSelectSavedView={selectSavedView}
        onClose={() => setFilterOpen(false)}
      />
      <BulkEditSheet
        visible={bulkOpen}
        ids={selectedIds}
        documents={docMap}
        onClose={() => setBulkOpen(false)}
        onDone={(message) => {
          clearSelection();
          showToast(message, { tone: 'success' });
        }}
      />
    </View>
  );
}

/** "Neueste zuerst", "Name A–Z", … (`reverse` = descending, as in the API ordering). */
function sortLabel(field: SortField, reverse: boolean): string {
  if (field === 'created') return reverse ? 'Neueste zuerst' : 'Älteste zuerst';
  const name = SORT_OPTIONS.find((option) => option.value === field)?.label ?? '';
  return `${name} ${reverse ? 'Z–A' : 'A–Z'}`;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gridRow: { flexDirection: 'row', alignItems: 'flex-start' },
  groupLabel: { letterSpacing: 0.4 },
  modeRow: { flexDirection: 'row', alignItems: 'center' },
  modeSwitch: { flex: 1 },
});
