import React, { type ReactNode } from 'react';
import { Text as RNText, type AccessibilityRole, type StyleProp, type TextStyle } from 'react-native';
import { useTheme, type ColorTokenKey, type TypographyVariant } from '../theme';

export interface TextProps {
  children?: ReactNode;
  variant?: TypographyVariant;
  color?: ColorTokenKey;
  /** colour computed by theme helpers */
  rawColor?: string;
  weight?: TextStyle['fontWeight'];
  tabular?: boolean;
  align?: 'left' | 'center' | 'right';
  numberOfLines?: number;
  ellipsizeMode?: 'head' | 'middle' | 'tail' | 'clip';
  selectable?: boolean;
  style?: StyleProp<TextStyle>;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  onPress?: () => void;
}

/** Text with the app's type scale and semantic colours (Dynamic Type on). */
export function Text({
  children,
  variant = 'body',
  color = 'text',
  rawColor,
  weight,
  tabular = false,
  align,
  numberOfLines,
  ellipsizeMode,
  selectable,
  style,
  accessibilityRole,
  accessibilityLabel,
  onPress,
}: TextProps) {
  const { typography, colors } = useTheme();
  const resolved: TextStyle = {
    ...typography[variant],
    color: rawColor ?? colors[color],
    ...(weight ? { fontWeight: weight } : null),
    ...(tabular ? { fontVariant: ['tabular-nums'] } : null),
    ...(align ? { textAlign: align } : null),
  };
  return (
    <RNText
      allowFontScaling
      maxFontSizeMultiplier={1.6}
      numberOfLines={numberOfLines}
      ellipsizeMode={ellipsizeMode}
      selectable={selectable}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[resolved, style]}
    >
      {children}
    </RNText>
  );
}
