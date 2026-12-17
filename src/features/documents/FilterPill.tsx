import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from '../../components';
import { impactMedium, selection } from '../../lib/haptics';
import { useTheme } from '../../theme';
import type { QuickFilterState } from './filterState';

export interface FilterPillProps {
  label: string;
  state: QuickFilterState;
  /** module / tag colour dot */
  dotColor?: string | null;
  icon?: string;
  onPress: () => void;
  /** exclude directly */
  onLongPress?: () => void;
  /** neutral action pill (Filter button) with a count */
  count?: number;
}

/**
 * Quick filter capsule: neutral, included (dark pill with check) or
 * excluded (danger soft, struck through, minus).
 */
export function FilterPill({ label, state, dotColor, icon, onPress, onLongPress, count }: FilterPillProps) {
  const { colors, radius, space } = useTheme();
  const included = state === 'include';
  const excluded = state === 'exclude';
  const background = included ? colors.pillActive : excluded ? colors.dangerSoft : colors.pill;
  const foreground = included ? colors.pillActiveText : excluded ? colors.danger : colors.text;
  const stateLabel = included ? ', eingeschlossen' : excluded ? ', ausgeschlossen' : '';

  return (
    <Pressable
      onPress={() => {
        selection();
        onPress();
      }}
      onLongPress={
        onLongPress
          ? () => {
              impactMedium();
              onLongPress();
            }
          : undefined
      }
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${label}${stateLabel}`}
      accessibilityHint={onLongPress ? 'Lange drücken schließt aus.' : undefined}
      accessibilityState={{ selected: included || excluded }}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: background,
          borderRadius: radius.pill,
          paddingHorizontal: space.sm,
          gap: space.xxs + 2,
          borderColor: excluded ? colors.dangerBorder : colors.transparent,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      {included ? <Icon name="check" size={12} rawColor={foreground} weight="bold" /> : null}
      {excluded ? <Icon name="remove" size={12} rawColor={foreground} weight="bold" /> : null}
      {!included && !excluded && dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
      {icon ? <Icon name={icon} size={14} rawColor={foreground} weight="medium" /> : null}
      <Text
        variant="footnote"
        weight="600"
        rawColor={foreground}
        numberOfLines={1}
        style={excluded ? styles.strike : null}
      >
        {label}
      </Text>
      {count ? (
        <View style={[styles.count, { backgroundColor: colors.accent }]}>
          <Text variant="caption2" color="onAccent" weight="700" tabular>
            {count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', height: 32, borderWidth: StyleSheet.hairlineWidth },
  dot: { width: 8, height: 8, borderRadius: 4 },
  strike: { textDecorationLine: 'line-through' },
  count: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
});
