import { createContext, useContext } from 'react';
import {
  colors,
  layout,
  motion,
  radius,
  shadows,
  space,
  typography,
  type ColorTokens,
  type ResolvedThemeMode,
  type ShadowStyle,
  type ThemeModePreference,
} from './tokens';

export interface ThemeContextValue {
  mode: ResolvedThemeMode;
  preference: ThemeModePreference;
  setPreference: (pref: ThemeModePreference) => void;
  isDark: boolean;
  colors: ColorTokens;
  typography: typeof typography;
  space: typeof space;
  radius: typeof radius;
  layout: typeof layout;
  motion: typeof motion;
  shadows: Record<'card' | 'floating' | 'paper', ShadowStyle>;
  reducedMotion: boolean;
  reduceTransparency: boolean;
  hapticsEnabled: boolean;
  setHapticsEnabled: (enabled: boolean) => void;
}

const defaultTheme: ThemeContextValue = {
  mode: 'light',
  preference: 'system',
  setPreference: () => {},
  isDark: false,
  colors: colors.light,
  typography,
  space,
  radius,
  layout,
  motion,
  shadows: shadows.light,
  reducedMotion: false,
  reduceTransparency: false,
  hapticsEnabled: true,
  setHapticsEnabled: () => {},
};

export const ThemeContext = createContext<ThemeContextValue>(defaultTheme);

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
