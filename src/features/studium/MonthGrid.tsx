import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from '../../components';
import { WEEKDAYS_SHORT } from '../../studium/utils';
import { useTheme } from '../../theme';
import { MONTH_MAX_CHIPS, type MonthCell } from './calendarModel';
import { useTileColors } from './EventTileParts';
import { EventChip } from './WeekGrid';
import type { StudiumEvent } from '../../studium/types';

/**
 * Month view (Monday first, neighbouring days dimmed). Wide enough cells show
 * event chips, narrow phones coloured bars; the day, `+N` and the document
 * badge open the week of that day.
 */
export const MonthGrid = memo(function MonthGrid({ weeks, width, onOpenDay }: { weeks: MonthCell[][]; width: number; onOpenDay: (date: Date) => void }) {
  const { colors, space, radius } = useTheme();
  const colWidth = width / 7;
  const compact = colWidth < 64;
  const maxChips = compact ? 5 : MONTH_MAX_CHIPS;

  return (
    <View style={{ width }}>
      <View style={[styles.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator }]}>
        {WEEKDAYS_SHORT.map((label) => (
          <View key={label} style={[styles.head, { width: colWidth, paddingVertical: space.xxs }]}>
            <Text variant="caption2" color="textSecondary" weight="600">
              {label}
            </Text>
          </View>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0].key} style={[styles.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator }]}>
          {week.map((cell) => {
            const extra = cell.events.length - maxChips;
            const label = `${cell.date.getDate()}.${cell.date.getMonth() + 1}., ${cell.events.length} Termine${
              cell.documents.length ? `, ${cell.documents.length} Dokumente ohne Termin` : ''
            }. Woche öffnen`;
            const content = (
              <>
                <Pressable
                  onPress={() => onOpenDay(cell.date)}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  style={[
                    styles.dateBadge,
                    { borderRadius: radius.pill, backgroundColor: cell.isToday ? colors.accent : colors.transparent },
                  ]}
                >
                  <Text variant="footnote" weight={cell.isToday ? '700' : '500'} color={cell.isToday ? 'onAccent' : 'text'} tabular>
                    {cell.date.getDate()}
                  </Text>
                </Pressable>
                <View style={[styles.events, { gap: compact ? 2 : 2 }]}>
                  {cell.events.slice(0, maxChips).map((event) =>
                    compact ? <EventBar key={event.id} event={event} /> : <EventChip key={event.id} event={event} />,
                  )}
                </View>
                <View style={[styles.footer, { gap: 3 }]}>
                  {extra > 0 ? (
                    <Pressable onPress={() => onOpenDay(cell.date)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${extra} weitere Termine`}>
                      <Text variant="caption2" color="accent" weight="700">
                        {`+${extra}`}
                      </Text>
                    </Pressable>
                  ) : null}
                  {cell.documents.length > 0 ? (
                    <Pressable
                      onPress={() => onOpenDay(cell.date)}
                      hitSlop={4}
                      accessibilityRole="button"
                      accessibilityLabel={`${cell.documents.length} Dokument(e) ohne Termin`}
                      style={[styles.docs, { borderRadius: radius.pill, backgroundColor: cell.documents.some((d) => d.problem) ? colors.dangerSoft : colors.pill }]}
                    >
                      <Icon name="documents" size={9} color={cell.documents.some((d) => d.problem) ? 'danger' : 'textSecondary'} />
                      <Text variant="caption2" color={cell.documents.some((d) => d.problem) ? 'danger' : 'textSecondary'} tabular style={styles.small}>
                        {cell.documents.length}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </>
            );
            const cellStyle = [
              styles.cell,
              {
                width: colWidth,
                minHeight: compact ? 74 : 104,
                opacity: cell.inMonth ? 1 : 0.45,
                borderLeftWidth: StyleSheet.hairlineWidth,
                borderLeftColor: colors.separator,
              },
            ];
            // narrow phones: bars are too small to hit, the whole cell opens the week
            return compact ? (
              <Pressable key={cell.key} onPress={() => onOpenDay(cell.date)} accessibilityLabel={label} style={cellStyle}>
                {content}
              </Pressable>
            ) : (
              <View key={cell.key} style={cellStyle}>
                {content}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
});

const EventBar = memo(function EventBar({ event }: { event: StudiumEvent }) {
  const tile = useTileColors(event);
  return (
    <View
      style={{
        height: 5,
        borderRadius: 2.5,
        backgroundColor: tile.dashed ? tile.border : tile.stripe,
        opacity: tile.opacity,
        borderWidth: event.status === 'gap' ? 1 : 0,
        borderColor: tile.border,
      }}
    />
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  head: { alignItems: 'center' },
  cell: { padding: 2, gap: 2 },
  dateBadge: { alignSelf: 'flex-start', minWidth: 22, height: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  events: {},
  footer: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  docs: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4, height: 16 },
  small: { fontSize: 10 },
});
