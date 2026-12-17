import React, { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from '../../components';
import { STUDIUM_PROBLEM_TEXTS, type StudiumEvent, type StudiumUnassignedDocument } from '../../studium/types';
import { eventTitle, formatTime, shortMonth, WEEKDAYS_SHORT } from '../../studium/utils';
import { hexWithAlpha, useTheme } from '../../theme';
import {
  DOCS_PER_DAY,
  GRID_HEIGHT,
  GRID_HOURS,
  HOUR_PX,
  WEEK_GRID_GUTTER,
  eventAccessibilityLabel,
  minutesIntoGrid,
  type WeekColumn,
} from './calendarModel';
import { TileIcons, useTileColors } from './EventTileParts';
import { openDocument, openEvent } from './navigation';

const GUTTER = WEEK_GRID_GUTTER;

function nowMinutes(): number | null {
  return minutesIntoGrid(new Date());
}

/**
 * Week view: day headers, all-day row, "Dokumente ohne Termin" row and the
 * 07:00–20:00 time grid with overlapping events side by side.
 */
export const WeekGrid = memo(function WeekGrid({ columns, width }: { columns: WeekColumn[]; width: number }) {
  const { colors, space, radius } = useTheme();
  const [docsExpanded, setDocsExpanded] = useState(false);
  const colWidth = Math.max(0, (width - GUTTER) / 7);
  const narrow = colWidth < 70;
  const hasAllDay = useMemo(() => columns.some((c) => c.allDay.length > 0), [columns]);
  const hasDocs = useMemo(() => columns.some((c) => c.documents.length > 0), [columns]);
  const docIds = useMemo(() => columns.flatMap((c) => c.documents.map((d) => d.id)), [columns]);
  const today = columns.find((c) => c.isToday);
  const now = today ? nowMinutes() : null;

  return (
    <View style={{ width }}>
      {/* day headers */}
      <View style={[styles.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator }]}>
        <View style={{ width: GUTTER }} />
        {columns.map((col, i) => (
          <View
            key={col.key}
            style={[styles.dayHead, { width: colWidth, paddingVertical: space.xxs }]}
            accessible
            accessibilityLabel={`${WEEKDAYS_SHORT[i]} ${col.date.getDate()}.${col.isToday ? ', heute' : ''}`}
          >
            <Text variant="caption2" color={col.isToday ? 'accent' : 'textSecondary'} weight="600">
              {WEEKDAYS_SHORT[i]}
            </Text>
            <View
              style={[
                styles.dayNumber,
                { borderRadius: radius.pill, backgroundColor: col.isToday ? colors.accent : colors.transparent },
              ]}
            >
              <Text variant="footnote" weight="700" color={col.isToday ? 'onAccent' : 'text'} tabular>
                {col.date.getDate()}
              </Text>
            </View>
            {col.date.getDate() === 1 ? (
              <Text variant="caption2" color="textTertiary">
                {shortMonth(col.date.getMonth())}
              </Text>
            ) : null}
          </View>
        ))}
      </View>

      {/* all-day entries (sheets, tests) */}
      {hasAllDay ? (
        <View style={[styles.row, styles.band, { borderBottomColor: colors.separator }]}>
          <View style={[styles.gutterIcon, { width: GUTTER }]} accessible accessibilityLabel="Ganztägig">
            <Icon name="oneOff" size={13} color="textTertiary" />
          </View>
          {columns.map((col) => (
            <View key={col.key} style={[styles.cell, { width: colWidth }]}>
              {col.allDay.map((event) => (
                <EventChip key={event.id} event={event} />
              ))}
            </View>
          ))}
        </View>
      ) : null}

      {/* documents without an event */}
      {hasDocs ? (
        <View style={[styles.row, styles.band, { borderBottomColor: colors.separator }]}>
          <View style={[styles.gutterIcon, { width: GUTTER }]} accessible accessibilityLabel="Dokumente ohne Termin">
            <Icon name="documents" size={13} color="textTertiary" />
          </View>
          {columns.map((col) => {
            const shown = docsExpanded ? col.documents : col.documents.slice(0, DOCS_PER_DAY);
            const extra = col.documents.length - DOCS_PER_DAY;
            return (
              <View key={col.key} style={[styles.cell, { width: colWidth }]}>
                {shown.map((doc) => (
                  <DocChip key={doc.id} doc={doc} onPress={() => openDocument(doc.id, docIds)} />
                ))}
                {extra > 0 ? (
                  <Pressable
                    onPress={() => setDocsExpanded((v) => !v)}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={docsExpanded ? 'Weniger Dokumente anzeigen' : 'Alle Dokumente der Woche anzeigen'}
                  >
                    <Text variant="caption2" color="accent" weight="600" numberOfLines={1}>
                      {docsExpanded ? 'weniger' : narrow ? `+${extra}` : `+${extra} weitere`}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {/* time grid */}
      <View style={[styles.row, { height: GRID_HEIGHT, marginTop: space.xxs }]}>
        <View style={{ width: GUTTER, height: GRID_HEIGHT }}>
          {GRID_HOURS.map((hour, i) => (
            <Text
              key={hour}
              variant="caption2"
              color="textTertiary"
              tabular
              style={[styles.hourLabel, { top: i * HOUR_PX - 6 }]}
            >
              {`${hour}:00`}
            </Text>
          ))}
        </View>
        {columns.map((col) => (
          <View
            key={col.key}
            style={{
              width: colWidth,
              height: GRID_HEIGHT,
              borderLeftWidth: StyleSheet.hairlineWidth,
              borderLeftColor: colors.separator,
              backgroundColor: col.isToday ? hexWithAlpha(colors.accent, 0.05) : colors.transparent,
            }}
          >
            {GRID_HOURS.map((hour, i) => (
              <View
                key={hour}
                pointerEvents="none"
                style={[styles.hourLine, { top: i * HOUR_PX, backgroundColor: colors.separator }]}
              />
            ))}
            {col.positioned.map((p) => (
              <EventTile
                key={p.event.id}
                event={p.event}
                top={(p.top * HOUR_PX) / 60}
                height={(p.height * HOUR_PX) / 60}
                left={(p.column * colWidth) / p.columns}
                width={colWidth / p.columns}
              />
            ))}
            {col.isToday && now !== null ? (
              <View pointerEvents="none" style={[styles.nowLine, { top: (now * HOUR_PX) / 60, backgroundColor: colors.danger }]} />
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
});

const EventTile = memo(function EventTile({ event, top, height, left, width }: { event: StudiumEvent; top: number; height: number; left: number; width: number }) {
  const { colors, radius } = useTheme();
  const tile = useTileColors(event);
  const title = eventTitle(event);
  const time = `${formatTime(event.start)}–${formatTime(event.end)}`;
  const tiny = width < 40;
  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={eventAccessibilityLabel(event, title, formatTime(event.start))}
      style={({ pressed }) => [
        styles.tile,
        {
          top: top + 1,
          height: Math.max(18, height - 2),
          left: left + 1,
          width: Math.max(0, width - 2),
          backgroundColor: tile.background,
          borderColor: tile.border,
          borderStyle: tile.dashed ? 'dashed' : 'solid',
          borderWidth: event.status === 'gap' ? 1.5 : 1,
          borderLeftWidth: tile.dashed ? 1 : 3,
          borderLeftColor: tile.dashed ? tile.border : tile.stripe,
          borderRadius: radius.xs,
          opacity: pressed ? tile.opacity * 0.7 : tile.opacity,
          shadowColor: colors.shadow,
        },
      ]}
    >
      {!tiny ? (
        <View style={styles.tileTop}>
          <TileIcons event={event} size={9} />
        </View>
      ) : null}
      <Text
        variant="caption2"
        weight="700"
        rawColor={tile.text}
        numberOfLines={height > 50 ? 3 : 2}
        style={[styles.tileText, tile.strikeThrough ? styles.struck : null, tile.italic ? styles.italic : null]}
      >
        {title}
      </Text>
      {height > 44 && !tiny ? (
        <Text variant="caption2" rawColor={tile.textSecondary} numberOfLines={1} style={styles.tileText}>
          {time}
        </Text>
      ) : null}
    </Pressable>
  );
});

/** Compact event chip (all-day row, month cells). */
export const EventChip = memo(function EventChip({ event, compact = false }: { event: StudiumEvent; compact?: boolean }) {
  const { radius } = useTheme();
  const tile = useTileColors(event);
  const title = eventTitle(event);
  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={eventAccessibilityLabel(event, title, formatTime(event.start))}
      hitSlop={2}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: tile.background,
          borderColor: tile.border,
          borderStyle: tile.dashed ? 'dashed' : 'solid',
          borderWidth: event.status === 'gap' ? 1 : StyleSheet.hairlineWidth,
          borderLeftWidth: tile.dashed ? StyleSheet.hairlineWidth : 3,
          borderLeftColor: tile.dashed ? tile.border : tile.stripe,
          borderRadius: radius.xs - 2,
          opacity: pressed ? tile.opacity * 0.7 : tile.opacity,
          minHeight: compact ? 6 : 18,
        },
      ]}
    >
      {compact ? null : (
        <Text
          variant="caption2"
          weight="600"
          rawColor={tile.text}
          numberOfLines={1}
          style={[styles.chipText, tile.strikeThrough ? styles.struck : null, tile.italic ? styles.italic : null]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
});

const DocChip = memo(function DocChip({ doc, onPress }: { doc: StudiumUnassignedDocument; onPress: () => void }) {
  const { colors, radius } = useTheme();
  const problem = !!doc.problem;
  const label = [doc.title, doc.correspondent_name, doc.problem ? STUDIUM_PROBLEM_TEXTS[doc.problem] : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={label}
      hitSlop={2}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: problem ? colors.dangerSoft : colors.pill,
          borderColor: problem ? colors.dangerBorder : colors.borderSubtle,
          borderWidth: StyleSheet.hairlineWidth,
          borderRadius: radius.xs - 2,
          opacity: pressed ? 0.6 : 1,
          gap: 2,
        },
      ]}
    >
      {problem ? <Icon name="warning" size={8} color="danger" /> : null}
      <Text variant="caption2" color={problem ? 'danger' : 'textSecondary'} numberOfLines={1} style={styles.chipText}>
        {doc.title}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  dayHead: { alignItems: 'center', gap: 1 },
  dayNumber: { minWidth: 24, height: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  band: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 3 },
  gutterIcon: { alignItems: 'center', paddingTop: 3 },
  cell: { paddingHorizontal: 1.5, gap: 2 },
  hourLabel: { position: 'absolute', left: 0, width: GUTTER - 4, textAlign: 'right', fontSize: 9 },
  hourLine: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  nowLine: { position: 'absolute', left: 0, right: 0, height: 2 },
  tile: { position: 'absolute', paddingHorizontal: 3, paddingVertical: 2, overflow: 'hidden' },
  tileTop: { flexDirection: 'row', justifyContent: 'flex-end' },
  tileText: { fontSize: 10, lineHeight: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 3, overflow: 'hidden' },
  chipText: { fontSize: 10, lineHeight: 14, flexShrink: 1 },
  struck: { textDecorationLine: 'line-through' },
  italic: { fontStyle: 'italic' },
});
