import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActionMenu,
  Button,
  Chip,
  CollapsingBar,
  DocumentThumbnail,
  EmptyState,
  Icon,
  InsetList,
  ListRow,
  NAV_BAR_HEIGHT,
  ScreenHeader,
  Section,
  Text,
  TextField,
  useScreenGutter,
} from '../components';
import { describeApiError } from '../api/client';
import type { PaperlessDocument } from '../api/types';
import { DOCUMENT_LIST_FIELDS } from '../features/documents/filterState';
import { PickerSheet } from '../features/documents/PickerSheet';
import { parseHighlights, type HighlightSegment } from '../features/documents/searchHighlight';
import { usePickerItems } from '../features/documents/usePickerItems';
import { formatDate, formatNumber } from '../lib/format';
import { selection as hapticSelection } from '../lib/haptics';
import { appResponseCache } from '../lib/responseCache';
import { prefetchThumbnails } from '../lib/thumbnailPrefetch';
import { useRevision } from '../state/AppStateContext';
import { useApi, useSessionScope } from '../state/AuthContext';
import { useTaxonomyLookup } from '../state/TaxonomyContext';
import { correspondentColor, useTheme } from '../theme';

type SearchMode = 'text' | 'title' | 'query';

const MODES: readonly { value: SearchMode; label: string; param: string; hint: string }[] = [
  { value: 'text', label: 'Volltext', param: 'text', hint: 'Titel und Inhalt' },
  { value: 'title', label: 'Titel', param: 'title_search', hint: 'Nur im Titel' },
  { value: 'query', label: 'Erweitert', param: 'query', hint: 'Suchsyntax, z. B. tag:rechnung created:[2025 to 2026]' },
];

const RECENT_KEY = 'paperless:search:recent';
const RECENT_MAX = 10;
const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 450;
const AUTOCOMPLETE_DEBOUNCE_MS = 200;
const SEARCH_STALE_MS = 30_000;
const AUTOCOMPLETE_STALE_MS = 60_000;

type Filter = 'correspondent' | 'documentType' | 'tag';

interface CachedSearchPage {
  docs: PaperlessDocument[];
  count: number;
  page: number;
  hasMore: boolean;
}

interface SearchResult extends CachedSearchPage {
  key: string;
  error: string | null;
}

const keyExtractor = (doc: PaperlessDocument) => String(doc.id);

/** Tab „Suche“: Volltext / Titel / erweiterte Suche, Vorschläge, letzte Suchen, Filter, virtualisierte Treffer mit Auszug. */
export function SearchScreen() {
  const { colors, space, radius, layout } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useScreenGutter();
  const api = useApi();
  const { paperless } = api;
  const scope = useSessionScope();
  const taxonomy = useTaxonomyLookup();
  const items = usePickerItems();
  const documentsRevision = useRevision('documents');

  const [input, setInput] = useState('');
  const [mode, setMode] = useState<SearchMode>('text');
  const [focused, setFocused] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<{ term: string; values: string[] }>({ term: '', values: [] });
  const [filters, setFilters] = useState<{ correspondent: number | null; documentType: number | null; tag: number | null }>({
    correspondent: null,
    documentType: null,
    tag: null,
  });
  const [picker, setPicker] = useState<Filter | null>(null);
  const [debounced, setDebounced] = useState('');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  // recent searches
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(RECENT_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecent(parsed.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const remember = useCallback((term: string) => {
    const value = term.trim();
    if (!value) return;
    setRecent((prev) => {
      const next = [value, ...prev.filter((x) => x.toLowerCase() !== value.toLowerCase())].slice(0, RECENT_MAX);
      void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const clearRecent = useCallback(() => {
    setRecent([]);
    void AsyncStorage.removeItem(RECENT_KEY).catch(() => {});
  }, []);

  // debounce the query
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(input.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input]);

  // autocomplete on the last word (with SWR cache)
  const lastWord = input.split(/\s+/).pop() ?? '';
  useEffect(() => {
    if (mode === 'query' || lastWord.length < 2) return;
    let alive = true;
    const timer = setTimeout(() => {
      const acKey = `search:ac:${lastWord.toLowerCase()}`;
      const loader = () => paperless.search.autocomplete(lastWord, 8);
      (scope ? appResponseCache.fetch(scope, acKey, loader, { staleTimeMs: AUTOCOMPLETE_STALE_MS, tags: ['documents'] }) : loader())
        .then((values) => {
          if (alive) setSuggestions({ term: lastWord, values: Array.isArray(values) ? values : [] });
        })
        .catch(() => {});
    }, AUTOCOMPLETE_DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [paperless, lastWord, mode, scope]);

  const modeInfo = MODES.find((m) => m.value === mode) ?? MODES[0];
  const hasFilter = filters.correspondent !== null || filters.documentType !== null || filters.tag !== null;
  const active = debounced.length > 0 || hasFilter;

  const query = useMemo(() => {
    const params: Record<string, string | number | boolean> = { page_size: PAGE_SIZE, truncate_content: true };
    if (debounced) params[modeInfo.param] = debounced;
    else params.fields = DOCUMENT_LIST_FIELDS;
    if (filters.correspondent !== null) params.correspondent__id__in = String(filters.correspondent);
    if (filters.documentType !== null) params.document_type__id__in = String(filters.documentType);
    if (filters.tag !== null) params.tags__id__all = String(filters.tag);
    // full text results come by relevance; the rest newest first
    if (!(debounced && mode === 'query')) params.ordering = '-created';
    return params;
  }, [debounced, modeInfo.param, filters, mode]);
  const queryKey = JSON.stringify(query);
  const cacheKey = `search:query:${queryKey}`;
  const requestKey = `${queryKey}|${documentsRevision}`;

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const loader = async (): Promise<CachedSearchPage> => {
      const response = await paperless.documents.list({ ...query, page: 1 });
      const docs = response.results ?? [];
      return { docs, count: response.count ?? docs.length, page: 1, hasMore: Boolean(response.next) };
    };
    const run = scope
      ? appResponseCache.fetch<CachedSearchPage>(scope, cacheKey, loader, { staleTimeMs: SEARCH_STALE_MS, tags: ['documents'] })
      : loader();

    run
      .then((pageData) => {
        if (!alive) return;
        setResult({ key: requestKey, ...pageData, error: null });
        if (scope && pageData.docs.length) prefetchThumbnails(api, scope, pageData.docs.slice(0, 12), 12);
      })
      .catch((error) => {
        if (!alive) return;
        setResult({ key: requestKey, docs: [], count: 0, page: 1, hasMore: false, error: describeApiError(error, 'Die Suche ist fehlgeschlagen.') });
      });
    return () => {
      alive = false;
    };
  }, [paperless, query, requestKey, active, scope, cacheKey, api]);

  const cachedForQuery = useMemo(
    () => (active && scope ? appResponseCache.peek<CachedSearchPage>(scope, cacheKey) : undefined),
    [active, scope, cacheKey],
  );
  const shown = useMemo<SearchResult | null>(() => {
    if (!active) return null;
    if (result && result.key.split('|')[0] === queryKey) return result;
    if (cachedForQuery) return { key: `${queryKey}|cached`, ...cachedForQuery, error: null };
    return result;
  }, [active, result, queryKey, cachedForQuery]);
  const loading = active && ((result?.key !== requestKey && !cachedForQuery) || input.trim() !== debounced);

  const loadMore = useCallback(async () => {
    if (!shown || !shown.hasMore || loadingMore) return;
    const key = shown.key;
    setLoadingMore(true);
    try {
      const response = await paperless.documents.list({ ...query, page: shown.page + 1 });
      const incoming = response.results ?? [];
      if (scope && incoming.length) prefetchThumbnails(api, scope, incoming.slice(0, 12), 12);
      setResult((prev) => {
        if (!prev || prev.key !== key) return prev;
        const seen = new Set(prev.docs.map((doc) => doc.id));
        const nextDocs = [...prev.docs, ...incoming.filter((doc) => !seen.has(doc.id))];
        const nextPage = prev.page + 1;
        const nextHasMore = Boolean(response.next);
        if (scope) {
          appResponseCache.set<CachedSearchPage>(
            scope,
            cacheKey,
            { docs: nextDocs, count: prev.count, page: nextPage, hasMore: nextHasMore },
            { staleTimeMs: SEARCH_STALE_MS, tags: ['documents'] },
          );
        }
        return { ...prev, docs: nextDocs, page: nextPage, hasMore: nextHasMore };
      });
    } catch {
      // keep the shown results
    } finally {
      setLoadingMore(false);
    }
  }, [shown, loadingMore, paperless, query, scope, api, cacheKey]);

  const applySuggestion = useCallback(
    (value: string) => {
      hapticSelection();
      const words = input.split(/\s+/);
      words[words.length - 1] = value;
      const next = `${words.join(' ')} `;
      setInput(next);
      setDebounced(next.trim());
      remember(next);
    },
    [input, remember],
  );

  const shownDocsRef = useRef<PaperlessDocument[]>([]);
  const debouncedRef = useRef(debounced);
  useEffect(() => {
    shownDocsRef.current = shown?.docs ?? [];
    debouncedRef.current = debounced;
  }, [shown?.docs, debounced]);

  const openResult = useCallback(
    (doc: PaperlessDocument) => {
      if (debouncedRef.current) remember(debouncedRef.current);
      const ids = shownDocsRef.current.map((d) => d.id);
      router.push({ pathname: '/dokument/[id]', params: { id: String(doc.id), docIds: ids.slice(0, 120).join(',') } });
    },
    [remember],
  );

  const showSuggestions = focused && mode !== 'query' && suggestions.term === lastWord && suggestions.values.length > 0 && lastWord.length >= 2;
  const filterLabel = (kind: Filter): string => {
    if (kind === 'correspondent') return filters.correspondent !== null ? taxonomy.correspondentName(filters.correspondent) : 'Korrespondent';
    if (kind === 'documentType') return filters.documentType !== null ? taxonomy.documentTypeName(filters.documentType) : 'Dokumenttyp';
    return filters.tag !== null ? (taxonomy.tagById(filters.tag)?.name ?? 'Tag') : 'Tag';
  };
  const filterValue = (kind: Filter) => (kind === 'correspondent' ? filters.correspondent : kind === 'documentType' ? filters.documentType : filters.tag);
  const setFilter = (kind: Filter, value: number | null) => setFilters((prev) => ({ ...prev, [kind]: value }));

  const listDocs = active && shown?.docs.length ? shown.docs : [];
  const docCount = listDocs.length;

  const renderItem = useCallback(
    ({ item, index }: { item: PaperlessDocument; index: number }) => {
      const first = index === 0;
      const last = index === docCount - 1;
      return (
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: first ? radius.card : 0,
            borderTopRightRadius: first ? radius.card : 0,
            borderBottomLeftRadius: last ? radius.card : 0,
            borderBottomRightRadius: last ? radius.card : 0,
            borderLeftWidth: StyleSheet.hairlineWidth,
            borderRightWidth: StyleSheet.hairlineWidth,
            borderTopWidth: first ? StyleSheet.hairlineWidth : 0,
            borderBottomWidth: last ? StyleSheet.hairlineWidth : 0,
            borderColor: colors.borderSubtle,
            overflow: 'hidden',
            opacity: loading ? 0.6 : 1,
          }}
        >
          <SearchResultRow doc={item} isLast={last} onPress={openResult} />
        </View>
      );
    },
    [docCount, colors.surface, colors.borderSubtle, radius.card, loading, openResult],
  );

  const isIos = Platform.OS === 'ios';
  const collapsing = Platform.OS !== 'web';
  const [scrollY] = useState(() => new Animated.Value(0));
  const restOffset = isIos ? -insets.top : 0;
  const paddingTop = collapsing ? (isIos ? NAV_BAR_HEIGHT : insets.top + NAV_BAR_HEIGHT) : space.xs;
  const barScroll = useMemo(() => Animated.add(scrollY, -restOffset), [scrollY, restOffset]);
  const onScroll = useMemo(
    () => (collapsing ? Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true }) : undefined),
    [collapsing, scrollY],
  );

  const header = (
    <View style={{ gap: layout.sectionGap, paddingBottom: active && listDocs.length ? space.sm : 0 }}>
      <ScreenHeader title="Suche" />
      <View style={{ gap: space.sm }}>
        <TextField
          icon="search"
          placeholder={mode === 'title' ? 'Titel durchsuchen' : mode === 'query' ? 'Suchanfrage' : 'Dokumente durchsuchen'}
          value={input}
          onChangeText={setInput}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={() => {
            setDebounced(input.trim());
            remember(input);
          }}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="always"
          accessibilityLabel="Suchbegriff"
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -gutter }} contentContainerStyle={{ paddingHorizontal: gutter, gap: space.xs }}>
          {/* one chip for the search mode (a menu) instead of three next to the filters */}
          <ActionMenu
            title="Suchen in …"
            actions={MODES.map((m) => ({ label: `${m.label} – ${m.hint.split(',')[0]}`, checked: mode === m.value, onPress: () => setMode(m.value) }))}
          >
            <Chip label={modeInfo.label} icon="chevronDown" selected accessibilityLabel={`Suchmodus: ${modeInfo.label}. Ändern`} />
          </ActionMenu>
          {(['correspondent', 'documentType', 'tag'] as Filter[]).map((kind) => {
            const value = filterValue(kind);
            const tag = kind === 'tag' && value !== null ? taxonomy.tagById(value) : undefined;
            return (
              <Chip
                key={kind}
                label={filterLabel(kind)}
                icon={value === null ? (kind === 'tag' ? 'tag' : kind === 'correspondent' ? 'correspondent' : 'documentType') : undefined}
                dotColor={kind === 'correspondent' && value !== null ? correspondentColor(value) : undefined}
                color={tag?.color}
                selected={value !== null && kind !== 'tag'}
                onPress={() => setPicker(kind)}
                onRemove={value !== null ? () => setFilter(kind, null) : undefined}
              />
            );
          })}
        </ScrollView>
        {mode === 'query' ? (
          <Text variant="caption1" color="textTertiary">
            {modeInfo.hint}
          </Text>
        ) : null}
      </View>

      {showSuggestions ? (
        <View style={[styles.wrap, { gap: space.xs }]}>
          {suggestions.values.map((value) => (
            <Chip key={value} label={value} icon="search" onPress={() => applySuggestion(value)} />
          ))}
        </View>
      ) : null}

      {!active ? (
        recent.length ? (
          <Section title="Letzte Suchen" actionLabel="Löschen" onActionPress={clearRecent}>
            <InsetList>
              {recent.map((term, index) => (
                <ListRow
                  key={term}
                  title={term}
                  icon="clock"
                  iconPlain
                  numberOfLines={1}
                  onPress={() => {
                    setInput(term);
                    setDebounced(term);
                  }}
                  isLast={index === recent.length - 1}
                />
              ))}
            </InsetList>
          </Section>
        ) : (
          <EmptyState icon="search" title="Dokumente finden" message="Suche nach Titel, Inhalt oder Notizen. Filter grenzen die Treffer ein." />
        )
      ) : (
        <View style={{ gap: space.sm }}>
          <View style={[styles.row, { gap: space.xs }]}>
            <Text variant="footnote" color="textSecondary" weight="600" style={styles.flex}>
              {loading && !shown ? 'Suche …' : shown ? (shown.count === 1 ? '1 Treffer' : `${formatNumber(shown.count)} Treffer`) : ''}
            </Text>
            {/* always mounted (hidden when idle): the results must not jump on every keystroke */}
            <ActivityIndicator size="small" animating={loading} hidesWhenStopped />
          </View>
          {shown?.error ? (
            <EmptyState icon="error" title="Suche fehlgeschlagen" message={shown.error} />
          ) : shown && !shown.docs.length && !loading ? (
            <EmptyState icon="search" title="Keine Treffer" message="Anderer Suchbegriff oder anderer Modus?" />
          ) : null}
        </View>
      )}
    </View>
  );

  const footer =
    active && shown?.hasMore ? (
      <View style={{ marginTop: space.sm }}>
        <Button label="Weitere Treffer laden" variant="secondary" onPress={() => void loadMore()} loading={loadingMore} />
      </View>
    ) : undefined;

  const handleEndReached = useCallback(() => {
    if (shown?.hasMore && !loadingMore) void loadMore();
  }, [shown?.hasMore, loadingMore, loadMore]);

  const list = (
    <Animated.FlatList
      data={listDocs}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      onEndReached={handleEndReached}
      onEndReachedThreshold={0.5}
      onScroll={onScroll}
      scrollEventThrottle={16}
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      windowSize={7}
      updateCellsBatchingPeriod={40}
      contentInsetAdjustmentBehavior={isIos ? 'automatic' : undefined}
      contentContainerStyle={{
        paddingTop,
        paddingBottom: space.xxl,
        paddingHorizontal: gutter,
        width: '100%',
        maxWidth: layout.maxContentWidth + gutter * 2,
        alignSelf: 'center',
      }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    />
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.canvas }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={isIos ? 'padding' : undefined}>
        {list}
      </KeyboardAvoidingView>
      {collapsing ? <CollapsingBar header={{ title: 'Suche' }} scrollY={barScroll} gutter={gutter} /> : null}

      {(['correspondent', 'documentType', 'tag'] as Filter[]).map((kind) => (
        <PickerSheet
          key={kind}
          visible={picker === kind}
          title={kind === 'correspondent' ? 'Korrespondent' : kind === 'documentType' ? 'Dokumenttyp' : 'Tag'}
          items={kind === 'correspondent' ? items.correspondents : kind === 'documentType' ? items.documentTypes : items.tags}
          selected={filterValue(kind) !== null ? [filterValue(kind) as number] : []}
          noneLabel="Alle"
          onChange={([id]) => setFilter(kind, id ?? null)}
          onClose={() => setPicker(null)}
        />
      ))}
    </View>
  );
}

const SearchResultRow = memo(function SearchResultRow({
  doc,
  isLast,
  onPress,
}: {
  doc: PaperlessDocument;
  isLast: boolean;
  onPress: (doc: PaperlessDocument) => void;
}) {
  const { colors, space } = useTheme();
  const taxonomy = useTaxonomyLookup();
  const correspondent = taxonomy.correspondentById(doc.correspondent)?.name;
  const highlightsRaw = doc.__search_hit__?.highlights;
  const noteHighlightsRaw = doc.__search_hit__?.note_highlights;
  const highlights = useMemo(() => parseHighlights(highlightsRaw), [highlightsRaw]);
  const noteHighlights = useMemo(() => parseHighlights(noteHighlightsRaw), [noteHighlightsRaw]);

  return (
    <Pressable
      onPress={() => onPress(doc)}
      accessibilityRole="button"
      accessibilityLabel={[doc.title, correspondent, formatDate(doc.created)].filter(Boolean).join(', ')}
      style={({ pressed }) => ({ backgroundColor: pressed ? colors.surfaceHover : colors.transparent })}
    >
      <View style={[styles.row, styles.top, { padding: space.sm, paddingHorizontal: space.md, gap: space.sm }]}>
        <DocumentThumbnail documentId={doc.id} cacheKey={doc.modified} width={40} height={53} radius={5} />
        <View style={[styles.flex, { gap: 3 }]}>
          <Text variant="subheadline" weight="600" numberOfLines={2}>
            {doc.title || 'Ohne Titel'}
          </Text>
          <View style={[styles.row, { gap: space.xxs + 2 }]}>
            {correspondent ? <View style={[styles.dot, { backgroundColor: correspondentColor(doc.correspondent) }]} /> : null}
            <Text variant="caption1" color="textSecondary" numberOfLines={1} style={styles.flex}>
              {[correspondent, formatDate(doc.created)].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {highlights.length ? <Snippet segments={highlights} /> : null}
          {noteHighlights.length ? (
            <View style={[styles.row, styles.top, { gap: space.xxs }]}>
              <Icon name="notes" size={12} color="textTertiary" />
              <View style={styles.flex}>
                <Snippet segments={noteHighlights} />
              </View>
            </View>
          ) : null}
        </View>
        <Icon name="chevronRight" size={13} color="textTertiary" weight="semibold" />
      </View>
      {!isLast ? <View style={[styles.separator, { marginLeft: space.md + 40 + space.sm, backgroundColor: colors.separator }]} /> : null}
    </Pressable>
  );
});

const Snippet = memo(function Snippet({ segments }: { segments: HighlightSegment[] }) {
  const { colors } = useTheme();
  return (
    <Text variant="caption1" color="textSecondary" numberOfLines={3}>
      {segments.map((segment, index) =>
        segment.highlight ? (
          <Text key={index} variant="caption1" weight="700" rawColor={colors.accent}>
            {segment.text}
          </Text>
        ) : (
          segment.text
        ),
      )}
    </Text>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  top: { alignItems: 'flex-start' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  separator: { height: StyleSheet.hairlineWidth },
});
