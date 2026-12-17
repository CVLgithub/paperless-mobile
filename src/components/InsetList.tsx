import React, { type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';

export interface InsetListProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Rounded grouped list (iOS inset grouped style on `--rd-bg-surface`). */
export function InsetList({ children, style }: InsetListProps) {
  const { colors, radius, shadows, isDark } = useTheme();
  return (
    <View
      style={[
        {
          width: '100%',
          backgroundColor: colors.surface,
          borderRadius: radius.card,
          borderCurve: 'continuous',
          overflow: 'hidden',
          borderWidth: isDark ? 0 : 0.5,
          borderColor: colors.borderSubtle,
        },
        isDark ? null : { ...shadows.card, shadowOpacity: shadows.card.shadowOpacity * 0.6 },
        style,
      ]}
    >
      {children}
    </View>
  );
}
