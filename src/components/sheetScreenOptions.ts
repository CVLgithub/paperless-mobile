import { Platform } from 'react-native';
import type { NativeStackNavigationOptions } from 'expo-router';
import type { ColorTokens } from '../theme';
import { HAS_NATIVE_GLASS } from './GlassSurface';

export type SheetDetents = NativeStackNavigationOptions['sheetAllowedDetents'];

/**
 * Stack options for sheet routes (upload, merge, settings ...): the system
 * sheet with grabber, swipe to dismiss and keyboard avoidance. With iOS 26
 * Liquid Glass the content stays transparent so the sheet is real glass;
 * otherwise it gets an opaque surface and its own corners. On the web the
 * route is a transparent modal.
 *
 * `detents`: `'fitToContents'` (default) or fractions like `[0.6, 1]` for
 * long, scrolling sheets.
 */
export function sheetScreenOptions(
  colors: ColorTokens,
  cornerRadius: number,
  detents: SheetDetents = 'fitToContents',
): NativeStackNavigationOptions {
  if (Platform.OS === 'web') {
    return {
      presentation: 'transparentModal',
      animation: 'fade',
      headerShown: false,
      contentStyle: { backgroundColor: colors.transparent },
    };
  }
  return {
    presentation: 'formSheet',
    headerShown: false,
    sheetAllowedDetents: detents,
    sheetGrabberVisible: true,
    ...(HAS_NATIVE_GLASS ? null : { sheetCornerRadius: cornerRadius }),
    contentStyle: { backgroundColor: HAS_NATIVE_GLASS ? colors.transparent : colors.sheetBase },
  };
}

/** Full-screen modal (document viewer, login). */
export function modalScreenOptions(colors: ColorTokens): NativeStackNavigationOptions {
  return {
    presentation: Platform.OS === 'ios' ? 'fullScreenModal' : 'modal',
    headerShown: false,
    contentStyle: { backgroundColor: colors.canvas },
  };
}

/** Stack inside a tab: own headers (ScreenContainer), canvas background. */
export function tabStackScreenOptions(colors: ColorTokens): NativeStackNavigationOptions {
  return {
    headerShown: false,
    contentStyle: { backgroundColor: colors.canvas },
  };
}

/**
 * Pushed full-screen page of the root stack (Papierkorb, Aufgaben,
 * Einstellungen ...): own header with back button, swipe back.
 */
export function pageScreenOptions(colors: ColorTokens): NativeStackNavigationOptions {
  return {
    presentation: 'card',
    headerShown: false,
    gestureEnabled: true,
    contentStyle: { backgroundColor: colors.canvas },
  };
}
