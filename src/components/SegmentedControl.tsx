import React, { type ComponentType } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import NativeSegmentedControlBase, {
  type SegmentedControlProps as NativeSegmentedControlProps,
} from '@react-native-segmented-control/segmented-control';
import { selection } from '../lib/haptics';
import { useTheme } from '../theme';
import { Text } from './Text';

// The package's class typings do not satisfy JSX checks; treat it as a component.
const NativeSegmentedControl = NativeSegmentedControlBase as unknown as ComponentType<NativeSegmentedControlProps>;

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string = string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}

/** Native UISegmentedControl on iOS, Redesign-style segmented pill elsewhere. */
export function SegmentedControl<T extends string = string>({ options, value, onChange, style }: SegmentedControlProps<T>) {
  const { colors, radius, space, isDark, shadows } = useTheme();

  if (Platform.OS === 'ios') {
    const selectedIndex = options.findIndex((option) => option.value === value);
    return (
      <NativeSegmentedControl
        values={options.map((option) => option.label)}
        selectedIndex={selectedIndex >= 0 ? selectedIndex : undefined}
        appearance={isDark ? 'dark' : 'light'}
        onChange={(event) => {
          const next = options[event.nativeEvent.selectedSegmentIndex];
          if (!next || next.value === value) return;
          selection();
          onChange(next.value);
        }}
        style={[styles.native, style]}
      />
    );
  }

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.track, { backgroundColor: colors.segmented, borderRadius: radius.sm, padding: 2 }, style]}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (active) return;
              selection();
              onChange(option.value);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[
              styles.segment,
              { borderRadius: radius.sm - 2, minHeight: 30, paddingHorizontal: space.xs },
              active ? [{ backgroundColor: colors.segmentedActive }, shadows.card] : null,
            ]}
          >
            <Text variant="footnote" weight={active ? '600' : '500'} color={active ? 'text' : 'textSecondary'} numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  native: { height: 32 },
  track: { flexDirection: 'row' },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
