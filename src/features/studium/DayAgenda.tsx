import React, { Fragment, memo, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Icon, StatusBadge, Text } from '../../components';
import {
  STUDIUM_ATTENDANCE_LABELS,
  STUDIUM_PROBLEM_TEXTS,
  type StudiumEvent,
  type StudiumUnassignedDocument,
} from '../../studium/types';
import { attendanceIcon, eventTitle, formatTime, pad2 } from '../../studium/utils';
import { useTheme } from '../../theme';
import { agendaNow, dayTitle, eventAccessibilityLabel, relativeDayLabel, splitDayEvents } from './calendarModel';
import { useTileColors } from './EventTileParts';
import { openDocument, openEvent } from './navigation';
import { Card, StatusChip } from './ui';

/** Width of the time column (fits "ganztägig" and "10:45"). */
const TIME_COLUMN = 56;

/** Current time, refreshed every minute (moves the "now" line). */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * The selected day below the phone week strip / month: its events at full
 * width (time, title, room, status, attendance, documents), a "now" line on
 * today and the documents of that day that have no event.
 */
export const DayAgenda = memo(function DayAgenda({
  date,
  isToday,
  events,
  documents,
  ready,
}: {
  date: Date;
  isToday: boolean;
  events: StudiumEvent[];
  documents: StudiumUnassignedDocument[];
  /** data of the visible range is there (otherwise a spinner, never "Keine Termine") */
  ready: boolean;
}) {
  const { colors, space } = useTheme();
  const now = useNow();
  const agenda = useMemo(() => splitDayEvents(events.filter((e) => !e.duplicate)), [events]);
  const { nowIndex, running } = isToday ? agendaNow(agenda.timed, now) : { nowIndex: null, running: [] as number[] };
  const relative = relativeDayLabel(date, now);
  const docIds = documents.map((d) => d.id);
  const empty = agenda.allDay.length === 0 && agenda.timed.length === 0;
  const nowLine = <NowLine now={now} />;

  return (
    <Card style={{ gap: space.xs }}>
      <View style={[styles.row, { gap: space.xs }]}>
        <Text variant="headline" numberOfLines={1} style={styles.flex} accessibilityRole="header">
          {dayTitle(date)}
        </Text>
        {relative ? <StatusBadge label={relative} tone={isToday ? 'accent' : 'neutral'} /> : null}
      </View>

      {!ready ? (
        <View style={[styles.state, { paddingVertical: space.sm }]}>
          <ActivityIndicator size="small" color={colors.textSecondary} />
        </View>
      ) : (
        <>
          {empty ? (
            <Text variant="subheadline" color="textSecondary" style={{ paddingVertical: space.xxs }}>
              Keine Termine
            </Text>
          ) : null}

          {agenda.allDay.map((event) => (
            <AgendaEventRow key={event.id} event={event} running={false} />
          ))}
          {agenda.timed.map((event, i) => (
            <Fragment key={event.id}>
              {nowIndex === i ? nowLine : null}
              <AgendaEventRow event={event} running={running.includes(event.id)} />
            </Fragment>
          ))}
          {nowIndex !== null && nowIndex === agenda.timed.length ? nowLine : null}

          {documents.length > 0 ? (
            <View style={{ gap: space.xs, paddingTop: empty ? 0 : space.xs }}>
              <View style={[styles.row, { gap: space.xxs + 2 }]}>
                <Icon name="documents" size={13} color="textSecondary" />
                <Text variant="footnote" color="textSecondary" weight="600">
                  Dokumente ohne Termin
                </Text>
              </View>
              {documents.map((doc) => (
                <AgendaDocumentRow key={doc.id} doc={doc} onPress={() => openDocument(doc.id, docIds)} />
              ))}
            </View>
          ) : null}
        </>
      )}
    </Card>
  );
});

function NowLine({ now }: { now: Date }) {
  const { colors, space } = useTheme();
  return (
    <View
      style={[styles.row, { gap: space.sm }]}
      accessible
      accessibilityLabel={`Jetzt, ${pad2(now.getHours())}:${pad2(now.getMinutes())} Uhr`}
    >
      <Text variant="caption2" weight="700" rawColor={colors.danger} tabular align="right" style={styles.timeColumn}>
        {`${pad2(now.getHours())}:${pad2(now.getMinutes())}`}
      </Text>
      <View style={[styles.nowDot, { backgroundColor: colors.danger }]} />
      <View style={[styles.nowLine, { backgroundColor: colors.danger }]} />
    </View>
  );
}

const AgendaEventRow = memo(function AgendaEventRow({ event, running }: { event: StudiumEvent; running: boolean }) {
  const { space, radius } = useTheme();
  const tile = useTileColors(event);
  const title = eventTitle(event);
  const details = [event.label ? event.summary.trim() : '', event.location.trim()].filter(Boolean).join(' · ');
  const attendance = event.all_day ? null : event.effective_attendance;
  const manualAttendance = event.attendance_source === 'manual';
  // "Bevorstehend" and "Einmaliger Termin" are the plain state (the tile says it already)
  const showStatus = event.status !== 'upcoming' && event.status !== 'neutral';
  const docCount = event.documents.length;
  const hasMeta = running || showStatus || attendance !== null || docCount > 0;

  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={`${eventAccessibilityLabel(event, title, `${formatTime(event.start)} bis ${formatTime(event.end)}`)}${
        event.location ? `, ${event.location}` : ''
      }${running ? ', läuft gerade' : ''}`}
      style={({ pressed }) => [styles.eventRow, { gap: space.sm, opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.timeColumn, styles.timeStack]}>
        {event.all_day ? (
          <Text variant="caption2" color="textSecondary" weight="600" align="right" numberOfLines={1}>
            ganztägig
          </Text>
        ) : (
          <>
            <Text variant="subheadline" weight="600" color={running ? 'accent' : 'text'} tabular align="right">
              {formatTime(event.start)}
            </Text>
            <Text variant="footnote" color="textTertiary" tabular align="right">
              {formatTime(event.end)}
            </Text>
          </>
        )}
      </View>
      <View
        style={[
          styles.tile,
          {
            gap: 2,
            paddingHorizontal: space.sm - 2,
            paddingVertical: space.xs,
            borderRadius: radius.sm,
            backgroundColor: tile.background,
            borderColor: tile.border,
            borderStyle: tile.dashed ? 'dashed' : 'solid',
            borderWidth: event.status === 'gap' ? 1.5 : StyleSheet.hairlineWidth,
            borderLeftWidth: tile.dashed ? 1 : 4,
            borderLeftColor: tile.dashed ? tile.border : tile.stripe,
            opacity: tile.opacity,
          },
        ]}
      >
        <Text
          variant="subheadline"
          weight="600"
          rawColor={tile.text}
          numberOfLines={2}
          style={[tile.strikeThrough ? styles.struck : null, tile.italic ? styles.italic : null]}
        >
          {title}
        </Text>
        {details ? (
          <Text variant="footnote" rawColor={tile.textSecondary} numberOfLines={2}>
            {details}
          </Text>
        ) : null}
        {hasMeta ? (
          <View style={[styles.meta, { gap: space.xs, paddingTop: space.xxs }]}>
            {running ? <StatusBadge label="läuft" tone="accent" solid /> : null}
            {showStatus ? <StatusChip status={event.status} /> : null}
            {attendance ? (
              <View style={[styles.row, styles.inline, { opacity: manualAttendance ? 1 : 0.6 }]}>
                <Icon
                  name={attendanceIcon(attendance)}
                  size={12}
                  color={manualAttendance ? 'accent' : 'textSecondary'}
                  weight="semibold"
                />
                <Text variant="caption1" color={manualAttendance ? 'accent' : 'textSecondary'} weight="600">
                  {STUDIUM_ATTENDANCE_LABELS[attendance]}
                </Text>
              </View>
            ) : null}
            {docCount > 0 ? (
              <View
                style={[styles.row, styles.inline]}
                accessible
                accessibilityLabel={docCount === 1 ? '1 Dokument' : `${docCount} Dokumente`}
              >
                <Icon name="document" size={12} color="textSecondary" />
                <Text variant="caption1" color="textSecondary" weight="600" tabular>
                  {docCount}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

const AgendaDocumentRow = memo(function AgendaDocumentRow({ doc, onPress }: { doc: StudiumUnassignedDocument; onPress: () => void }) {
  const { colors, space, radius } = useTheme();
  const problem = doc.problem ? STUDIUM_PROBLEM_TEXTS[doc.problem] : null;
  const meta = [doc.correspondent_name, problem].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={[doc.title, meta].filter(Boolean).join(', ')}
      style={({ pressed }) => [
        styles.row,
        {
          gap: space.sm,
          paddingHorizontal: space.sm,
          paddingVertical: space.xs,
          borderRadius: radius.sm,
          backgroundColor: problem ? colors.dangerSoft : pressed ? colors.pillHover : colors.pill,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Icon name={problem ? 'warning' : 'document'} size={16} color={problem ? 'danger' : 'textSecondary'} />
      <View style={styles.flex}>
        <Text variant="subheadline" numberOfLines={2}>
          {doc.title}
        </Text>
        {meta ? (
          <Text variant="footnote" color={problem ? 'danger' : 'textSecondary'} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      <Icon name="chevronRight" size={12} color="textTertiary" weight="semibold" />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  inline: { gap: 3 },
  state: { alignItems: 'center' },
  eventRow: { flexDirection: 'row', alignItems: 'stretch' },
  timeColumn: { width: TIME_COLUMN },
  timeStack: { paddingTop: 6 },
  tile: { flex: 1, minWidth: 0 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  nowDot: { width: 8, height: 8, borderRadius: 4, marginRight: -12 },
  nowLine: { flex: 1, height: 1.5 },
  struck: { textDecorationLine: 'line-through' },
  italic: { fontStyle: 'italic' },
});
