import React, { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type StyleProp, type TextInputInstance, type TextInputProps, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor' | 'secureTextEntry'> {
  label?: string;
  icon?: string;
  /** password field with show/hide toggle */
  secure?: boolean;
  /** small hint or error under the field */
  hint?: string;
  error?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Labelled text input on the Redesign surface (forms, login). */
export const TextField = forwardRef<TextInputInstance, TextFieldProps>(function TextField(
  { label, icon, secure = false, hint, error = false, style, editable = true, onFocus, onBlur, ...input },
  ref,
) {
  const { colors, typography, space, radius, layout, motion } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.accent : colors.borderMedium;

  return (
    <View style={[{ gap: space.xxs + 2 }, style]}>
      {label ? (
        <Text variant="footnote" color="textSecondary" weight="600">
          {label}
        </Text>
      ) : null}
      <View
        style={[
          styles.field,
          {
            minHeight: layout.fieldHeight,
            borderRadius: radius.md,
            borderColor,
            backgroundColor: colors.surface,
            paddingHorizontal: space.sm + 2,
            gap: space.xs,
            opacity: editable ? 1 : motion.disabledOpacity,
          },
        ]}
      >
        {icon ? <Icon name={icon} size={17} color={focused ? 'accent' : 'textTertiary'} /> : null}
        <TextInput
          ref={ref}
          {...input}
          editable={editable}
          secureTextEntry={secure && !revealed}
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.accent}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, typography.body, { color: colors.text }]}
        />
        {secure ? (
          <Pressable
            onPress={() => setRevealed((value) => !value)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Passwort verbergen' : 'Passwort anzeigen'}
          >
            <Icon name={revealed ? 'eyeSlash' : 'eye'} size={17} color="textTertiary" />
          </Pressable>
        ) : null}
      </View>
      {hint ? (
        <Text variant="footnote" color={error ? 'danger' : 'textTertiary'}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth * 2 },
  input: { flex: 1, paddingVertical: 12 },
});
