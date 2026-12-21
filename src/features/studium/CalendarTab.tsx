import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Directions, GestureDetector, useFlingGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { GlassCircleButton, GlassGroup, GlassPill, Icon, SegmentedControl, StatusBadge, Text } from '../../components';
import { appResponseCache } from '../../lib/responseCache';
import {
  calendarHeading,
  groupDocumentsByDay,
  groupEventsByDay,
  MONTH_NAMES,
  parseDateKey,
  shiftDate,
  toDateKey,
  visibleRange,
  type StudiumCalendarView,
} from '../../studium/utils';
import type { StudiumEvent, StudiumUnassignedDocument } from '../../studium/types';
import { useRevision } from '../../state/AppStateContext';
import { useApi, useSessionScope } from '../../state/AuthContext';
import { useTheme, type ColorTokenKey } from '../../theme';
import { buildMonthWeeks, buildWeekCells, buildWeekColumns, isCompactCalendar, stepAnchor, stepDay } from './calendarModel';
import { DayAgenda } from './DayAgenda';
import { CompactMonth, WeekStrip } from './DayPicker';
import { MonthGrid } from './MonthGrid';
import { Card, CardModal, InlineState } from './ui';
import { useAsyncData } from './useAsyncData';
import { WeekGrid } from './WeekGrid';

function todayKey(): string {
  return toDateKey(new Date());
}

/** Local date of a day key (keys are produced here, the fallback is only a guard). */
function dateOf(key: string): Date {
  return parseDateKey(key) ?? new Date();
}

const VIEW_OPTIONS = [
  { value: 'week' as const, label: 'Woche' },
  { value: 'month' as const, label: 'Monat' },
];

/** Horizontal swipe (left = forward) without blocking taps and vertical scrolling. */
function useSwipe(onStep: (direction: -1 | 1) => void) {
  const left = useFlingGesture({
    direction: Directions.LEFT,
    runOnJS: true,
    disableReanimated: true,
    cancelsTouchesInView: false,
    onActivate: () => onStep(1),
  });
  const right = useFlingGesture({
    direction: Directions.RIGHT,
    runOnJS: true,
    disableReanimated: true,
    cancelsTouchesInView: false,
    onActivate: () => onStep(-1),
  });
  return useSimultaneousGestures(left, right);
}

/**
 * "Kalender": week (default) or month view of the events and the documents
 * without an event. Wide screens (iPad, landscape) show the time grid and the
 * month grid; on a phone in portrait the 7 columns would be ~45 pt narrow, so
 * there a week strip or a small month picks a day and the day's events are
 * listed at full width below it. `anchorKey` is that selected day.
 */
export function CalendarTab() {
  const api = useApi();
  const scope = useSessionScope();
  const revision = useRevision('studium');
  const { colors, space } = useTheme();
  const [view, setView] = useState<StudiumCalendarView>('week');
  const [anchorKey, setAnchorKey] = useState(todayKey);
  const [outerWidth, setOuterWidth] = useState(0);
  const [width, setWidth] = useState(0);
  const [legendOpen, setLegendOpen] = useState(false);
  const compact = outerWidth > 0 && isCompactCalendar(outerWidth);

  const anchor = dateOf(anchorKey);
  const range = visibleRange(view, anchor);
  const startKey = toDateKey(range.start);
  const endKey = toDateKey(range.end);

  const today = todayKey();
  const heading = calendarHeading(view, anchor, dateOf(today));
  // phone: the month of the selected day (the strip shows the dates, the long "Nov. / Dez." title would not fit)
  const title = compact ? `${MONTH_NAMES[anchor.getMonth()]} ${anchor.getFullYear()}` : heading.main;

  const rangeKey = `${startKey}|${endKey}`;
  const load = useCallback(async () => {
    void revision;
    const response = await api.studium.calendar(startKey, endKey);
    return { rangeKey: `${startKey}|${endKey}`, ...response };
  }, [api, startKey, endKey, revision]);
  const cacheOptions = useMemo(
    () => ({
      cacheKey: `studium:calendar:${rangeKey}`,
      staleTimeMs: 60_000,
      tags: ['studium'] as const,
      persist: heading.isCurrent,
    }),
    [rangeKey, heading.isCurrent],
  );
  const { data, error, loading, reload } = useAsyncData(load, 'Der Kalender konnte nicht geladen werden.', cacheOptions);
  // reloads of the same range keep the grid; another range never shows old events
  const shown = data?.rangeKey === rangeKey ? data : undefined;

  // Prefetch next & previous week/month in the background so swipe navigation is instant
  useEffect(() => {
    if (!shown || !scope) return;
    let alive = true;
    const timer = setTimeout(() => {
      if (!alive) return;
      const baseAnchor = dateOf(anchorKey);
      for (const direction of [1, -1] as const) {
        const nextAnchor = shiftDate(view, baseAnchor, direction);
        const nextRange = visibleRange(view, nextAnchor);
        const nextStart = toDateKey(nextRange.start);
        const nextEnd = toDateKey(nextRange.end);
        const nextKey = `${nextStart}|${nextEnd}`;
        void appResponseCache
          .fetch(
            scope,
            `studium:calendar:${nextKey}`,
            async () => ({ rangeKey: nextKey, ...(await api.studium.calendar(nextStart, nextEnd)) }),
            { staleTimeMs: 60_000, tags: ['studium'] },
          )
          .catch(() => {});
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [shown, scope, view, anchorKey, api, revision]);

  const columns = useMemo(
    () => (view === 'week' && !compact ? buildWeekColumns(dateOf(anchorKey), shown, today) : []),
    [view, compact, anchorKey, shown, today],
  );
  const weekCells = useMemo(
    () => (view === 'week' && compact ? buildWeekCells(dateOf(anchorKey), shown, today) : []),
    [view, compact, anchorKey, shown, today],
  );
  const weeks = useMemo(() => (view === 'month' ? buildMonthWeeks(dateOf(anchorKey), shown, today) : []), [view, anchorKey, shown, today]);
  // the selected day of the phone layout
  const byDay = useMemo(
    () =>
      compact
        ? { events: groupEventsByDay(shown?.events ?? []), documents: groupDocumentsByDay(shown?.unassigned_documents ?? []) }
        : null,
    [compact, shown],
  );

  const step = useCallback(
    (direction: -1 | 1) => setAnchorKey((prev) => toDateKey(stepAnchor(view, dateOf(prev), direction, dateOf(todayKey())))),
    [view],
  );
  const stepSelectedDay = useCallback((direction: -1 | 1) => setAnchorKey((prev) => toDateKey(stepDay(dateOf(prev), direction))), []);
  const goToday = useCallback(() => setAnchorKey(todayKey()), []);
  const selectDay = useCallback((date: Date) => setAnchorKey(toDateKey(date)), []);
  const openDay = useCallback((date: Date) => {
    setView('week');
    setAnchorKey(toDateKey(date));
  }, []);

  const periodSwipe = useSwipe(step);
  const daySwipe = useSwipe(stepSelectedDay);

  let body: React.ReactNode = null;
  if (width > 0) {
    if (compact) {
      body =
        view === 'week' ? (
          <WeekStrip days={weekCells} width={width} selectedKey={anchorKey} onSelect={selectDay} />
        ) : (
          <CompactMonth weeks={weeks} width={width} selectedKey={anchorKey} onSelect={selectDay} />
        );
    } else {
      body = view === 'week' ? <WeekGrid columns={columns} width={width} /> : <MonthGrid weeks={weeks} width={width} onOpenDay={openDay} />;
    }
  }

  return (
    <View style={{ gap: space.sm }} onLayout={(e) => setOuterWidth(Math.floor(e.nativeEvent.layout.width))}>
      <View style={[styles.row, { gap: space.sm }]}>
        <SegmentedControl options={VIEW_OPTIONS} value={view} onChange={setView} style={styles.flex} />
        <GlassCircleButton icon="info" size={36} onPress={() => setLegendOpen(true)} accessibilityLabel="Legende" />
      </View>

      <View style={[styles.row, { gap: space.sm }]}>
        <View style={[styles.flex, { gap: 2 }]}>
          <Text variant="title3" numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
          <View style={[styles.row, styles.wrap, { gap: space.xs }]}>
            {heading.week ? (
              <Text variant="footnote" color="textSecondary" weight="600" tabular>
                {heading.week}
              </Text>
            ) : null}
            {heading.days && !compact ? (
              <Text variant="footnote" color="textSecondary" tabular>
                {heading.days}
              </Text>
            ) : null}
            <StatusBadge label={heading.relative} tone={heading.isCurrent ? 'accent' : 'neutral'} />
            {/* always mounted (hidden when idle): appearing it could wrap the row and push the grid down */}
            <ActivityIndicator size="small" color={colors.textSecondary} animating={loading} hidesWhenStopped />
          </View>
        </View>
        <GlassGroup spacing={space.xs}>
          <GlassCircleButton icon="chevronLeft" size={36} onPress={() => step(-1)} accessibilityLabel="Zurück" />
          <GlassPill label="Heute" onPress={goToday} disabled={compact ? anchorKey === today : heading.isCurrent} />
          <GlassCircleButton icon="chevronRight" size={36} onPress={() => step(1)} accessibilityLabel="Weiter" />
        </GlassGroup>
      </View>

      {error ? <InlineState error={error} onRetry={reload} /> : null}

      {outerWidth > 0 ? (
        <GestureDetector gesture={periodSwipe}>
          <View>
            <Card style={{ paddingHorizontal: space.xxs, paddingVertical: space.xs }}>
              <View onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}>
                {body}
              </View>
            </Card>
          </View>
        </GestureDetector>
      ) : null}

      {compact ? (
        <GestureDetector gesture={daySwipe}>
          <View>
            <DayAgenda
              date={anchor}
              isToday={anchorKey === today}
              events={byDay?.events.get(anchorKey) ?? NO_EVENTS}
              documents={byDay?.documents.get(anchorKey) ?? NO_DOCUMENTS}
              ready={shown !== undefined}
            />
          </View>
        </GestureDetector>
      ) : null}
      <Text variant="caption1" color="textTertiary" align="center">
        {compact ? `Seitlich wischen: oben ${view === 'week' ? 'Woche' : 'Monat'}, unten Tag wechseln` : 'Zum Blättern seitlich wischen'}
      </Text>

      <CalendarLegend visible={legendOpen} onClose={() => setLegendOpen(false)} />
    </View>
  );
}

const NO_EVENTS: StudiumEvent[] = [];
const NO_DOCUMENTS: StudiumUnassignedDocument[] = [];

const LEGEND: { icon: string; color: ColorTokenKey; text: string; faded?: boolean }[] = [
  { icon: 'documented', color: 'success', text: 'Mitschrift vorhanden' },
  { icon: 'gap', color: 'warn', text: 'vorbei, Mitschrift fehlt (Lücke)' },
  { icon: 'cancelled', color: 'textSecondary', text: 'ausgefallen (durchgestrichen)' },
  { icon: 'oneOff', color: 'textSecondary', text: 'einmalig, ohne Nummer (gestrichelt)' },
  { icon: 'pending', color: 'accent', text: 'nachgetragen, Nummer offen' },
  { icon: 'present', color: 'accent', text: 'anwesend, von Hand gesetzt' },
  { icon: 'present', color: 'textSecondary', text: 'anwesend, automatisch (blass)', faded: true },
  { icon: 'absent', color: 'accent', text: 'abwesend' },
  { icon: 'documents', color: 'textSecondary', text: 'Dokumente ohne Termin (rot: Problem)' },
];

function CalendarLegend({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { space } = useTheme();
  return (
    <CardModal visible={visible} title="Legende" onClose={onClose} actions={[{ label: 'Schließen', onPress: onClose, variant: 'primary' }]}>
      {LEGEND.map((entry) => (
        <View key={entry.text} style={[styles.row, { gap: space.sm }]}>
          <View style={[styles.legendIcon, { opacity: entry.faded ? 0.45 : 1 }]}>
            <Icon name={entry.icon} size={16} color={entry.color} weight="semibold" />
          </View>
          <Text variant="subheadline" style={styles.flex}>
            {entry.text}
          </Text>
        </View>
      ))}
      <Text variant="footnote" color="textSecondary">
        Gedämpfte Termine sind erledigt oder brauchen kein Dokument. Farbe = Veranstaltung bzw. Modul.
      </Text>
    </CardModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  legendIcon: { width: 22, alignItems: 'center' },
});
