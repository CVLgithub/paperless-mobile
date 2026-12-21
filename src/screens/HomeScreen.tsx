import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import {
  DocumentThumbnail,
  EmptyState,
  GlassCircleButton,
  GlassSurface,
  Icon,
  InsetList,
  ListRow,
  ScreenContainer,
  Section,
  StatusBadge,
  Text,
  useScreenGutter,
} from '../components';
import type { PaperlessDocument, Statistics } from '../api/types';
import { DocumentCard } from '../features/documents/DocumentCard';
import { DOCUMENT_LIST_FIELDS, chunkRows, gridColumns, orderedSavedViewIds } from '../features/documents/filterState';
import { useBackgroundJobToasts } from '../features/documents/useBackgroundJobToasts';
import { useStudiumBadges } from '../features/documents/useStudiumBadges';
import { formatDate, formatNumber, toDateKey } from '../lib/format';
import { impactLight } from '../lib/haptics';
import { appResponseCache } from '../lib/responseCache';
import { prefetchThumbnails } from '../lib/thumbnailPrefetch';
import {
  useAppActions,
  useDocumentUnread,
  useJobs,
  useRevision,
  useStudiumBadge,
  useVersionInbox,
} from '../state/AppStateContext';
import { useApi, useAuth, useSessionScope } from '../state/AuthContext';
import { useTaxonomy } from '../state/TaxonomyContext';
import { STUDIUM_STATUS_LABELS, type StudiumEvent, type StudiumEventStatus } from '../studium/types';
import { eventTitle, formatTimeRange, seriesColor, statusIcon } from '../studium/utils';
import { savedViewIconName, useTheme, type ColorTokenKey } from '../theme';
import type { StatusTone } from '../components/StatusBadge';

const RECENT_COUNT = 8;
const INBOX_COUNT = 10;
const HOME_CACHE_KEY = 'home:dashboard';
const HOME_STALE_MS = 30_000;

interface HomeData {
  statistics: Statistics | null;
  recent: PaperlessDocument[];
  inbox: PaperlessDocument[];
  events: StudiumEvent[] | null;
  activeTasks: number | null;
}

const EMPTY: HomeData = { statistics: null, recent: [], inbox: [], events: null, activeTasks: null };

function statusTone(status: StudiumEventStatus): StatusTone {
  switch (status) {
    case 'documented':
      return 'success';
    case 'gap':
      return 'warn';
    case 'cancelled':
      return 'danger';
    case 'pending':
      return 'accent';
    default:
      return 'neutral';
  }
}

/** Tab „Übersicht“: KPIs, Studium heute, Posteingang, Favoriten, zuletzt hinzugefügt. */
export function HomeScreen() {
  const { colors, space, radius } = useTheme();
  const { width } = useWindowDimensions();
  const gutter = useScreenGutter();
  const api = useApi();
  const { paperless, studium } = api;
  const scope = useSessionScope();
  const { uiSettings } = useAuth();
  const taxonomy = useTaxonomy();
  const { versionInboxUnread } = useVersionInbox();
  const { studiumProblemCount } = useStudiumBadge();
  const { runningJobCount: runningJobs } = useJobs();
  const isDocumentUnread = useDocumentUnread();
  const { refreshStudiumProblems, refreshVersionInbox } = useAppActions();
  const documentsRevision = useRevision('documents');
  const studiumRevision = useRevision('studium');
  const tasksRevision = useRevision('tasks');

  const cachedHome = scope ? appResponseCache.peek<HomeData>(scope, HOME_CACHE_KEY) : undefined;
  const [data, setData] = useState<HomeData>(() => cachedHome ?? EMPTY);
  const [loaded, setLoaded] = useState(() => cachedHome !== undefined);
  const [refreshing, setRefreshing] = useState(false);
  // the home tab is always mounted: it announces finished background jobs
  useBackgroundJobToasts();

  const load = useCallback(
    async (force = false): Promise<HomeData> => {
      const today = toDateKey(new Date());
      const [statistics, recent, inbox, calendar, tasks] = await Promise.allSettled([
        scope
          ? appResponseCache.fetch(scope, 'statistics', () => paperless.statistics(), {
              staleTimeMs: HOME_STALE_MS,
              tags: ['statistics', 'documents', 'home'],
              force,
            })
          : paperless.statistics(),
        scope
          ? appResponseCache.fetch(
              scope,
              'home:recent',
              () => paperless.documents.list({ page: 1, page_size: RECENT_COUNT, ordering: '-added', fields: DOCUMENT_LIST_FIELDS }),
              { staleTimeMs: HOME_STALE_MS, tags: ['documents', 'home'], force },
            )
          : paperless.documents.list({ page: 1, page_size: RECENT_COUNT, ordering: '-added', fields: DOCUMENT_LIST_FIELDS }),
        scope
          ? appResponseCache.fetch(
              scope,
              'home:inbox',
              () =>
                paperless.documents.list({
                  page: 1,
                  page_size: INBOX_COUNT,
                  ordering: '-added',
                  is_in_inbox: 1,
                  fields: DOCUMENT_LIST_FIELDS,
                }),
              { staleTimeMs: HOME_STALE_MS, tags: ['documents', 'home'], force },
            )
          : paperless.documents.list({
              page: 1,
              page_size: INBOX_COUNT,
              ordering: '-added',
              is_in_inbox: 1,
              fields: DOCUMENT_LIST_FIELDS,
            }),
        scope
          ? appResponseCache.fetch(scope, `studium:calendar:${today}|${today}`, () => studium.calendar(today, today), {
              staleTimeMs: 60_000,
              tags: ['studium', 'home'],
              force,
            })
          : studium.calendar(today, today),
        scope
          ? appResponseCache.fetch(scope, 'tasks:active', () => paperless.tasks.active(), {
              staleTimeMs: 15_000,
              tags: ['tasks', 'home'],
              force,
            })
          : paperless.tasks.active(),
      ]);
      const events =
        calendar.status === 'fulfilled' && Array.isArray(calendar.value?.events)
          ? [...calendar.value.events].sort((a, b) => a.start.localeCompare(b.start))
          : null;
      const next: HomeData = {
        statistics: statistics.status === 'fulfilled' ? statistics.value : null,
        recent: recent.status === 'fulfilled' ? (recent.value.results ?? []) : [],
        inbox: inbox.status === 'fulfilled' ? (inbox.value.results ?? []) : [],
        events,
        activeTasks: tasks.status === 'fulfilled' ? tasks.value.count : null,
      };
      if (scope && (statistics.status === 'fulfilled' || recent.status === 'fulfilled')) {
        appResponseCache.set(scope, HOME_CACHE_KEY, next, {
          staleTimeMs: HOME_STALE_MS,
          tags: ['home', 'documents', 'studium', 'tasks', 'statistics'],
          persist: true,
        });
      }
      return next;
    },
    [paperless, studium, scope],
  );

  useEffect(() => {
    let alive = true;
    load(false)
      .then((next) => {
        if (!alive) return;
        setData(next);
        setLoaded(true);
        if (scope) {
          prefetchThumbnails(api, scope, [...next.inbox, ...next.recent], RECENT_COUNT + INBOX_COUNT);
        }
      })
      .catch(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [load, documentsRevision, studiumRevision, tasksRevision, api, scope]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      refreshStudiumProblems();
      const [next] = await Promise.all([load(true), refreshVersionInbox(), taxonomy.refresh('saved_views')]);
      setData(next);
      if (scope) {
        prefetchThumbnails(api, scope, [...next.inbox, ...next.recent], RECENT_COUNT + INBOX_COUNT);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const recentIds = useMemo(() => data.recent.map((doc) => doc.id), [data.recent]);
  const badges = useStudiumBadges(recentIds);

  const favorites = useMemo(() => {
    const byId = new Map(taxonomy.saved_views.map((view) => [view.id, view]));
    return orderedSavedViewIds(uiSettings?.settings, taxonomy.saved_views.map((view) => view.id))
      .map((id) => byId.get(id))
      .filter((view): view is NonNullable<typeof view> => Boolean(view));
  }, [taxonomy.saved_views, uiSettings]);

  const inboxCount = data.statistics?.documents_inbox ?? 0;
  const activeTasks = (data.activeTasks ?? 0) + runningJobs;
  const kpiColumns = width >= 700 ? 4 : 2;
  const kpiWidth = Math.floor((Math.min(width, 760 + gutter * 2) - gutter * 2 - space.sm * (kpiColumns - 1)) / kpiColumns);
  const columns = gridColumns(Math.min(width, 760 + gutter * 2));
  const cardWidth = Math.floor((Math.min(width, 760 + gutter * 2) - gutter * 2 - space.md * (columns - 1)) / columns);

  // short labels: the compact tiles leave ~70 pt for text on a 320 pt phone; the full name is read by VoiceOver
  const kpis: { key: string; label: string; a11y: string; value: string; icon: string; tint: ColorTokenKey; onPress?: () => void }[] = [
    {
      key: 'total',
      label: 'Dokumente',
      a11y: 'Dokumente gesamt',
      value: data.statistics ? formatNumber(data.statistics.documents_total ?? 0) : '–',
      icon: 'documents',
      tint: 'accent',
      onPress: () => router.push('/(tabs)/dokumente'),
    },
    {
      key: 'inbox',
      label: 'Posteingang',
      a11y: 'Posteingang',
      value: data.statistics ? formatNumber(inboxCount) : '–',
      icon: 'inbox',
      tint: inboxCount > 0 ? 'warn' : 'success',
      onPress: () => router.push({ pathname: '/(tabs)/dokumente', params: { inbox: '1' } }),
    },
    {
      key: 'studium',
      label: 'Probleme',
      a11y: 'Studium-Probleme',
      value: formatNumber(studiumProblemCount),
      icon: 'problems',
      tint: studiumProblemCount > 0 ? 'danger' : 'success',
      onPress: () => router.push({ pathname: '/(tabs)/studium', params: { tab: 'probleme' } }),
    },
    {
      key: 'tasks',
      label: 'Aufgaben',
      a11y: 'Aktive Aufgaben',
      value: data.activeTasks === null && !runningJobs ? '–' : formatNumber(activeTasks),
      icon: 'tasks',
      tint: activeTasks > 0 ? 'accent' : 'textSecondary',
      onPress: () => router.push('/aufgaben'),
    },
  ];

  // settings and the version inbox are rows in "Ablage"; here the inbox button only appears while something is unread
  const trailing = (
    <>
      {versionInboxUnread ? (
        <GlassCircleButton
          icon="versionInbox"
          badge={versionInboxUnread}
          onPress={() => router.push('/version-inbox')}
          accessibilityLabel={`Neue Versionen, ${versionInboxUnread} ungelesen`}
        />
      ) : null}
      <GlassCircleButton icon="add" onPress={() => router.push('/upload')} accessibilityLabel="Dokument hochladen" />
    </>
  );

  const openDoc = useCallback(
    (doc: PaperlessDocument, list: PaperlessDocument[]) =>
      router.push({ pathname: '/dokument/[id]', params: { id: String(doc.id), docIds: list.map((d) => d.id).join(',') } }),
    [],
  );

  const openRecentDoc = useCallback((doc: PaperlessDocument) => openDoc(doc, data.recent), [openDoc, data.recent]);
  const recentRows = useMemo(() => chunkRows(data.recent, columns), [data.recent, columns]);

  const todayLabel = formatDate(toDateKey(new Date()));

  return (
    <ScreenContainer header={{ title: 'Übersicht', trailing }} refreshing={refreshing} onRefresh={() => void refresh()}>
      {/* KPI strip */}
      <View style={[styles.wrap, { gap: space.sm }]}>
        {kpis.map((kpi) => (
          <Pressable
            key={kpi.key}
            onPress={() => {
              impactLight();
              kpi.onPress?.();
            }}
            accessibilityRole="button"
            accessibilityLabel={`${kpi.a11y}: ${kpi.value}`}
            style={({ pressed }) => [{ width: kpiWidth, opacity: pressed ? 0.8 : 1 }]}
          >
            {/* compact tile: icon beside number and label (half the height of the stacked version) */}
            <GlassSurface
              radius={radius.card}
              solidFallbackColor={colors.surface}
              style={[styles.kpi, { paddingHorizontal: space.sm, paddingVertical: space.sm, gap: space.sm }]}
            >
              <View style={[styles.kpiIcon, { backgroundColor: colors.subtle }]}>
                <Icon name={kpi.icon} size={15} color={kpi.tint} weight="semibold" />
              </View>
              <View style={styles.kpiText}>
                <Text variant="title3" weight="700" tabular numberOfLines={1}>
                  {kpi.value}
                </Text>
                <Text variant="caption1" color="textSecondary" numberOfLines={1}>
                  {kpi.label}
                </Text>
              </View>
            </GlassSurface>
          </Pressable>
        ))}
      </View>

      {/* Studium heute */}
      {data.events !== null ? (
        <Section
          variant="page"
          title="Studium heute"
          actionLabel="Kalender öffnen"
          onActionPress={() => router.push({ pathname: '/(tabs)/studium', params: { tab: 'kalender' } })}
        >
          {data.events.length ? (
            <InsetList>
              {data.events.map((event, index) => {
                const icon = statusIcon(event.status);
                return (
                  <ListRow
                    key={event.id}
                    title={eventTitle(event)}
                    subtitle={[formatTimeRange(event), event.location].filter(Boolean).join(' · ')}
                    numberOfLines={1}
                    leading={<View style={[styles.stripe, { backgroundColor: seriesColor(event.series) }]} />}
                    // "Bevorstehend" on every row of today said nothing: only deviations get a badge
                    accessory={
                      QUIET_STATUSES.has(event.status) ? undefined : (
                        <StatusBadge label={STUDIUM_STATUS_LABELS[event.status]} tone={statusTone(event.status)} icon={icon} />
                      )
                    }
                    chevron
                    onPress={() => router.push({ pathname: '/studium-event/[id]', params: { id: String(event.id) } })}
                    isLast={index === data.events!.length - 1}
                  />
                );
              })}
            </InsetList>
          ) : (
            <Text variant="subheadline" color="textSecondary">
              Heute ({todayLabel}) stehen keine Termine an.
            </Text>
          )}
        </Section>
      ) : null}

      {/* Posteingang */}
      {inboxCount > 0 && data.inbox.length ? (
        <Section
          variant="page"
          title={`Posteingang · ${formatNumber(inboxCount)}`}
          actionLabel="Alle anzeigen"
          onActionPress={() => router.push({ pathname: '/(tabs)/dokumente', params: { inbox: '1' } })}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -gutter }}
            contentContainerStyle={{ paddingHorizontal: gutter, gap: space.sm, paddingVertical: space.xs }}
          >
            {data.inbox.map((doc) => (
              <Pressable
                key={doc.id}
                onPress={() => openDoc(doc, data.inbox)}
                accessibilityRole="button"
                accessibilityLabel={`${doc.title || 'Ohne Titel'}, ${formatDate(doc.created)}`}
                style={({ pressed }) => [{ width: 104, gap: space.xxs, opacity: pressed ? 0.8 : 1 }]}
              >
                <DocumentThumbnail documentId={doc.id} cacheKey={doc.modified} width={104} height={137} pageCount={doc.page_count} radius={radius.sm} />
                <Text variant="caption1" weight="600" numberOfLines={2}>
                  {doc.title || 'Ohne Titel'}
                </Text>
                <Text variant="caption2" color="textSecondary" tabular>
                  {formatDate(doc.created)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </Section>
      ) : null}

      {/* Favoriten */}
      {favorites.length ? (
        <Section variant="page" title="Favoriten">
          <InsetList>
            {favorites.map((view, index) => (
              <ListRow
                key={view.id}
                title={view.name}
                icon={savedViewIconName(view.icon)}
                chevron
                onPress={() => router.push({ pathname: '/(tabs)/dokumente', params: { savedViewId: String(view.id) } })}
                isLast={index === favorites.length - 1}
              />
            ))}
          </InsetList>
        </Section>
      ) : null}

      {/* Kürzlich hinzugefügt */}
      <Section
        variant="page"
        title="Kürzlich hinzugefügt"
        actionLabel="Alle"
        onActionPress={() => router.push('/(tabs)/dokumente')}
      >
        {data.recent.length ? (
          <View style={{ gap: space.lg }}>
            {recentRows.map((row) => (
              <View key={row[0].id} style={[styles.row, { gap: space.md }]}>
                {row.map((doc) => (
                  <DocumentCard
                    key={doc.id}
                    doc={doc}
                    width={cardWidth}
                    badge={badges.get(doc.id)}
                    unread={(doc.versions?.length ?? 0) > 1 && isDocumentUnread(doc)}
                    onPress={openRecentDoc}
                  />
                ))}
              </View>
            ))}
          </View>
        ) : (
          <EmptyState
            loading={!loaded}
            icon="documents"
            title={loaded ? 'Noch keine Dokumente' : 'Wird geladen …'}
            actionLabel={loaded ? 'Dokument hochladen' : undefined}
            onAction={() => router.push('/upload')}
          />
        )}
      </Section>
    </ScreenContainer>
  );
}

/** Statuses that need no badge in "Studium heute" (the normal case of a day's events). */
const QUIET_STATUSES: ReadonlySet<StudiumEventStatus> = new Set<StudiumEventStatus>(['upcoming', 'neutral']);

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  kpi: { flexDirection: 'row', alignItems: 'center', minHeight: 60 },
  kpiText: { flex: 1, minWidth: 0 },
  kpiIcon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  stripe: { width: 4, alignSelf: 'stretch', borderRadius: 2, minHeight: 32 },
});
