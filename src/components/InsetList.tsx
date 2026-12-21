import React, { type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { useOnGlass } from './GlassBackdrop';
import { GlassSurface, useGlassMode } from './GlassSurface';

export interface InsetListProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Rounded grouped list. On pages it is a Liquid Glass card (blur on older
 * iOS and web); inside sheets, on Android and with Reduce Transparency it
 * stays the solid iOS inset grouped style on `--rd-bg-surface`.
 */
export function InsetList({ children, style }: InsetListProps) {
  const { colors, radius, shadows, isDark } = useTheme();
  const glassMode = useGlassMode();
  const onGlass = useOnGlass();
  const shape: ViewStyle = { borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden' };

  if (glassMode !== 'solid' && !onGlass) {
    return (
      <GlassSurface radius={radius.card} style={[{ width: '100%' }, style]}>
        {/* rows clip to the card here, so the glass itself is never masked */}
        <View style={shape}>{children}</View>
      </GlassSurface>
    );
  }

  return (
    <View
      style={[
        shape,
        {
          width: '100%',
          backgroundColor: colors.surface,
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
