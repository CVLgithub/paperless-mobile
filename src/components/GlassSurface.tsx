import React, { type ReactNode } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { impactLight } from '../lib/haptics';
import { contrastTextForBg, useTheme, type ColorTokenKey } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';
import { usePressFeedback } from './usePressFeedback';

function detectNativeGlass(): boolean {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  } catch {
    return false;
  }
}

/** iOS 26+ with the Liquid Glass API: glass views and sheets are drawn natively. */
export const HAS_NATIVE_GLASS = detectNativeGlass();

export type GlassMode = 'native' | 'blur' | 'solid';

/**
 * `native`: iOS 26+ Liquid Glass; `blur`: older iOS and web;
 * `solid`: Android or Reduce Transparency.
 */
export function useGlassMode(): GlassMode {
  const { reduceTransparency } = useTheme();
  if (reduceTransparency || Platform.OS === 'android') return 'solid';
  return HAS_NATIVE_GLASS ? 'native' : 'blur';
}

export interface GlassSurfaceProps extends ViewProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  interactive?: boolean;
  /** tint colour (accent for primary controls) */
  tint?: string;
  /** opaque fallback instead of `colors.glassSolid` */
  solidFallbackColor?: string;
  variant?: 'regular' | 'clear';
}

/** Liquid Glass surface with blur and solid fallbacks. */
export function GlassSurface({
  children,
  style,
  radius = 24,
  interactive = false,
  tint,
  solidFallbackColor,
  variant = 'regular',
  ...rest
}: GlassSurfaceProps) {
  const glassMode = useGlassMode();
  const { mode, isDark, colors, layout } = useTheme();
  const shape: ViewStyle = { borderRadius: radius, borderCurve: 'continuous' };

  if (glassMode === 'native') {
    return (
      <GlassView
        {...rest}
        glassEffectStyle={variant}
        isInteractive={interactive}
        tintColor={tint}
        colorScheme={mode}
        style={[shape, style]}
      >
        {children}
      </GlassView>
    );
  }

  if (glassMode === 'solid') {
    const bg = tint ?? solidFallbackColor ?? colors.glassSolid;
    return (
      <View
        {...rest}
        style={[
          shape,
          {
            backgroundColor: bg,
            borderWidth: tint || solidFallbackColor ? 0 : StyleSheet.hairlineWidth,
            borderColor: colors.glassSolidBorder,
          },
          style,
        ]}
      >
        {children}
      </View>
    );
  }

  return (
    <View {...rest} style={[shape, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, styles.clip]}>
        <BlurView intensity={layout.glassBlurIntensity} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: tint ?? solidFallbackColor ?? colors.glass, opacity: tint ? 0.92 : 0.8 },
          ]}
        />
        <View
          style={[StyleSheet.absoluteFill, shape, { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderGlass }]}
        />
      </View>
      {children}
    </View>
  );
}

export interface GlassGroupProps {
  spacing?: number;
  /** `glass` merges child glass controls natively on iOS 26+; `plain` is a simple row */
  appearance?: 'glass' | 'plain';
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

/** Groups sibling glass controls so native Liquid Glass merges them. */
export function GlassGroup({ spacing = 8, appearance = 'glass', style, children }: GlassGroupProps) {
  const glassMode = useGlassMode();
  if (appearance === 'glass' && glassMode === 'native') {
    return (
      <GlassContainer spacing={spacing} style={[styles.group, { gap: spacing }, style]}>
        {children}
      </GlassContainer>
    );
  }
  return <View style={[styles.group, { gap: spacing }, style]}>{children}</View>;
}

export interface GlassCircleButtonProps {
  icon: string;
  size?: 36 | 44 | 56;
  iconSize?: number;
  iconColor?: ColorTokenKey;
  onPress: () => void;
  onLongPress?: () => void;
  accessibilityLabel: string;
  tint?: string;
  disabled?: boolean;
  badge?: number;
  style?: StyleProp<ViewStyle>;
}

/** Round Liquid Glass button (toolbar actions, close). */
export function GlassCircleButton({
  icon,
  size = 44,
  iconSize,
  iconColor,
  onPress,
  onLongPress,
  accessibilityLabel,
  tint,
  disabled = false,
  badge,
  style,
}: GlassCircleButtonProps) {
  const { colors, motion } = useTheme();
  const glassMode = useGlassMode();
  const press = usePressFeedback({ disabled: disabled || glassMode === 'native' });
  const glyphSize = iconSize ?? (size >= 56 ? 22 : size <= 36 ? 15 : 17);
  const glyphColor = tint ? contrastTextForBg(tint) : undefined;

  return (
    <Animated.View style={[press.animatedStyle, disabled ? { opacity: motion.disabledOpacity } : null, style]}>
      <Pressable
        onPress={() => {
          if (disabled) return;
          impactLight();
          onPress();
        }}
        onLongPress={disabled ? undefined : onLongPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={disabled}
        hitSlop={size < 44 ? (44 - size) / 2 : 0}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
      >
        <GlassSurface
          radius={size / 2}
          interactive={!disabled}
          tint={tint}
          style={[styles.center, { width: size, height: size }]}
        >
          <Icon name={icon} size={glyphSize} weight="medium" color={iconColor ?? 'text'} rawColor={glyphColor} />
        </GlassSurface>
        {badge ? (
          <View style={[styles.badge, { backgroundColor: colors.badge }]}>
            <Text variant="caption2" color="onAccent" weight="700" tabular>
              {badge > 99 ? '99+' : String(badge)}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

export interface GlassPillProps {
  label: string;
  icon?: string;
  onPress?: () => void;
  selected?: boolean;
  tone?: 'neutral' | 'primary';
  size?: 'regular' | 'large';
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Capsule control on glass (filters, server presets, quick actions). */
export function GlassPill({
  label,
  icon,
  onPress,
  selected = false,
  tone = 'neutral',
  size = 'regular',
  disabled = false,
  accessibilityLabel,
  style,
}: GlassPillProps) {
  const { colors, radius, space, motion } = useTheme();
  const glassMode = useGlassMode();
  const press = usePressFeedback({ disabled: disabled || !onPress || glassMode === 'native' });
  const tinted = tone === 'primary' || selected;
  const height = size === 'large' ? space.hit : 36;
  const fg: ColorTokenKey = tinted ? 'onAccent' : 'text';

  const content = (
    <GlassSurface
      radius={radius.pill}
      interactive={Boolean(onPress) && !disabled}
      tint={tinted ? colors.accent : undefined}
      solidFallbackColor={tinted ? undefined : colors.pill}
      style={[styles.pill, { height, paddingHorizontal: size === 'large' ? space.md : space.sm, gap: space.xxs + 2 }]}
    >
      {icon ? <Icon name={icon} size={size === 'large' ? 17 : 15} weight="medium" color={fg} /> : null}
      <Text variant={size === 'large' ? 'subheadline' : 'footnote'} color={fg} weight="600" numberOfLines={1}>
        {label}
      </Text>
    </GlassSurface>
  );

  if (!onPress) {
    return (
      <View accessible accessibilityLabel={accessibilityLabel ?? label} style={style}>
        {content}
      </View>
    );
  }

  return (
    <Animated.View style={[press.animatedStyle, disabled ? { opacity: motion.disabledOpacity } : null, style]}>
      <Pressable
        onPress={disabled ? undefined : onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled, selected }}
      >
        {content}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  group: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
