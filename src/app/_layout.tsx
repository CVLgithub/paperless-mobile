import React, { useEffect, useMemo } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ErrorBoundary, ToastProvider, modalScreenOptions, pageScreenOptions, sheetScreenOptions } from '../components';
import { AppStateProvider } from '../state/AppStateContext';
import { AuthProvider, useAuth } from '../state/AuthContext';
import { TaxonomyProvider } from '../state/TaxonomyContext';
import { ThemeProvider, useTheme } from '../theme';

/** Deep links straight to a detail route keep the tab navigator underneath. */
export const unstable_settings = { anchor: '(tabs)' };

/**
 * Root stack. Routes are guarded with `Stack.Protected`: signed out only
 * `login` exists (every other URL redirects there), signed in `login` is gone
 * and the app starts at the tabs.
 *
 * Route files under `src/app` are thin re-exports of `src/screens/*`; edit the
 * screen, not this layout.
 */
function RootNavigator() {
  const { colors, isDark, radius } = useTheme();
  const { status } = useAuth();
  const signedIn = status === 'signedIn';

  useEffect(() => {
    // German UI: screen-reader voice and hyphenation in the browser.
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.lang = 'de';
    }
  }, []);

  // Native headers, menus and context menus take light/dark from the navigation theme.
  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: isDark,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.canvas,
        card: colors.canvas,
        text: colors.text,
        border: colors.separator,
        notification: colors.badge,
      },
    };
  }, [isDark, colors]);

  if (status === 'loading') {
    return (
      <View style={[styles.loading, { backgroundColor: colors.canvas }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const tallSheet = sheetScreenOptions(colors, radius.sheet, [0.6, 1]);
  const fullSheet = sheetScreenOptions(colors, radius.sheet, [1]);
  const page = pageScreenOptions(colors);

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="dokument/[id]" options={page} />
          <Stack.Screen name="upload" options={tallSheet} dangerouslySingular />
          <Stack.Screen name="merge" options={tallSheet} dangerouslySingular />
          <Stack.Screen name="version-inbox" options={page} dangerouslySingular />
          <Stack.Screen name="studium-event/[id]" options={tallSheet} />
          <Stack.Screen name="studium-assign" options={fullSheet} dangerouslySingular />
          <Stack.Screen name="studium-settings" options={page} dangerouslySingular />
          <Stack.Screen name="stammdaten/[kind]" options={page} />
          <Stack.Screen name="papierkorb" options={page} dangerouslySingular />
          <Stack.Screen name="aufgaben" options={tallSheet} dangerouslySingular />
          <Stack.Screen name="einstellungen" options={page} dangerouslySingular />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" options={{ ...modalScreenOptions(colors), presentation: 'card', animation: 'fade', gestureEnabled: false }} />
        </Stack.Protected>
      </Stack>
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ErrorBoundary>
            <ToastProvider>
              <AuthProvider>
                <TaxonomyProvider>
                  <AppStateProvider>
                    <RootNavigator />
                  </AppStateProvider>
                </TaxonomyProvider>
              </AuthProvider>
            </ToastProvider>
          </ErrorBoundary>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
