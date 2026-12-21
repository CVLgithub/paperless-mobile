import React, { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '../../../components';
import { useTheme } from '../../../theme';

export interface PdfPageIndicatorProps {
  page: number;
  pages: number;
  /** changes on every scroll report: shows the badge again */
  tick: number;
  style?: StyleProp<ViewStyle>;
}

/** "3 / 12" badge that shows while the pages move and fades out after a moment. */
export function PdfPageIndicator({ page, pages, tick, style }: PdfPageIndicatorProps) {
  const { colors, space, radius } = useTheme();
  const [opacity] = useState(() => new Animated.Value(0));
  const useNativeDriver = Platform.OS !== 'web';

  useEffect(() => {
    if (tick === 0) return;
    Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 450, useNativeDriver }).start();
    }, 1300);
    return () => clearTimeout(timer);
  }, [tick, opacity, useNativeDriver]);

  if (pages < 2 || page < 1) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.badge,
        { opacity, backgroundColor: colors.pageBadge, borderRadius: radius.pill, paddingHorizontal: space.xs + 2 },
        style,
      ]}
    >
      <Text variant="caption1" rawColor={colors.pageBadgeText} weight="600" tabular>
        {`${page} / ${pages}`}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', height: 26, alignItems: 'center', justifyContent: 'center' },
});
