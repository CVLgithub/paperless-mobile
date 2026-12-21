import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme, type ColorTokenKey } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export type BannerTone = 'info' | 'warn' | 'danger' | 'success';

export interface BannerProps {
  title: string;
  message?: string;
  tone?: BannerTone;
  icon?: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Inline notice (server outdated, offline, problems), Redesign soft colours. */
export function Banner({ title, message, tone = 'info', icon, actionLabel, onAction, onDismiss, style }: BannerProps) {
  const { colors, radius, space } = useTheme();
  const palette = {
    info: { bg: colors.accentSoft, fg: 'accent', border: colors.accentRing, icon: 'info' },
    warn: { bg: colors.warnSoft, fg: 'warn', border: colors.warnBorder, icon: 'warning' },
    danger: { bg: colors.dangerSoft, fg: 'danger', border: colors.dangerBorder, icon: 'error' },
    success: { bg: colors.successSoft, fg: 'success', border: colors.successSoft, icon: 'success' },
  }[tone] as { bg: string; fg: ColorTokenKey; border: string; icon: string };

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: radius.md,
          padding: space.sm,
          gap: space.sm,
        },
        style,
      ]}
    >
      <Icon name={icon ?? palette.icon} size={18} color={palette.fg} weight="semibold" />
      <View style={styles.body}>
        <Text variant="subheadline" weight="600">
          {title}
        </Text>
        {message ? (
          <Text variant="footnote" color="textSecondary">
            {message}
          </Text>
        ) : null}
        {actionLabel && onAction ? (
          <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button" style={{ marginTop: space.xxs }}>
            <Text variant="footnote" color={palette.fg} weight="600">
              {actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {onDismiss ? (
        <Pressable onPress={onDismiss} hitSlop={10} accessibilityRole="button" accessibilityLabel="Hinweis schließen">
          <Icon name="close" size={13} color="textSecondary" weight="semibold" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'flex-start', borderWidth: StyleSheet.hairlineWidth },
  body: { flex: 1, minWidth: 0, gap: 2 },
});
