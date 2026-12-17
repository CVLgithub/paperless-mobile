import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { selection } from '../lib/haptics';
import { tagChipColors, useTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export interface ChipProps {
  label: string;
  /** tag colour (hex) or omitted for the neutral pill */
  color?: string | null;
  /** coloured dot before the label (correspondent / series colour) */
  dotColor?: string | null;
  icon?: string;
  selected?: boolean;
  onPress?: () => void;
  onRemove?: () => void;
  size?: 'small' | 'regular';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** Tag / filter chip (`--rd-bg-pill`, selected = `--rd-bg-pill-active`). */
export function Chip({
  label,
  color,
  dotColor,
  icon,
  selected = false,
  onPress,
  onRemove,
  size = 'regular',
  style,
  accessibilityLabel,
}: ChipProps) {
  const { colors, radius, space } = useTheme();
  const tag = tagChipColors(color, colors);
  const background = selected ? colors.pillActive : tag.background;
  const foreground = selected ? colors.pillActiveText : tag.text;
  const height = size === 'small' ? 22 : 30;

  const body = (
    <View
      style={[
        styles.chip,
        {
          height,
          borderRadius: radius.pill,
          backgroundColor: background,
          paddingHorizontal: size === 'small' ? space.xs : space.sm,
          gap: space.xxs,
          borderColor: tag.border,
          borderWidth: color && !selected ? StyleSheet.hairlineWidth : 0,
        },
        style,
      ]}
    >
      {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
      {icon ? <Icon name={icon} size={size === 'small' ? 11 : 13} rawColor={foreground} weight="semibold" /> : null}
      <Text variant={size === 'small' ? 'caption2' : 'footnote'} rawColor={foreground} weight="500" numberOfLines={1}>
        {label}
      </Text>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${label} entfernen`}>
          <Icon name="close" size={11} rawColor={foreground} weight="bold" />
        </Pressable>
      ) : null}
    </View>
  );

  if (!onPress) return body;
  return (
    <Pressable
      onPress={() => {
        selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={6}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderCurve: 'continuous' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
