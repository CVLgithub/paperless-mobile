import React, { type ReactNode } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SheetContainer, SheetHeader, ToastProvider } from '../../components';
import { useTheme } from '../../theme';

export interface ModalSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  /** pinned footer (primary action) */
  footer?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** content scrolls (default) or fills the sheet (own FlatList) */
  scroll?: boolean;
}

/**
 * In-screen sheet (pickers, filter, bulk edit) as an iOS page sheet: swipe
 * down to dismiss, own toast layer and safe area.
 */
export function ModalSheet({ visible, title, subtitle, onClose, children, footer, leading, trailing, scroll = true }: ModalSheetProps) {
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <View style={[styles.flex, { backgroundColor: colors.sheetBase }]}>
          <ToastProvider inSheet>
            <SheetContainer
              scroll={scroll}
              footer={footer}
              header={<SheetHeader title={title} subtitle={subtitle} leading={leading} trailing={trailing} onClose={onClose} />}
            >
              {children}
            </SheetContainer>
          </ToastProvider>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
