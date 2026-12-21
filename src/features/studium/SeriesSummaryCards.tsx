import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ActionMenu, Icon, Text, type MenuAction } from '../../components';
import { selection } from '../../lib/haptics';
import { formatQuota, seriesColor, seriesShort, type StudiumSeriesSummary } from '../../studium/utils';
import { useTheme } from '../../theme';
import { groupSummariesByModule, summaryBarLabel } from './logic';
import { openStudiumSettings } from './navigation';
import { ColorDot } from './ui';

/**
 * Compact per-series summary rows grouped by module. Built from the loaded
 * events before the list-only filters.
 */
export function SeriesSummaryCards({
  summaries,
  selectedSeries,
  onSelectSeries,
}: {
  summaries: StudiumSeriesSummary[];
  selectedSeries: number | null;
  onSelectSeries: (id: number) => void;
}) {
  const { colors, radius, space, isDark } = useTheme();
  const groups = groupSummariesByModule(summaries);

  // long press: native context menu with the numbers as header
  const menuFor = (s: StudiumSeriesSummary): { message: string; actions: MenuAction[] } => {
    const attendance = `${s.attended} anwesend · ${s.absent} abwesend${s.excused ? ` · ${s.excused} entschuldigt` : ''} · ${s.open} offen`;
    return {
      message: `${formatQuota(s.quota)} · ${attendance}\n${summaryBarLabel(s)}`,
      actions: [
        {
          // a toggle: the checkmark shows the active filter, choosing it again lifts it
          label: 'Nur diese Veranstaltung zeigen',
          icon: 'filter',
          checked: selectedSeries === s.seriesId,
          onPress: () => onSelectSeries(s.seriesId),
        },
        {
          label: 'Veranstaltung bearbeiten',
          icon: 'settings',
          onPress: () => openStudiumSettings(s.seriesId),
        },
      ],
    };
  };

  return (
    <View style={{ gap: space.sm }}>
      {groups.map((group) => (
        <View key={group.correspondent} style={{ gap: space.xxs + 2 }}>
          <View style={[styles.row, { gap: space.xs, paddingHorizontal: space.xxs }]}>
            <ColorDot color={group.color} size={8} />
            <Text variant="footnote" color="textSecondary" weight="600" numberOfLines={1} style={styles.flex}>
              {group.name}
            </Text>
          </View>
          <View
            style={{
              borderRadius: radius.card,
              borderCurve: 'continuous',
              overflow: 'hidden',
              backgroundColor: colors.surface,
              borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
              borderColor: colors.borderSubtle,
            }}
          >
            {group.summaries.map((summary, index) => (
              <ActionMenu key={summary.seriesId} openOnLongPress title={summary.label} {...menuFor(summary)}>
                <SummaryRow
                  summary={summary}
                  selected={selectedSeries === summary.seriesId}
                  showDivider={index > 0}
                  onPress={() => onSelectSeries(summary.seriesId)}
                />
              </ActionMenu>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function SummaryRow({
  summary: s,
  selected,
  showDivider,
  onPress,
}: {
  summary: StudiumSeriesSummary;
  selected: boolean;
  showDivider: boolean;
  onPress: () => void;
}) {
  const { colors, radius, space } = useTheme();
  const color = seriesColor(s.series);
  const segments = [
    { key: 'documented', value: s.documented, color: colors.success },
    { key: 'settled', value: s.settled, color: colors.textTertiary },
    { key: 'gaps', value: s.gaps, color: colors.warn },
    { key: 'upcoming', value: s.upcoming, color: colors.subtle },
  ].filter((segment) => segment.value > 0);
  const name = s.series.name || seriesShort(s.series);

  return (
    <Pressable
      onPress={() => {
        selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${s.label}, Anwesenheit ${formatQuota(s.quota)}, ${summaryBarLabel(s)}.`}
      accessibilityHint="Tippen filtert die Liste, lange drücken öffnet Details und Einstellungen."
      style={({ pressed }) => [
        {
          paddingHorizontal: space.sm,
          paddingVertical: space.xs + 2,
          gap: space.xxs + 2,
          backgroundColor: selected ? colors.accentSoft : pressed ? colors.surfaceHover : colors.transparent,
          borderTopWidth: showDivider ? StyleSheet.hairlineWidth : 0,
          borderTopColor: colors.separator,
          borderLeftWidth: 3,
          borderLeftColor: color,
        },
      ]}
    >
      <View style={[styles.row, { gap: space.xs }]}>
        <Text variant="subheadline" weight="600" color={selected ? 'accent' : 'text'} numberOfLines={1} style={styles.flex}>
          {name}
        </Text>
        {selected ? <Icon name="check" size={12} color="accent" weight="bold" /> : null}
        {s.gaps > 0 ? (
          <Text variant="caption1" color="warn" weight="600" tabular>
            {s.gaps === 1 ? '1 Lücke' : `${s.gaps} Lücken`}
          </Text>
        ) : s.held > 0 ? (
          <Text variant="caption1" color="textSecondary" tabular>
            {`${s.documented}/${s.held}`}
          </Text>
        ) : null}
        <Text variant="subheadline" weight="700" tabular color={s.quota === null ? 'textTertiary' : 'text'} style={styles.quota}>
          {formatQuota(s.quota)}
        </Text>
      </View>
      <View style={[styles.bar, { borderRadius: radius.pill, backgroundColor: colors.subtle }]}>
        {segments.map((segment) => (
          <View key={segment.key} style={{ flexGrow: segment.value, backgroundColor: segment.color }} />
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  quota: { minWidth: 38, textAlign: 'right' },
  bar: { height: 4, flexDirection: 'row', overflow: 'hidden' },
});
