import React from 'react';
import { Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SymbolView, type SFSymbol, type SymbolWeight } from 'expo-symbols';
import { resolveMciName, resolveSfSymbol, useTheme, type ColorTokenKey } from '../theme';

type GlyphName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const GLYPH_MAP = MaterialCommunityIcons.glyphMap as Record<string, number>;
const FALLBACK: GlyphName = 'circle-outline';
const warned = new Set<string>();

export interface IconProps {
  /** semantic name from `src/theme/sfSymbols.ts` or a raw MaterialCommunityIcons name */
  name: string;
  size?: number;
  color?: ColorTokenKey;
  /** colour computed by theme helpers (series colours etc.) */
  rawColor?: string;
  /** filled SF variant (selected states) */
  filled?: boolean;
  weight?: SymbolWeight;
  animate?: 'bounce';
  accessibilityLabel?: string;
}

/** SF Symbol on iOS, MaterialCommunityIcons elsewhere and as fallback. */
export function Icon({
  name,
  size,
  color = 'text',
  rawColor,
  filled = false,
  weight = 'regular',
  animate,
  accessibilityLabel,
}: IconProps) {
  const { colors, layout, reducedMotion } = useTheme();
  const resolvedSize = size ?? layout.iconGlyph;
  const resolvedColor = rawColor ?? colors[color];
  const mciName = resolveMciName(name);
  const glyph: GlyphName = Object.prototype.hasOwnProperty.call(GLYPH_MAP, mciName) ? (mciName as GlyphName) : FALLBACK;
  const a11y = {
    accessible: Boolean(accessibilityLabel),
    accessibilityLabel,
    importantForAccessibility: accessibilityLabel ? ('yes' as const) : ('no' as const),
  };

  const fallback = <MaterialCommunityIcons name={glyph} size={resolvedSize} color={resolvedColor} {...a11y} />;

  if (Platform.OS === 'ios') {
    const sf = resolveSfSymbol(name, filled);
    if (sf) {
      return (
        <SymbolView
          name={{ ios: sf as SFSymbol }}
          size={resolvedSize}
          tintColor={resolvedColor}
          weight={weight}
          type="monochrome"
          animationSpec={animate === 'bounce' && !reducedMotion ? { effect: { type: 'bounce' } } : undefined}
          fallback={fallback}
          {...a11y}
        />
      );
    }
    if (__DEV__ && !warned.has(name)) {
      warned.add(name);
      console.warn(`[Icon] Kein SF Symbol für "${name}" – nutze MaterialCommunityIcons.`);
    }
  }
  return fallback;
}
