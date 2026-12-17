import React from 'react';
import { Platform, View, type ViewProps } from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';

export interface KeyboardFollowingViewProps extends ViewProps {
  /**
   * Distance of the view's resting position from the bottom edge of the
   * window (usually the bottom safe area). The keyboard pushes the view up
   * only by the part of its height that exceeds this.
   */
  restingOffset: number;
}

/**
 * iOS: moves its content up with the software keyboard, frame by frame on the
 * UI thread, so a bar above the keyboard is never covered while the keyboard
 * slides in or out. A JS keyboard listener plus `LayoutAnimation` can't do
 * this: the animation starts a few frames late and Fabric runs the "keyboard"
 * curve linearly, so the keyboard overtakes the bar.
 *
 * Mount it before the field inside is focused: the native keyboard observer
 * registers asynchronously and would miss the first keyboard animation.
 */
function FollowKeyboard({ restingOffset, style, ...rest }: KeyboardFollowingViewProps) {
  const keyboard = useAnimatedKeyboard();
  const followStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.max(0, keyboard.height.get() - restingOffset) }],
  }));
  return <Animated.View {...rest} style={[style, followStyle]} />;
}

/** Android resizes the window above the keyboard, so nothing needs to move there. */
function StayInPlace({ restingOffset: _restingOffset, ...rest }: KeyboardFollowingViewProps) {
  return <View {...rest} />;
}

export const KeyboardFollowingView = Platform.OS === 'ios' ? FollowKeyboard : StayInPlace;
