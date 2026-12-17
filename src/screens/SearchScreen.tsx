import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import {
  Button,
  Chip,
  DocumentThumbnail,
  EmptyState,
  Icon,
  InsetList,
  ListRow,
  ScreenContainer,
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
import { useRevision } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTaxonomy } from '../state/TaxonomyContext';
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

type Filter = 'correspondent' | 'documentType' | 'tag';

interface SearchResult {
  key: string;
  docs: PaperlessDocument[];
  count: number;
  page: number;
  hasMore: boolean;
  error: string | null;
}

/** Tab „Suche“: Volltext / Titel / erweiterte Suche, Vorschläge, letzte Suchen, Filter, Treffer mit Auszug. */
export function SearchScreen() {
  const { colors, space, radius } = useTheme();
  const gutter = useScreenGutter();
  const { paperless } = useApi();
  const taxonomy = useTaxonomy();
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

  const remember = (term: string) => {
    const value = term.trim();
    if (!value) return;
    const next = [value, ...recent.filter((x) => x.toLowerCase() !== value.toLowerCase())].slice(0, RECENT_MAX);
    setRecent(next);
    void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
  };

  const clearRecent = () => {
    setRecent([]);
    void AsyncStorage.removeItem(RECENT_KEY).catch(() => {});
  };

  // debounce the query
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(input.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input]);

  // autocomplete on the last word
  const lastWord = input.split(/\s+/).pop() ?? '';
  useEffect(() => {
    if (mode === 'query' || lastWord.length < 2) return;
    let alive = true;
    const timer = setTimeout(() => {
      paperless.search
        .autocomplete(lastWord, 8)
        .then((values) => {
          if (alive) setSuggestions({ term: lastWord, values: Array.isArray(values) ? values : [] });
        })
        .catch(() => {});
    }, AUTOCOMPLETE_DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [paperless, lastWord, mode]);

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
  const requestKey = `${JSON.stringify(query)}|${documentsRevision}`;

  useEffect(() => {
    if (!active) return;
    let alive = true;
    paperless.documents
      .list({ ...query, page: 1 })
      .then((response) => {
        if (!alive) return;
        const docs = response.results ?? [];
        setResult({ key: requestKey, docs, count: response.count ?? docs.length, page: 1, hasMore: Boolean(response.next), error: null });
      })
      .catch((error) => {
        if (!alive) return;
        setResult({ key: requestKey, docs: [], count: 0, page: 1, hasMore: false, error: describeApiError(error, 'Die Suche ist fehlgeschlagen.') });
      });
    return () => {
      alive = false;
    };
  }, [paperless, query, requestKey, active]);

  const loading = active && (result?.key !== requestKey || input.trim() !== debounced);
  const shown = active && result ? result : null;

  const loadMore = async () => {
    if (!shown || !shown.hasMore || loadingMore) return;
    const key = shown.key;
    setLoadingMore(true);
    try {
      const response = await paperless.documents.list({ ...query, page: shown.page + 1 });
      setResult((prev) => {
        if (!prev || prev.key !== key) return prev;
        const seen = new Set(prev.docs.map((doc) => doc.id));
        return {
          ...prev,
          docs: [...prev.docs, ...(response.results ?? []).filter((doc) => !seen.has(doc.id))],
          page: prev.page + 1,
          hasMore: Boolean(response.next),
        };
      });
    } catch {
      // keep the shown results
    } finally {
      setLoadingMore(false);
    }
  };

  const applySuggestion = (value: string) => {
    hapticSelection();
    const words = input.split(/\s+/);
    words[words.length - 1] = value;
    const next = `${words.join(' ')} `;
    setInput(next);
    setDebounced(next.trim());
    remember(next);
  };

  const openResult = (doc: PaperlessDocument) => {
    if (debounced) remember(debounced);
    const ids = (shown?.docs ?? []).map((d) => d.id);
    router.push({ pathname: '/dokument/[id]', params: { id: String(doc.id), docIds: ids.slice(0, 120).join(',') } });
  };

  const showSuggestions = focused && mode !== 'query' && suggestions.term === lastWord && suggestions.values.length > 0 && lastWord.length >= 2;
  const filterLabel = (kind: Filter): string => {
    if (kind === 'correspondent') return filters.correspondent !== null ? taxonomy.correspondentName(filters.correspondent) : 'Korrespondent';
    if (kind === 'documentType') return filters.documentType !== null ? taxonomy.documentTypeName(filters.documentType) : 'Dokumenttyp';
    return filters.tag !== null ? (taxonomy.tagById(filters.tag)?.name ?? 'Tag') : 'Tag';
  };
  const filterValue = (kind: Filter) => (kind === 'correspondent' ? filters.correspondent : kind === 'documentType' ? filters.documentType : filters.tag);
  const setFilter = (kind: Filter, value: number | null) => setFilters((prev) => ({ ...prev, [kind]: value }));

  return (
    <ScreenContainer header={{ title: 'Suche' }} keyboardAvoiding>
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
          {MODES.map((m) => (
            <Chip key={m.value} label={m.label} selected={mode === m.value} onPress={() => setMode(m.value)} />
          ))}
          <View style={{ width: space.xs }} />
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
        <Text variant="caption1" color="textTertiary">
          {modeInfo.hint}
        </Text>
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
      ) : null}

      {active ? (
        <View style={{ gap: space.sm }}>
          <View style={[styles.row, { gap: space.xs }]}>
            <Text variant="footnote" color="textSecondary" weight="600" style={styles.flex}>
              {loading && !shown ? 'Suche …' : shown ? (shown.count === 1 ? '1 Treffer' : `${formatNumber(shown.count)} Treffer`) : ''}
            </Text>
            {loading ? <ActivityIndicator size="small" /> : null}
          </View>
          {shown?.error ? (
            <EmptyState icon="error" title="Suche fehlgeschlagen" message={shown.error} />
          ) : shown && !shown.docs.length && !loading ? (
            <EmptyState icon="search" title="Keine Treffer" message="Anderer Suchbegriff oder anderer Modus?" />
          ) : null}
          {shown?.docs.length ? (
            <View
              style={[
                styles.results,
                { backgroundColor: colors.surface, borderRadius: radius.card, borderColor: colors.borderSubtle, opacity: loading ? 0.6 : 1 },
              ]}
            >
              {shown.docs.map((doc, index) => (
                <SearchResultRow key={doc.id} doc={doc} isLast={index === shown.docs.length - 1} onPress={openResult} />
              ))}
            </View>
          ) : null}
          {shown?.hasMore ? (
            <Button label="Weitere Treffer laden" variant="secondary" onPress={() => void loadMore()} loading={loadingMore} />
          ) : null}
        </View>
      ) : null}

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
    </ScreenContainer>
  );
}

function SearchResultRow({ doc, isLast, onPress }: { doc: PaperlessDocument; isLast: boolean; onPress: (doc: PaperlessDocument) => void }) {
  const { colors, space } = useTheme();
  const taxonomy = useTaxonomy();
  const correspondent = taxonomy.correspondentById(doc.correspondent)?.name;
  const highlights = parseHighlights(doc.__search_hit__?.highlights);
  const noteHighlights = parseHighlights(doc.__search_hit__?.note_highlights);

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
}

function Snippet({ segments }: { segments: HighlightSegment[] }) {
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
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  top: { alignItems: 'flex-start' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  results: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  dot: { width: 7, height: 7, borderRadius: 4 },
  separator: { height: StyleSheet.hairlineWidth },
});
