import React from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { impactLight } from '../lib/haptics';
import { useTheme, type ColorTokenKey } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';
import { usePressFeedback } from './usePressFeedback';

export type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'destructive' | 'plain';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: string;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  size?: 'regular' | 'large' | 'small';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * Capsule button in the Redesign styles: `primary` (accent fill, `.rd-btn-primary`),
 * `soft` (accent soft, `.rd-btn-soft-accent`), `secondary` (neutral pill,
 * `.rd-btn-neutral`), `destructive` (danger soft), `plain` (text only).
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
  fullWidth = false,
  size = 'regular',
  style,
  accessibilityLabel,
}: ButtonProps) {
  const { colors, space, radius, motion } = useTheme();
  const isDisabled = disabled || loading;
  const press = usePressFeedback({ disabled: isDisabled });

  const background =
    variant === 'primary'
      ? colors.accent
      : variant === 'soft'
        ? colors.accentSoft
        : variant === 'secondary'
          ? colors.pill
          : variant === 'destructive'
            ? colors.dangerSoft
            : colors.transparent;
  const fg: ColorTokenKey =
    variant === 'primary' ? 'onAccent' : variant === 'destructive' ? 'danger' : variant === 'secondary' ? 'text' : 'accent';
  const height = size === 'large' ? 52 : size === 'small' ? 34 : space.hit;

  return (
    <Animated.View
      style={[press.animatedStyle, fullWidth ? styles.full : null, isDisabled ? { opacity: motion.disabledOpacity } : null, style]}
    >
      <Pressable
        onPress={() => {
          if (isDisabled) return;
          impactLight();
          onPress();
        }}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        style={[
          styles.button,
          {
            minHeight: height,
            paddingHorizontal: variant === 'plain' ? space.xs : size === 'small' ? space.sm : space.lg,
            borderRadius: radius.pill,
            backgroundColor: background,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={colors[fg]} />
        ) : (
          <View style={[styles.content, { gap: space.xs }]}>
            {icon ? <Icon name={icon} size={size === 'small' ? 14 : 17} weight="semibold" color={fg} /> : null}
            <Text variant={size === 'small' ? 'footnote' : size === 'large' ? 'headline' : 'subheadline'} color={fg} weight="600" numberOfLines={1}>
              {label}
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  full: { alignSelf: 'stretch' },
  button: { alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
  content: { flexDirection: 'row', alignItems: 'center' },
});
