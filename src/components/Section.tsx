import React, { type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { Text } from './Text';

export interface SectionProps {
  title?: string;
  /** small text under the content (iOS footer) */
  footer?: string;
  actionLabel?: string;
  onActionPress?: () => void;
  /** `grouped`: uppercase footnote header above an InsetList; `page`: title3 header */
  variant?: 'grouped' | 'page';
  trailing?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Section({
  title,
  footer,
  actionLabel,
  onActionPress,
  variant = 'grouped',
  trailing,
  children,
  style,
}: SectionProps) {
  const { space } = useTheme();
  const grouped = variant === 'grouped';
  return (
    <View style={[{ gap: grouped ? space.xs : space.sm }, style]}>
      {title || actionLabel || trailing ? (
        <View style={[styles.header, { paddingHorizontal: grouped ? space.md : 0 }]}>
          {title ? (
            <Text
              variant={grouped ? 'footnote' : 'title3'}
              color={grouped ? 'textSecondary' : 'text'}
              weight={grouped ? '500' : '700'}
              accessibilityRole="header"
              style={grouped ? styles.upper : null}
              numberOfLines={1}
            >
              {grouped ? title.toUpperCase() : title}
            </Text>
          ) : (
            <View />
          )}
          {trailing}
          {actionLabel && onActionPress ? (
            <Pressable onPress={onActionPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={actionLabel}>
              <Text variant={grouped ? 'footnote' : 'subheadline'} color="accent" weight="600">
                {actionLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {children}
      {footer ? (
        <Text variant="footnote" color="textSecondary" style={{ paddingHorizontal: space.md }}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 },
  upper: { letterSpacing: 0.4 },
});
