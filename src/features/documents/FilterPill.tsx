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
  /** neutral action pill (Filter button): the count replaces the icon (a corner badge when iconOnly), so the pill keeps its width */
  count?: number;
  /** overrides the default long-press hint */
  accessibilityHint?: string;
  /** round icon button: the label is only read by VoiceOver, the count becomes a corner badge */
  iconOnly?: boolean;
}

/**
 * Quick filter capsule: neutral, included (dark pill with check) or
 * excluded (danger soft, struck through, minus).
 */
export function FilterPill({
  label,
  state,
  dotColor,
  icon,
  onPress,
  onLongPress,
  count,
  accessibilityHint,
  iconOnly = false,
}: FilterPillProps) {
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
      accessibilityLabel={`${label}${stateLabel}${count ? `, ${count} aktiv` : ''}`}
      accessibilityHint={accessibilityHint ?? (onLongPress ? 'Lange drücken schließt aus.' : undefined)}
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
        iconOnly ? styles.round : null,
      ]}
    >
      {iconOnly ? (
        <>
          {icon ? <Icon name={icon} size={15} rawColor={count ? colors.accent : foreground} weight="medium" /> : null}
          {count ? (
            <View style={[styles.badge, { backgroundColor: colors.accent, borderColor: colors.canvas }]}>
              <Text variant="caption2" color="onAccent" weight="700" tabular style={styles.badgeText}>
                {count > 9 ? '9+' : count}
              </Text>
            </View>
          ) : null}
        </>
      ) : (
        <>
          {included ? <Icon name="check" size={12} rawColor={foreground} weight="bold" /> : null}
          {excluded ? <Icon name="remove" size={12} rawColor={foreground} weight="bold" /> : null}
          {!included && !excluded && dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
          {count ? (
            <View style={[styles.count, { backgroundColor: colors.accent }]}>
              <Text variant="caption2" color="onAccent" weight="700" tabular>
                {count > 99 ? '99+' : count}
              </Text>
            </View>
          ) : icon ? (
            <View style={styles.iconSlot}>
              <Icon name={icon} size={14} rawColor={foreground} weight="medium" />
            </View>
          ) : null}
          <Text
            variant="footnote"
            weight="600"
            rawColor={foreground}
            numberOfLines={1}
            style={excluded ? styles.strike : null}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', height: 32, borderWidth: StyleSheet.hairlineWidth },
  dot: { width: 8, height: 8, borderRadius: 4 },
  strike: { textDecorationLine: 'line-through' },
  iconSlot: { width: 18, alignItems: 'center' },
  count: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  // square 32 pt, as high as the segmented control next to it
  round: { width: 32, paddingHorizontal: 0, justifyContent: 'center' },
  // only inside a ScrollView would the overhang be clipped
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 15,
    height: 15,
    borderRadius: 7.5,
    paddingHorizontal: 3,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 10, lineHeight: 12 },
});
