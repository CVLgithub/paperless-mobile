import React, { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { GlassGroup } from './GlassSurface';
import { Text } from './Text';

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Large title with optional subtitle and trailing glass controls. */
export function ScreenHeader({ title, subtitle, trailing, style }: ScreenHeaderProps) {
  const { space, layout } = useTheme();
  return (
    <View style={[styles.row, { gap: space.xs }, style]}>
      <View style={[styles.titleCol, { gap: layout.textStackGap }]}>
        <Text variant="largeTitle" accessibilityRole="header" numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="subheadline" color="textSecondary" tabular>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? (
        <GlassGroup spacing={space.xs} style={styles.trailing}>
          {trailing}
        </GlassGroup>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' },
  titleCol: { flex: 1, minWidth: 0 },
  trailing: { flexShrink: 0 },
});
