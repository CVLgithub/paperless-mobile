import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { notifyWarning } from '../lib/haptics';
import { useTheme } from '../theme';
import { Button } from './Button';
import { GlassSurface } from './GlassSurface';
import { Text } from './Text';

export interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** may return a promise: the button shows a spinner until it settles */
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Centred confirmation card on glass (for multi-line explanations; simple
 * yes/no questions can use `Alert.alert`).
 */
export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Bestätigen',
  cancelLabel = 'Abbrechen',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { colors, radius, space } = useTheme();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible && destructive) notifyWarning();
  }, [visible, destructive]);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <Pressable style={[styles.scrim, { backgroundColor: colors.scrim }]} onPress={busy ? undefined : onCancel} accessibilityLabel={cancelLabel}>
        <Pressable onPress={() => {}} style={styles.cardWrap}>
          <GlassSurface radius={radius.xl} solidFallbackColor={colors.surface} style={{ padding: space.lg, gap: space.sm }}>
            <Text variant="headline" align="center" accessibilityRole="header">
              {title}
            </Text>
            {message ? (
              <Text variant="subheadline" color="textSecondary" align="center">
                {message}
              </Text>
            ) : null}
            <View style={[styles.actions, { gap: space.xs, marginTop: space.xs }]}>
              <Button label={cancelLabel} variant="secondary" onPress={onCancel} disabled={busy} style={styles.flex} />
              <Button
                label={confirmLabel}
                variant={destructive ? 'destructive' : 'primary'}
                onPress={() => void confirm()}
                loading={busy}
                style={styles.flex}
              />
            </View>
          </GlassSurface>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  cardWrap: { width: '100%', maxWidth: 380 },
  actions: { flexDirection: 'row' },
  flex: { flex: 1 },
});
