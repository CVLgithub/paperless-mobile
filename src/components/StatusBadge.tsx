import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, type ColorTokens } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export type StatusTone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger';

export interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
  icon?: string | null;
  /** solid fill instead of the soft background */
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
}

function toneColors(tone: StatusTone, colors: ColorTokens, solid: boolean): { bg: string; fg: string } {
  switch (tone) {
    case 'accent':
      return solid ? { bg: colors.accent, fg: colors.onAccent } : { bg: colors.accentSoft, fg: colors.accent };
    case 'success':
      return solid ? { bg: colors.success, fg: colors.onAccent } : { bg: colors.successSoft, fg: colors.success };
    case 'warn':
      return solid ? { bg: colors.warn, fg: colors.onAccent } : { bg: colors.warnSoft, fg: colors.warn };
    case 'danger':
      return solid ? { bg: colors.danger, fg: colors.onAccent } : { bg: colors.dangerSoft, fg: colors.danger };
    default:
      return { bg: colors.pill, fg: colors.textSecondary };
  }
}

/** Small status capsule (Studium status, task state, "Neu"). */
export function StatusBadge({ label, tone = 'neutral', icon, solid = false, style }: StatusBadgeProps) {
  const { colors, radius, space } = useTheme();
  const { bg, fg } = toneColors(tone, colors, solid);
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.badge, { backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: space.xs, gap: 3 }, style]}
    >
      {icon ? <Icon name={icon} size={11} rawColor={fg} weight="semibold" /> : null}
      <Text variant="caption2" rawColor={fg} weight="600" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', height: 20 },
});
