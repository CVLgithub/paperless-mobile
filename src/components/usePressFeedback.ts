import { useCallback, useMemo, useState } from 'react';
import { Animated, Platform } from 'react-native';
import { standardEasing } from '../lib/motion';
import { useTheme } from '../theme';

export type PressAnimatedStyle = { opacity: Animated.Value } | { transform: [{ scale: Animated.Value }] };

export interface PressFeedback {
  animatedStyle: PressAnimatedStyle;
  onPressIn: () => void;
  onPressOut: () => void;
}

/**
 * Scale-down press feedback for cards, pills and buttons (0.97 in 100 ms,
 * spring back). With Reduce Motion only the opacity changes.
 */
export function usePressFeedback(options?: { disabled?: boolean }): PressFeedback {
  const disabled = options?.disabled ?? false;
  const { motion, reducedMotion } = useTheme();
  const [anim] = useState(() => new Animated.Value(1));
  const useNativeDriver = Platform.OS !== 'web';

  const onPressIn = useCallback(() => {
    if (disabled) return;
    if (reducedMotion) {
      anim.setValue(motion.pressOpacity);
      return;
    }
    Animated.timing(anim, {
      toValue: motion.pressScale,
      duration: motion.pressInMs,
      easing: standardEasing,
      useNativeDriver,
    }).start();
  }, [anim, disabled, motion, reducedMotion, useNativeDriver]);

  const onPressOut = useCallback(() => {
    if (reducedMotion) {
      anim.setValue(1);
      return;
    }
    Animated.spring(anim, { toValue: 1, ...motion.releaseSpring, useNativeDriver }).start();
  }, [anim, motion, reducedMotion, useNativeDriver]);

  const animatedStyle = useMemo<PressAnimatedStyle>(
    () => (reducedMotion ? { opacity: anim } : { transform: [{ scale: anim }] }),
    [anim, reducedMotion],
  );

  return { animatedStyle, onPressIn, onPressOut };
}
