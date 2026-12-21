import React from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { Button } from './Button';
import { Icon } from './Icon';
import { Text } from './Text';

export interface EmptyStateProps {
  icon?: string;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** spinner instead of the icon */
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Centred placeholder for empty lists, errors and loading states. */
export function EmptyState({ icon = 'documents', title, message, actionLabel, onAction, loading = false, style }: EmptyStateProps) {
  const { colors, space } = useTheme();
  return (
    <View style={[styles.container, { gap: space.sm, paddingVertical: space.xxl, paddingHorizontal: space.xl }, style]}>
      {loading ? (
        <ActivityIndicator color={colors.textSecondary} />
      ) : (
        <View style={[styles.iconCircle, { backgroundColor: colors.subtle }]}>
          <Icon name={icon} size={28} color="textSecondary" />
        </View>
      )}
      <Text variant="headline" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="subheadline" color="textSecondary" align="center">
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} variant="soft" style={{ marginTop: space.xs }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center' },
  iconCircle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
});
