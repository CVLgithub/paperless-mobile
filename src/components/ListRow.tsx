import React, { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { impactLight } from '../lib/haptics';
import { useTheme, type ColorTokenKey } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  value?: string;
  valueColor?: ColorTokenKey;
  icon?: string;
  /** background of the icon badge (hex from theme helpers or token) */
  iconColor?: string;
  /** plain icon without a badge */
  iconPlain?: boolean;
  /** custom leading view (thumbnail, colour dot) instead of the icon */
  leading?: ReactNode;
  accessory?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  selected?: boolean;
  isLast?: boolean;
  minHeight?: number;
  numberOfLines?: number;
  accessibilityLabel?: string;
}

/** Row of an `InsetList`: icon badge, title/subtitle, value, accessory, chevron. */
export function ListRow({
  title,
  subtitle,
  value,
  valueColor = 'textSecondary',
  icon,
  iconColor,
  iconPlain = false,
  leading,
  accessory,
  chevron = false,
  onPress,
  onLongPress,
  disabled = false,
  destructive = false,
  selected = false,
  isLast = false,
  minHeight,
  numberOfLines = 2,
  accessibilityLabel,
}: ListRowProps) {
  const { colors, space, layout, motion } = useTheme();
  const [pressed, setPressed] = useState(false);
  const hasLeading = Boolean(leading || icon);
  const separatorInset = hasLeading ? space.md + (leading ? layout.thumbnailSmall : layout.listIconBadge) + space.sm : space.md;

  const content = (
    <View style={{ backgroundColor: pressed ? colors.surfaceHover : selected ? colors.accentSoft : colors.transparent }}>
      <View
        style={[
          styles.row,
          {
            minHeight: minHeight ?? layout.rowMinHeight,
            paddingHorizontal: space.md,
            paddingVertical: space.xs,
            gap: space.sm,
            opacity: disabled ? motion.disabledOpacity : 1,
          },
        ]}
      >
        {leading ??
          (icon ? (
            iconPlain ? (
              <View style={[styles.center, { width: layout.listIconBadge }]}>
                <Icon name={icon} size={layout.listIconGlyph + 2} color={destructive ? 'danger' : 'accent'} />
              </View>
            ) : (
              <View
                style={[
                  styles.center,
                  {
                    width: layout.listIconBadge,
                    height: layout.listIconBadge,
                    borderRadius: layout.listIconBadgeRadius,
                    borderCurve: 'continuous',
                    backgroundColor: iconColor ?? (destructive ? colors.danger : colors.accent),
                  },
                ]}
              >
                <Icon name={icon} size={layout.listIconGlyph} weight="medium" color="onAccent" />
              </View>
            )
          ) : null)}
        <View style={[styles.textCol, { gap: layout.textStackGap }]}>
          <Text variant="body" color={destructive ? 'danger' : 'text'} numberOfLines={numberOfLines}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="footnote" color="textSecondary" numberOfLines={numberOfLines}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {value !== undefined ? (
          <Text variant="subheadline" color={valueColor} tabular numberOfLines={1} style={styles.value}>
            {value}
          </Text>
        ) : null}
        {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
        {chevron ? <Icon name="chevronRight" size={layout.chevronIcon} weight="semibold" color="textTertiary" /> : null}
      </View>
      {!isLast ? (
        <View style={[styles.separator, { marginLeft: separatorInset, backgroundColor: colors.separator }]} />
      ) : null}
    </View>
  );

  if (!onPress && !onLongPress) return content;
  return (
    <Pressable
      onPress={
        onPress
          ? () => {
              if (disabled) return;
              impactLight();
              onPress();
            }
          : undefined
      }
      onLongPress={onLongPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      accessibilityLabel={accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(', ')}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  textCol: { flex: 1, minWidth: 0 },
  value: { flexShrink: 0, maxWidth: '45%' },
  accessory: { flexShrink: 0 },
  separator: { height: StyleSheet.hairlineWidth },
});
