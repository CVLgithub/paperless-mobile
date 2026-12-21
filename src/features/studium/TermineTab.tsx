import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { describeApiError } from '../../api/client';
import { Button, Icon, SegmentedControl, StatusBadge, Text, useToast } from '../../components';
import { selection } from '../../lib/haptics';
import {
  QUICK_FILTERS,
  STATUS_OPTIONS,
  activeQuickFilter,
  defaultPeriod,
  filtersToParams,
  type AttendanceFilter,
  type StudiumEventFilterState,
} from '../../studium/eventsFilters';
import {
  STUDIUM_ATTENDANCE_LABELS,
  STUDIUM_STATUS_LABELS,
  type StudiumAttendance,
  type StudiumEvent,
  type StudiumEventPatch,
} from '../../studium/types';
import { eventTitle, moduleColor, seriesColor, seriesShort, summarizeSeries } from '../../studium/utils';
import { useAppActions, useRevision } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { EventRow } from './EventRow';
import { ATTENDANCE_OPTIONS, applyEventFilters, attendanceAutoLabel, periodLabel, sortEvents } from './logic';
import { SeriesSummaryCards } from './SeriesSummaryCards';
import { Card, ColorDot, DateField, FieldLabel, InlineState, OptionSheet, PageModal, Row, TogglePill, type PickerOption } from './ui';
import { useAsyncData } from './useAsyncData';

const PAGE = 60;

/** Default filters; a series from a link opens with the whole period. */
export function initialEventFilters(seriesId: number | null): StudiumEventFilterState {
  const period = defaultPeriod();
  return {
    correspondent: null,
    series: seriesId,
    statuses: new Set(),
    attendance: '',
    from: seriesId ? '' : period.from,
    to: seriesId ? '' : period.to,
    onlyPast: false,
    showUnmapped: false,
    sort: 'desc',
  };
}

type Picker = 'module' | 'series' | null;

/** "Termine": all events with status, attendance and documents, plus the per-series tiles. */
export function TermineTab({ initialSeriesId }: { initialSeriesId: number | null }) {
  const api = useApi();
  const toast = useToast();
  const { invalidate } = useAppActions();
  const revision = useRevision('studium');
  const { colors, space, radius, isDark } = useTheme();
  const [filters, setFilters] = useState<StudiumEventFilterState>(() => initialEventFilters(initialSeriesId));
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [picker, setPicker] = useState<Picker>(null);
  const [attendanceFor, setAttendanceFor] = useState<StudiumEvent | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const update = (patch: Partial<StudiumEventFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setLimit(PAGE);
  };

  // series for the pickers (cached & deduplicated across Studium screens)
  const loadSeries = useCallback(() => {
    void revision;
    return api.studium.series.list();
  }, [api, revision]);
  const seriesCache = useMemo(
    () => ({ cacheKey: 'studium:series', staleTimeMs: 5 * 60_000, tags: ['studium'] as const, persist: true }),
    [],
  );
  const seriesData = useAsyncData(loadSeries, 'Die Veranstaltungen konnten nicht geladen werden.', seriesCache);
  const allSeries = useMemo(() => seriesData.data ?? [], [seriesData.data]);

  // server side part of the filters
  const { from, to, correspondent, series } = filters;
  const loadEvents = useCallback(() => {
    void revision;
    return api.studium.events({
      start: from || undefined,
      // `end` is inclusive: sent unchanged
      end: to || undefined,
      correspondent: correspondent ?? undefined,
      series: series ?? undefined,
    });
  }, [api, from, to, correspondent, series, revision]);
  const eventsCache = useMemo(
    () => ({
      cacheKey: `studium:events:${from}|${to}|${correspondent ?? ''}|${series ?? ''}`,
      staleTimeMs: 60_000,
      tags: ['studium'] as const,
    }),
    [from, to, correspondent, series],
  );
  const { data, error, loading, reload, mutate } = useAsyncData(loadEvents, 'Die Termine konnten nicht geladen werden.', eventsCache);
  const events = useMemo(() => data ?? [], [data]);

  const modules = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of allSeries) map.set(s.correspondent, s.correspondent_name ?? `#${s.correspondent}`);
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }, [allSeries]);
  const seriesOptions = useMemo(
    () => allSeries.filter((s) => correspondent === null || s.correspondent === correspondent),
    [allSeries, correspondent],
  );

  const visible = useMemo(
    () =>
      sortEvents(
        applyEventFilters(events, {
          statuses: filters.statuses,
          attendance: filters.attendance,
          onlyPast: filters.onlyPast,
          showUnmapped: filters.showUnmapped,
        }),
        filters.sort,
      ),
    [events, filters.statuses, filters.attendance, filters.onlyPast, filters.showUnmapped, filters.sort],
  );
  const summaries = useMemo(() => summarizeSeries(events), [events]);
  const totalGaps = useMemo(() => summaries.reduce((sum, s) => sum + s.gaps, 0), [summaries]);
  const quick = activeQuickFilter(filters.statuses, filters.attendance, filters.onlyPast);
  const period = defaultPeriod();
  const moreCount = [
    quick === null && filters.statuses.size > 0,
    quick === null && !!filters.attendance,
    filters.from !== period.from || filters.to !== period.to,
    filters.onlyPast,
    filters.showUnmapped,
  ].filter(Boolean).length;
  const isFiltered = Object.keys(filtersToParams(filters)).length > 0;
  const listOnly = !!filters.statuses.size || !!filters.attendance || filters.onlyPast;

  const patchEvent = useCallback(
    async (event: StudiumEvent, change: StudiumEventPatch) => {
      setBusyId(event.id);
      try {
        const updated = await api.studium.patchEvent(event.id, change);
        mutate((list) => list?.map((e) => (e.id === updated.id ? updated : e)));
        invalidate('studium');
      } catch (err) {
        toast.showToast(describeApiError(err, 'Der Termin konnte nicht gespeichert werden.'), { tone: 'error' });
      } finally {
        setBusyId(null);
      }
    },
    [api, mutate, invalidate, toast],
  );

  const onSetDone = useCallback(
    (event: StudiumEvent, done: boolean) => {
      void patchEvent(event, { done });
    },
    [patchEvent],
  );
  const onPickAttendance = useCallback((event: StudiumEvent) => {
    setAttendanceFor(event);
  }, []);

  const selectedModule = modules.find((m) => m.id === correspondent);
  const selectedSeries = allSeries.find((s) => s.id === series);

  const moduleOptions = useMemo<PickerOption<number>[]>(
    () => [
      { value: 0, label: 'Alle Module' },
      ...modules.map((m) => ({ value: m.id, label: m.name, dotColor: moduleColor(m.id) })),
    ],
    [modules],
  );
  const seriesPickerOptions = useMemo<PickerOption<number>[]>(
    () => [
      { value: 0, label: 'Alle Veranstaltungen' },
      ...seriesOptions.map((s) => ({
        value: s.id,
        label: `${seriesShort(s)} – ${s.name}`,
        section: s.correspondent_name ?? '',
        dotColor: seriesColor({ color: s.color, correspondent: s.correspondent }),
      })),
    ],
    [seriesOptions],
  );
  const attendancePickerOptions: PickerOption<string>[] = attendanceFor
    ? [
        { value: '', label: attendanceAutoLabel(attendanceFor), subtitle: 'nicht von Hand gesetzt' },
        ...ATTENDANCE_OPTIONS.map((a) => ({ value: a, label: STUDIUM_ATTENDANCE_LABELS[a] })),
      ]
    : [];

  return (
    <View style={{ gap: space.md }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, { gap: space.xs }]}>
        <FilterSelectPill
          label={selectedModule?.name ?? 'Modul'}
          selected={selectedModule !== undefined}
          dotColor={selectedModule ? moduleColor(selectedModule.id) : undefined}
          accessibilityLabel={`Modul: ${selectedModule?.name ?? 'Alle'}`}
          onPress={() => setPicker('module')}
        />
        <FilterSelectPill
          label={selectedSeries ? seriesShort(selectedSeries) : 'Veranstaltung'}
          selected={selectedSeries !== undefined}
          dotColor={selectedSeries ? seriesColor({ color: selectedSeries.color, correspondent: selectedSeries.correspondent }) : undefined}
          accessibilityLabel={`Veranstaltung: ${selectedSeries ? `${seriesShort(selectedSeries)} – ${selectedSeries.name}` : 'Alle'}`}
          onPress={() => setPicker('series')}
        />
        <View style={[styles.pillDivider, { backgroundColor: colors.separator }]} />
        {QUICK_FILTERS.map((filter) => (
          <TogglePill
            key={filter.id}
            label={filter.label}
            selected={quick === filter.id}
            onPress={() => update({ statuses: new Set(filter.statuses), attendance: filter.attendance, onlyPast: false })}
          />
        ))}
        <TogglePill
          label={moreCount ? `Filter (${moreCount})` : 'Weitere Filter'}
          selected={moreCount > 0}
          onPress={() => setMoreOpen(true)}
        />
        {isFiltered ? <TogglePill label="Zurücksetzen" selected={false} onPress={() => update(initialEventFilters(null))} /> : null}
      </ScrollView>

      {summaries.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <Pressable
            onPress={() => {
              selection();
              setSummaryOpen((open) => !open);
            }}
            accessibilityRole="button"
            accessibilityState={{ expanded: summaryOpen }}
            accessibilityLabel={`Übersicht nach Veranstaltung, ${summaries.length} ${summaries.length === 1 ? 'Veranstaltung' : 'Veranstaltungen'}${totalGaps > 0 ? `, ${totalGaps === 1 ? '1 Lücke' : `${totalGaps} Lücken`}` : ''}`}
            style={({ pressed }) => [
              styles.row,
              {
                minHeight: 48,
                paddingHorizontal: space.md,
                paddingVertical: space.xs + 2,
                gap: space.xs,
                borderRadius: radius.card,
                borderCurve: 'continuous',
                backgroundColor: pressed ? colors.surfaceHover : colors.surface,
                borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <View style={[styles.flex, { gap: 1 }]}>
              <Text variant="subheadline" weight="600" numberOfLines={1}>
                Übersicht nach Veranstaltung
              </Text>
              <Text variant="caption1" color="textSecondary" numberOfLines={1}>
                {`${summaries.length} ${summaries.length === 1 ? 'Veranstaltung' : 'Veranstaltungen'} · ${periodLabel(filters.from, filters.to)}`}
              </Text>
            </View>
            {!summaryOpen && totalGaps > 0 ? (
              <StatusBadge label={totalGaps === 1 ? '1 Lücke' : `${totalGaps} Lücken`} tone="warn" />
            ) : null}
            <Icon name={summaryOpen ? 'chevronDown' : 'chevronRight'} size={13} color="textTertiary" weight="semibold" />
          </Pressable>
          {summaryOpen ? (
            <View style={{ gap: space.xs }}>
              {listOnly ? (
                <Text variant="footnote" color="textTertiary" style={{ paddingHorizontal: space.xxs }}>
                  Status, Anwesenheit und „nur vergangene“ filtern nur die Liste.
                </Text>
              ) : null}
              <SeriesSummaryCards
                summaries={summaries}
                selectedSeries={series}
                onSelectSeries={(id) => update({ series: series === id ? null : id })}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={{ gap: space.xs }}>
        <View style={[styles.row, { gap: space.xs }]}>
          <Text variant="headline" style={styles.flex}>
            {data ? `${visible.length} ${visible.length === 1 ? 'Termin' : 'Termine'}` : 'Termine'}
          </Text>
          {loading && data ? <ActivityIndicator size="small" color={colors.textSecondary} /> : null}
          <Button
            label={filters.sort === 'desc' ? 'Neueste zuerst' : 'Älteste zuerst'}
            icon="sort"
            variant="plain"
            size="small"
            onPress={() => update({ sort: filters.sort === 'desc' ? 'asc' : 'desc' })}
          />
        </View>
        {!data || error ? (
          <InlineState loading={loading} error={error} message="Lade Termine …" onRetry={reload} />
        ) : visible.length === 0 ? (
          <InlineState message="Keine Termine für diese Filter." icon="calendar" />
        ) : (
          <View
            style={{
              borderRadius: radius.card,
              borderCurve: 'continuous',
              overflow: 'hidden',
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.borderSubtle,
            }}
          >
            {visible.slice(0, limit).map((event, index) => (
              <View key={event.id} style={index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator } : null}>
                <EventRow
                  event={event}
                  busy={busyId === event.id}
                  onSetDone={onSetDone}
                  onPickAttendance={onPickAttendance}
                />
              </View>
            ))}
          </View>
        )}
        {visible.length > limit ? (
          <Button label={`Weitere ${Math.min(PAGE, visible.length - limit)} anzeigen`} variant="secondary" onPress={() => setLimit((l) => l + PAGE)} />
        ) : null}
      </View>

      <OptionSheet
        visible={picker === 'module'}
        title="Modul"
        options={moduleOptions}
        selected={correspondent ?? 0}
        onSelect={(value) => {
          const id = value || null;
          // the chosen series may belong to another module
          const keepSeries = series !== null && allSeries.some((s) => s.id === series && (id === null || s.correspondent === id));
          update({ correspondent: id, series: keepSeries ? series : null });
        }}
        onClose={() => setPicker(null)}
      />
      <OptionSheet
        visible={picker === 'series'}
        title="Veranstaltung"
        options={seriesPickerOptions}
        selected={series ?? 0}
        onSelect={(value) => update({ series: value || null })}
        onClose={() => setPicker(null)}
      />
      <OptionSheet
        visible={attendanceFor !== null}
        title={attendanceFor ? `Anwesenheit · ${eventTitle(attendanceFor)}` : 'Anwesenheit'}
        options={attendancePickerOptions}
        selected={attendanceFor?.attendance ?? ''}
        onSelect={(value) => {
          if (attendanceFor) void patchEvent(attendanceFor, { attendance: (value || null) as StudiumAttendance | null });
        }}
        onClose={() => setAttendanceFor(null)}
      />
      <MoreFiltersSheet
        visible={moreOpen}
        filters={filters}
        onChange={update}
        onReset={() => update(initialEventFilters(null))}
        onClose={() => setMoreOpen(false)}
      />
    </View>
  );
}

const ATTENDANCE_FILTERS: { value: AttendanceFilter; label: string }[] = [
  { value: '', label: 'Alle' },
  { value: 'open', label: 'Offen' },
  ...ATTENDANCE_OPTIONS.map((a) => ({ value: a as AttendanceFilter, label: STUDIUM_ATTENDANCE_LABELS[a] })),
];

const SORT_OPTIONS = [
  { value: 'desc' as const, label: 'Neueste zuerst' },
  { value: 'asc' as const, label: 'Älteste zuerst' },
];

function MoreFiltersSheet({
  visible,
  filters,
  onChange,
  onReset,
  onClose,
}: {
  visible: boolean;
  filters: StudiumEventFilterState;
  onChange: (patch: Partial<StudiumEventFilterState>) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const { colors, space } = useTheme();
  return (
    <PageModal
      visible={visible}
      title="Weitere Filter"
      onClose={onClose}
      closeLabel="Fertig"
      footer={
        <View style={[styles.row, { gap: space.xs }]}>
          <Button label="Zurücksetzen" variant="secondary" onPress={onReset} style={styles.flex} />
          <Button label="Fertig" onPress={onClose} style={styles.flex} />
        </View>
      }
    >
      <View style={{ gap: space.xs }}>
        <FieldLabel>Status (mehrere möglich)</FieldLabel>
        <Row>
          {STATUS_OPTIONS.map((status) => (
            <TogglePill
              key={status}
              label={STUDIUM_STATUS_LABELS[status]}
              selected={filters.statuses.has(status)}
              onPress={() => {
                const next = new Set(filters.statuses);
                if (!next.delete(status)) next.add(status);
                onChange({ statuses: next });
              }}
            />
          ))}
        </Row>
      </View>
      <View style={{ gap: space.xs }}>
        <FieldLabel>Anwesenheit</FieldLabel>
        <Row>
          {ATTENDANCE_FILTERS.map((option) => (
            <TogglePill
              key={option.value || 'all'}
              label={option.label}
              selected={filters.attendance === option.value}
              onPress={() => onChange({ attendance: option.value })}
            />
          ))}
        </Row>
      </View>
      <View style={[styles.row, { gap: space.sm }]}>
        <DateField label="Von" value={filters.from} onChange={(from) => onChange({ from })} style={styles.flex} />
        <DateField label="Bis" value={filters.to} onChange={(to) => onChange({ to })} style={styles.flex} />
      </View>
      <Text variant="footnote" color="textTertiary">
        Leer lassen für einen offenen Zeitraum.
      </Text>
      <Card style={{ gap: space.md }}>
        <View style={[styles.row, { gap: space.sm }]}>
          <Text variant="body" style={styles.flex}>
            nur vergangene
          </Text>
          <Switch
            value={filters.onlyPast}
            onValueChange={(onlyPast) => onChange({ onlyPast })}
            trackColor={{ true: colors.accent, false: colors.subtle }}
            accessibilityLabel="Nur vergangene"
          />
        </View>
        <View style={[styles.row, { gap: space.sm }]}>
          <View style={styles.flex}>
            <Text variant="body">auch einmalige Termine</Text>
            <Text variant="footnote" color="textSecondary">
              Einträge ohne Veranstaltung, z. B. Klausuren oder Lerntermine (ohne Nummer, nie eine Lücke)
            </Text>
          </View>
          <Switch
            value={filters.showUnmapped}
            onValueChange={(showUnmapped) => onChange({ showUnmapped })}
            trackColor={{ true: colors.accent, false: colors.subtle }}
            accessibilityLabel="Auch einmalige Termine (ohne Veranstaltung)"
          />
        </View>
      </Card>
      <View style={{ gap: space.xs }}>
        <FieldLabel>Sortierung</FieldLabel>
        <SegmentedControl options={SORT_OPTIONS} value={filters.sort} onChange={(sort) => onChange({ sort })} />
      </View>
    </PageModal>
  );
}

function FilterSelectPill({
  label,
  selected,
  dotColor,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  selected: boolean;
  dotColor?: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const { colors, radius, space } = useTheme();
  return (
    <Pressable
      onPress={() => {
        selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      style={({ pressed }) => [
        styles.row,
        styles.selectPill,
        {
          minHeight: 32,
          paddingHorizontal: space.sm,
          gap: space.xxs + 2,
          borderRadius: radius.pill,
          backgroundColor: selected ? colors.accentSoft : colors.pill,
          borderWidth: 1,
          borderColor: selected ? colors.accentRing : colors.transparent,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      {dotColor ? <ColorDot color={dotColor} size={8} /> : null}
      <Text variant="footnote" weight="600" color={selected ? 'accent' : 'text'} numberOfLines={1} style={styles.selectPillText}>
        {label}
      </Text>
      <Icon name="chevronDown" size={10} color={selected ? 'accent' : 'textTertiary'} weight="semibold" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  pillDivider: { width: StyleSheet.hairlineWidth, height: 18 },
  selectPill: { maxWidth: 180 },
  selectPillText: { flexShrink: 1 },
});
