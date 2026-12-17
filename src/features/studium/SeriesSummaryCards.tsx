import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from '../../components';
import { formatQuota, seriesColor, seriesShort, type StudiumSeriesSummary } from '../../studium/utils';
import { useTheme } from '../../theme';
import { groupSummariesByModule, summaryBarLabel } from './logic';
import { openStudiumSettings } from './navigation';
import { ColorDot } from './ui';

/**
 * "Veranstaltungs-Übersicht": one tile per series, grouped by module. Built
 * from the loaded events before the list-only filters.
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
  const { space } = useTheme();
  const groups = groupSummariesByModule(summaries);
  return (
    <View style={{ gap: space.md }}>
      {groups.map((group) => (
        <View key={group.correspondent} style={{ gap: space.xs }}>
          <View style={[styles.row, { gap: space.xs }]}>
            <ColorDot color={group.color} />
            <Text variant="subheadline" weight="700" numberOfLines={1}>
              {group.name}
            </Text>
          </View>
          <View style={[styles.tiles, { gap: space.xs }]}>
            {group.summaries.map((summary) => (
              <SummaryTile
                key={summary.seriesId}
                summary={summary}
                selected={selectedSeries === summary.seriesId}
                onPress={() => onSelectSeries(summary.seriesId)}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function SummaryTile({ summary: s, selected, onPress }: { summary: StudiumSeriesSummary; selected: boolean; onPress: () => void }) {
  const { colors, radius, space, isDark } = useTheme();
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
      onPress={onPress}
      onLongPress={() => openStudiumSettings(s.seriesId)}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${s.label}, Anwesenheit ${formatQuota(s.quota)}, ${summaryBarLabel(s)}. Tippen filtert die Liste.`}
      style={({ pressed }) => [
        styles.tile,
        {
          padding: space.sm,
          gap: space.xs,
          borderRadius: radius.md,
          borderCurve: 'continuous',
          backgroundColor: pressed ? colors.surfaceHover : colors.surface,
          borderWidth: selected ? 1.5 : isDark ? 0 : StyleSheet.hairlineWidth,
          borderColor: selected ? colors.accent : colors.borderSubtle,
          borderLeftWidth: 3,
          borderLeftColor: color,
        },
      ]}
    >
      <View style={[styles.row, { gap: space.xxs }]}>
        <Text variant="footnote" weight="700" numberOfLines={1} style={styles.flex}>
          {name}
        </Text>
        <Pressable
          onPress={() => openStudiumSettings(s.seriesId)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Einstellungen der Veranstaltung ${s.label}`}
        >
          <Icon name="settings" size={13} color="textTertiary" />
        </Pressable>
      </View>
      <View style={[styles.row, { gap: space.xs, alignItems: 'flex-end' }]}>
        <Text variant="title2" tabular color={s.quota === null ? 'textTertiary' : 'text'}>
          {s.quota === null ? '–' : `${Math.round(s.quota * 100)}`}
        </Text>
        {s.quota !== null ? (
          <Text variant="footnote" color="textSecondary" style={{ marginBottom: 3 }}>
            %
          </Text>
        ) : null}
        <Text variant="caption2" color="textSecondary" numberOfLines={2} style={[styles.flex, { marginBottom: 3 }]}>
          {`${s.attended} anwesend · ${s.absent} abwesend${s.excused ? ` · ${s.excused} entschuldigt` : ''} · ${s.open} offen`}
        </Text>
      </View>
      <View style={[styles.bar, { borderRadius: radius.pill, backgroundColor: colors.subtle }]}>
        {segments.map((segment) => (
          <View key={segment.key} style={{ flexGrow: segment.value, backgroundColor: segment.color }} />
        ))}
      </View>
      <View style={[styles.row, styles.wrap, { columnGap: space.xs }]}>
        <Text variant="caption2" color="textSecondary">{`${s.documented} dokumentiert`}</Text>
        {s.settled > 0 ? <Text variant="caption2" color="textSecondary">{`${s.settled} erledigt`}</Text> : null}
        {s.gaps > 0 ? (
          <Text variant="caption2" color="warn" weight="600">
            {`${s.gaps} ${s.gaps === 1 ? 'Lücke' : 'Lücken'}`}
          </Text>
        ) : null}
        {s.upcoming > 0 ? <Text variant="caption2" color="textTertiary">{`noch ${s.upcoming}`}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { flexGrow: 1, flexBasis: '46%', minWidth: 150 },
  bar: { height: 6, flexDirection: 'row', overflow: 'hidden' },
});
