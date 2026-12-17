import React, { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Appearance, Platform, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import { setHapticsGlobalEnabled } from '../lib/haptics';
import { useReducedMotion } from '../lib/motion';
import { ThemeContext, type ThemeContextValue } from './context';
import {
  colors,
  layout,
  motion,
  radius,
  shadows,
  space,
  typography,
  type ResolvedThemeMode,
  type ThemeModePreference,
} from './tokens';

const STORAGE_PREFERENCE_KEY = 'paperless:theme-preference';
const STORAGE_HAPTICS_KEY = 'paperless:haptics-enabled';

function isThemePreference(value: string | null): value is ThemeModePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

function useReduceTransparencySetting(): boolean {
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    if (typeof AccessibilityInfo.isReduceTransparencyEnabled !== 'function') return;
    let mounted = true;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (mounted) setReduceTransparency(Boolean(enabled));
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceTransparencyChanged', (enabled) => {
      if (mounted) setReduceTransparency(Boolean(enabled));
    });
    return () => {
      mounted = false;
      subscription?.remove();
    };
  }, []);

  return reduceTransparency;
}

export interface ThemeProviderProps {
  children: ReactNode;
}

/** Light/dark palette of the Paperless Redesign, user preference persisted. */
export function ThemeProvider({ children }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const reducedMotion = useReducedMotion();
  const reduceTransparency = useReduceTransparencySetting();
  const [preference, setPreferenceState] = useState<ThemeModePreference>('system');
  const [hapticsEnabled, setHapticsEnabledState] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [storedPref, storedHaptics] = await Promise.all([
          AsyncStorage.getItem(STORAGE_PREFERENCE_KEY),
          AsyncStorage.getItem(STORAGE_HAPTICS_KEY),
        ]);
        if (!mounted) return;
        if (isThemePreference(storedPref)) setPreferenceState(storedPref);
        if (storedHaptics === 'true' || storedHaptics === 'false') {
          const enabled = storedHaptics === 'true';
          setHapticsEnabledState(enabled);
          setHapticsGlobalEnabled(enabled);
        }
      } catch {
        // storage unavailable: keep defaults
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const setPreference = useCallback((next: ThemeModePreference) => {
    setPreferenceState(next);
    void AsyncStorage.setItem(STORAGE_PREFERENCE_KEY, next).catch(() => {});
  }, []);

  const setHapticsEnabled = useCallback((enabled: boolean) => {
    setHapticsEnabledState(enabled);
    setHapticsGlobalEnabled(enabled);
    void AsyncStorage.setItem(STORAGE_HAPTICS_KEY, enabled ? 'true' : 'false').catch(() => {});
  }, []);

  const mode: ResolvedThemeMode =
    preference === 'light' || preference === 'dark' ? preference : systemScheme === 'dark' ? 'dark' : 'light';

  useEffect(() => {
    if (Platform.OS === 'web' || typeof Appearance.setColorScheme !== 'function') return;
    try {
      Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
    } catch {
      // not supported here
    }
  }, [preference]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors[mode].canvas).catch(() => {});
  }, [mode]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      preference,
      setPreference,
      isDark: mode === 'dark',
      colors: colors[mode],
      typography,
      space,
      radius,
      layout,
      motion,
      shadows: shadows[mode],
      reducedMotion,
      reduceTransparency,
      hapticsEnabled,
      setHapticsEnabled,
    }),
    [mode, preference, setPreference, reducedMotion, reduceTransparency, hapticsEnabled, setHapticsEnabled],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
