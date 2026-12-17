import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from '../../components';
import { selection } from '../../lib/haptics';
import type { StudiumEvent } from '../../studium/types';
import { WEEKDAYS_SHORT } from '../../studium/utils';
import { useTheme } from '../../theme';
import { dayTitle, type DayCell } from './calendarModel';
import { useTileColors } from './EventTileParts';

/** Event dots under a day number before the rest is left to the list. */
const MAX_DOTS = 3;
const NUMBER_SIZE = 30;

/**
 * Phone week strip: the 7 days of the week with their number and one dot per
 * event (series colour). Tapping a day selects it; the list below shows it.
 */
export const WeekStrip = memo(function WeekStrip({
  days,
  width,
  selectedKey,
  onSelect,
}: {
  days: DayCell[];
  width: number;
  selectedKey: string;
  onSelect: (date: Date) => void;
}) {
  const colWidth = width / 7;
  return (
    <View style={[styles.row, { width }]}>
      {days.map((cell, i) => (
        <DayButton
          key={cell.key}
          cell={cell}
          weekday={WEEKDAYS_SHORT[i]}
          width={colWidth}
          selected={cell.key === selectedKey}
          onSelect={onSelect}
        />
      ))}
    </View>
  );
});

/**
 * Phone month: day numbers with event dots, neighbouring days dimmed.
 * Tapping a day selects it (the list below shows it); a dimmed day also
 * switches to its month.
 */
export const CompactMonth = memo(function CompactMonth({
  weeks,
  width,
  selectedKey,
  onSelect,
}: {
  weeks: DayCell[][];
  width: number;
  selectedKey: string;
  onSelect: (date: Date) => void;
}) {
  const { colors, space } = useTheme();
  const colWidth = width / 7;
  return (
    <View style={{ width }}>
      <View style={[styles.row, { paddingBottom: space.xxs }]}>
        {WEEKDAYS_SHORT.map((label) => (
          <View key={label} style={[styles.center, { width: colWidth }]}>
            <Text variant="caption2" color="textSecondary" weight="600">
              {label}
            </Text>
          </View>
        ))}
      </View>
      {weeks.map((week) => (
        <View
          key={week[0].key}
          style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator, paddingVertical: 2 }]}
        >
          {week.map((cell) => (
            <DayButton key={cell.key} cell={cell} width={colWidth} selected={cell.key === selectedKey} onSelect={onSelect} />
          ))}
        </View>
      ))}
    </View>
  );
});

const DayButton = memo(function DayButton({
  cell,
  weekday,
  width,
  selected,
  onSelect,
}: {
  cell: DayCell;
  weekday?: string;
  width: number;
  selected: boolean;
  onSelect: (date: Date) => void;
}) {
  const { colors, space, radius } = useTheme();
  const events = cell.events.filter((e) => !e.duplicate);
  const problem = cell.documents.some((d) => d.problem);
  const label = [
    dayTitle(cell.date),
    cell.isToday ? 'heute' : '',
    events.length === 1 ? '1 Termin' : `${events.length} Termine`,
    cell.documents.length ? `${cell.documents.length} Dokument(e) ohne Termin` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const numberBg = selected ? (cell.isToday ? colors.accent : colors.text) : colors.transparent;
  const numberColor = selected ? (cell.isToday ? colors.onAccent : colors.surface) : cell.isToday ? colors.accent : colors.text;

  return (
    <Pressable
      onPress={() => {
        if (selected) return;
        selection();
        onSelect(cell.date);
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.day,
        { width, paddingVertical: space.xxs, opacity: (cell.inMonth ? 1 : 0.4) * (pressed ? 0.6 : 1) },
      ]}
    >
      {weekday ? (
        <Text variant="caption2" weight="600" color={cell.isToday ? 'accent' : 'textSecondary'}>
          {weekday}
        </Text>
      ) : null}
      <View style={[styles.number, { borderRadius: radius.pill, backgroundColor: numberBg }]}>
        <Text variant="callout" weight={selected || cell.isToday ? '700' : '500'} rawColor={numberColor} tabular>
          {cell.date.getDate()}
        </Text>
      </View>
      <View style={styles.dots}>
        {events.slice(0, MAX_DOTS).map((event) => (
          <EventDot key={event.id} event={event} />
        ))}
        {events.length > MAX_DOTS ? (
          <Text variant="caption2" color="textTertiary" weight="700" style={styles.more}>
            +
          </Text>
        ) : null}
        {cell.documents.length ? <Icon name="documents" size={8} color={problem ? 'danger' : 'textTertiary'} /> : null}
      </View>
    </Pressable>
  );
});

const EventDot = memo(function EventDot({ event }: { event: StudiumEvent }) {
  const tile = useTileColors(event);
  return <View style={[styles.dot, { backgroundColor: tile.dashed ? tile.border : tile.stripe, opacity: tile.opacity }]} />;
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  center: { alignItems: 'center' },
  day: { alignItems: 'center', gap: 2 },
  number: { width: NUMBER_SIZE, height: NUMBER_SIZE, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, height: 8 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  more: { fontSize: 9, lineHeight: 9 },
});
