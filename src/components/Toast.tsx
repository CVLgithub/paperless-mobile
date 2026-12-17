import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { notifyError, notifySuccess } from '../lib/haptics';
import { standardEasing } from '../lib/motion';
import { useTheme, type ColorTokenKey } from '../theme';
import { GlassSurface } from './GlassSurface';
import { Icon } from './Icon';
import { Text } from './Text';

export type ToastTone = 'default' | 'success' | 'warning' | 'error';

export interface ToastOptions {
  icon?: string;
  tone?: ToastTone;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ToastContextValue {
  showToast: (message: string, options?: ToastOptions) => void;
  hideToast: () => void;
}

interface ToastState extends ToastOptions {
  id: number;
  message: string;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {}, hideToast: () => {} });

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

const DEFAULT_DURATION_MS = 3200;

export interface ToastProviderProps {
  children: ReactNode;
  /**
   * For routes presented as native sheets: they lie above the root view, so
   * the root toast would be hidden behind them. Sheet routes wrap their
   * content in their own provider.
   */
  inSheet?: boolean;
}

/** Glass toast capsule at the top of the screen. */
export function ToastProvider({ children, inSheet = false }: ToastProviderProps) {
  const { space, radius, layout, motion, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counter = useRef(0);
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(-8));
  const useNativeDriver = Platform.OS !== 'web';

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const hideToast = useCallback(() => {
    clearTimer();
    if (reducedMotion) {
      setToast(null);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: motion.fast, easing: standardEasing, useNativeDriver }),
      Animated.timing(translateY, { toValue: -8, duration: motion.fast, easing: standardEasing, useNativeDriver }),
    ]).start(({ finished }) => {
      if (finished) setToast(null);
    });
  }, [clearTimer, motion.fast, opacity, reducedMotion, translateY, useNativeDriver]);

  const showToast = useCallback(
    (message: string, options: ToastOptions = {}) => {
      clearTimer();
      counter.current += 1;
      setToast({ id: counter.current, message, ...options });
      if (options.tone === 'success') notifySuccess();
      if (options.tone === 'error') notifyError();
      if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(message);
      if (reducedMotion) {
        opacity.setValue(1);
        translateY.setValue(0);
      } else {
        opacity.setValue(0);
        translateY.setValue(-8);
        Animated.parallel([
          Animated.timing(opacity, { toValue: 1, duration: motion.fast, easing: standardEasing, useNativeDriver }),
          Animated.timing(translateY, { toValue: 0, duration: motion.fast, easing: standardEasing, useNativeDriver }),
        ]).start();
      }
      const duration = options.durationMs ?? (options.actionLabel ? 6000 : DEFAULT_DURATION_MS);
      timer.current = setTimeout(hideToast, duration);
    },
    [clearTimer, hideToast, motion.fast, opacity, reducedMotion, translateY, useNativeDriver],
  );

  useEffect(() => clearTimer, [clearTimer]);

  const value = useMemo(() => ({ showToast, hideToast }), [showToast, hideToast]);

  const iconColor: ColorTokenKey =
    toast?.tone === 'error' ? 'danger' : toast?.tone === 'warning' ? 'warn' : toast?.tone === 'success' ? 'success' : 'accent';
  const icon =
    toast?.icon ??
    (toast?.tone === 'error' ? 'error' : toast?.tone === 'warning' ? 'warning' : toast?.tone === 'success' ? 'success' : undefined);

  return (
    <ToastContext.Provider value={value}>
      <View style={styles.root}>
        {children}
        {toast ? (
          <View
            pointerEvents="box-none"
            style={[styles.container, { top: inSheet ? space.lg : insets.top + space.xs, paddingHorizontal: space.md }]}
          >
            <Animated.View
              style={[styles.wrapper, { maxWidth: layout.toastMaxWidth, opacity, transform: reducedMotion ? [] : [{ translateY }] }]}
            >
              <Pressable onPress={hideToast} accessibilityRole="alert" accessibilityLabel={toast.message}>
                <GlassSurface
                  radius={radius.pill}
                  interactive
                  style={[styles.capsule, { minHeight: space.hit, paddingHorizontal: space.md, paddingVertical: space.xs, gap: space.xs }]}
                >
                  {icon ? <Icon name={icon} size={18} weight="semibold" color={iconColor} /> : null}
                  <Text variant="subheadline" weight="500" numberOfLines={3} style={styles.message}>
                    {toast.message}
                  </Text>
                  {toast.actionLabel && toast.onAction ? (
                    <Pressable
                      onPress={() => {
                        toast.onAction?.();
                        hideToast();
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                    >
                      <Text variant="subheadline" color="accent" weight="700">
                        {toast.actionLabel}
                      </Text>
                    </Pressable>
                  ) : null}
                </GlassSurface>
              </Pressable>
            </Animated.View>
          </View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  container: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000 },
  wrapper: { width: '100%' },
  capsule: { flexDirection: 'row', alignItems: 'center' },
  message: { flex: 1 },
});
