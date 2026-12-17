import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Banner,
  Chip,
  CollapsingBar,
  EmptyState,
  GlassCircleButton,
  GlassPill,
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
import { QuickFilterBar } from '../features/documents/QuickFilterBar';
import { useStudiumBadges } from '../features/documents/useStudiumBadges';
import { groupDocumentsByRecency } from '../lib/documentGroups';
import { orderingParam, queryParamsFromFilterRules } from '../lib/filterRules';
import { formatNumber } from '../lib/format';
import { impactMedium } from '../lib/haptics';
import { useAppState, useRevision } from '../state/AppStateContext';
import { useApi, useAuth } from '../state/AuthContext';
import { useTaxonomy } from '../state/TaxonomyContext';
import { useTheme } from '../theme';

const PAGE_SIZE = 40;
const VIEW_MODE_KEY = 'paperless:documents:viewMode';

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

/** Tab „Dokumente“: grid/list, quick filters, sort, saved views, infinite scroll, multi-select. */
export function DocumentsScreen() {
  const params = useLocalSearchParams<RouteParams>();
  const { colors, space, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useScreenGutter();
  const { width } = useWindowDimensions();
  const { paperless } = useApi();
  const { uiSettings } = useAuth();
  const taxonomy = useTaxonomy();
  const { showToast } = useToast();
  const {
    selection,
    startSelection,
    toggleSelected,
    setSelection,
    clearSelection,
    registerSelectionActions,
    isDocumentUnread,
  } = useAppState();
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

  const selectSavedView = (id: number | null) => {
    setSavedViewId(id);
    setPendingViewSort(id);
    if (id === null) {
      setSortField('created');
      setSortReverse(true);
    }
  };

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
  const toggleViewMode = () => {
    const next: ViewMode = viewMode === 'grid' ? 'list' : 'grid';
    setViewMode(next);
    void AsyncStorage.setItem(VIEW_MODE_KEY, next).catch(() => {});
  };

  // --- query ------------------------------------------------------------------------------------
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
  const waitingForView = savedViewId !== null && !savedView && !taxonomy.loaded;
  const requestKey = `${queryKey}|${documentsRevision}`;

  const [result, setResult] = useState<PageState>(EMPTY_PAGE);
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
    fetchPage(1)
      .then((response) => {
        if (!alive) return;
        const docs = response.results ?? [];
        setResult({ key: requestKey, docs, count: response.count ?? docs.length, page: 1, hasMore: Boolean(response.next), error: null });
      })
      .catch((error) => {
        if (!alive) return;
        setResult((prev) => ({ ...prev, key: requestKey, error: describeApiError(error, 'Dokumente konnten nicht geladen werden.') }));
      });
    return () => {
      alive = false;
    };
  }, [fetchPage, requestKey, waitingForView]);

  const loading = result.key !== requestKey;
  const docs = useMemo(() => (result.key.split('|')[0] === queryKey || !loading ? result.docs : []), [result, queryKey, loading]);

  const loadMore = async () => {
    if (loading || loadingMore || !result.hasMore) return;
    const key = result.key;
    setLoadingMore(true);
    try {
      const response = await fetchPage(result.page + 1);
      if (currentKey.current !== key) return;
      setResult((prev) => {
        const seen = new Set(prev.docs.map((doc) => doc.id));
        const more = (response.results ?? []).filter((doc) => !seen.has(doc.id));
        return { ...prev, docs: [...prev.docs, ...more], page: prev.page + 1, hasMore: Boolean(response.next), count: response.count ?? prev.count };
      });
    } catch (error) {
      showToast(describeApiError(error, 'Weitere Dokumente konnten nicht geladen werden.'), { tone: 'error' });
    } finally {
      setLoadingMore(false);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    const key = currentKey.current;
    try {
      const response = await fetchPage(1);
      if (currentKey.current !== key) return;
      const list = response.results ?? [];
      setResult({ key, docs: list, count: response.count ?? list.length, page: 1, hasMore: Boolean(response.next), error: null });
      void taxonomy.refresh();
    } catch (error) {
      showToast(describeApiError(error, 'Aktualisieren fehlgeschlagen.'), { tone: 'error' });
    } finally {
      setRefreshing(false);
    }
  };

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
  const onPreviewDoc = useCallback((doc: PaperlessDocument) => openDocument(doc, 'preview'), [openDocument]);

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

  const renderRow = ({ item }: { item: Row }) => {
    if (item.type === 'header') {
      return (
        <Text variant="footnote" color="textSecondary" weight="600" style={[styles.groupLabel, { marginTop: space.md, marginBottom: space.sm }]}>
          {item.label.toUpperCase()}
        </Text>
      );
    }
    if (item.type === 'grid') {
      return (
        <View style={[styles.gridRow, { gap: cardGap, marginBottom: space.lg }]}>
          {item.docs.map((doc) => (
            <DocumentCard
              key={doc.id}
              doc={doc}
              width={cardWidth}
              badge={badges.get(doc.id)}
              unread={(doc.versions?.length ?? 0) > 1 && isDocumentUnread(doc)}
              selectMode={selectMode}
              selected={selectMode && selectedIds.includes(doc.id)}
              onPress={onPressDoc}
              onLongPress={onLongPressDoc}
              onToggleSelect={onToggleDoc}
              onPreview={onPreviewDoc}
            />
          ))}
        </View>
      );
    }
    return (
      <View
        style={{
          backgroundColor: colors.surface,
          borderTopLeftRadius: item.first ? radius.card : 0,
          borderTopRightRadius: item.first ? radius.card : 0,
          borderBottomLeftRadius: item.last ? radius.card : 0,
          borderBottomRightRadius: item.last ? radius.card : 0,
          overflow: 'hidden',
          marginBottom: item.last ? space.sm : 0,
        }}
      >
        <DocumentListRow
          doc={item.doc}
          badge={badges.get(item.doc.id)}
          unread={(item.doc.versions?.length ?? 0) > 1 && isDocumentUnread(item.doc)}
          selectMode={selectMode}
          selected={selectMode && selectedIds.includes(item.doc.id)}
          isLast={item.last}
          onPress={onPressDoc}
          onLongPress={onLongPressDoc}
          onToggleSelect={onToggleDoc}
        />
      </View>
    );
  };

  // --- header ------------------------------------------------------------------------------------------
  const title = mode === 'inbox' ? 'Posteingang' : (savedView?.name ?? 'Dokumente');
  const subtitle = loading && !docs.length ? 'Wird geladen …' : result.count === 1 ? '1 Dokument' : `${formatNumber(result.count)} Dokumente`;
  const filtersActive = hasActiveFilters(filters);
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
        <GlassCircleButton
          icon={viewMode === 'grid' ? 'list' : 'grid'}
          onPress={toggleViewMode}
          accessibilityLabel={viewMode === 'grid' ? 'Als Liste anzeigen' : 'Als Karten anzeigen'}
        />
      )}
      <GlassCircleButton
        icon={selectMode ? 'close' : 'select'}
        onPress={() => (selectMode ? clearSelection() : startSelection())}
        accessibilityLabel={selectMode ? 'Auswahl beenden' : 'Auswählen'}
      />
      <GlassCircleButton icon="add" onPress={() => router.push('/upload')} accessibilityLabel="Dokument hochladen" />
    </>
  );

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      <ScreenHeader title={title} subtitle={subtitle} />
      <SegmentedControl<ListMode>
        options={[
          { value: 'all', label: 'Alle' },
          { value: 'inbox', label: 'Posteingang' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {savedView || filtersActive || customFieldQuery ? (
        <View style={[styles.wrap, { gap: space.xs }]}>
          {savedView ? (
            <Chip label={savedView.name} icon="savedView" selected onRemove={() => selectSavedView(null)} accessibilityLabel={`Ansicht ${savedView.name}`} />
          ) : null}
          {customFieldQuery ? (
            <Chip label="Eigenes Feld" icon="customField" selected onRemove={() => setCustomFieldQuery(null)} />
          ) : null}
          {filtersActive ? (
            <Chip label="Filter aktiv" icon="filter" onRemove={() => setFilters(emptyFilterState())} />
          ) : null}
        </View>
      ) : null}
      <QuickFilterBar filters={filters} onChange={setFilters} onOpenFilter={() => setFilterOpen(true)} inset={gutter} />
      <View style={[styles.sortRow, { gap: space.xs }]}>
        <SegmentedControl<SortField> options={SORT_OPTIONS} value={sortField} onChange={setSortField} style={styles.flex} />
        <GlassPill
          label={sortReverse ? '↓' : '↑'}
          onPress={() => setSortReverse((value) => !value)}
          accessibilityLabel={sortReverse ? 'Absteigend sortiert, tippen für aufsteigend' : 'Aufsteigend sortiert, tippen für absteigend'}
        />
      </View>
      {result.error && result.key === requestKey ? (
        <Banner tone="danger" title="Fehler beim Laden" message={result.error} actionLabel="Erneut versuchen" onAction={() => void refresh()} />
      ) : null}
    </View>
  );

  const empty =
    loading || waitingForView ? (
      <EmptyState loading title="Dokumente werden geladen …" />
    ) : result.error ? null : (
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

  return (
    <View style={[styles.flex, { backgroundColor: colors.canvas }]}>
      <Animated.FlatList
        data={rows}
        keyExtractor={(item) => item.key}
        renderItem={renderRow}
        ListHeaderComponent={header}
        ListEmptyComponent={empty ?? undefined}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{ marginVertical: space.lg }} color={colors.textSecondary} /> : undefined}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.6}
        onScroll={onScroll}
        scrollEventThrottle={16}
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
        extraData={[selectedIds, selectMode, badges, cardWidth]}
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  sortRow: { flexDirection: 'row', alignItems: 'center' },
  gridRow: { flexDirection: 'row', alignItems: 'flex-start' },
  groupLabel: { letterSpacing: 0.4 },
});
