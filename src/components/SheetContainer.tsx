import React, { type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

export interface SheetContainerProps {
  /** usually a `SheetHeader` */
  header: ReactNode;
  children: ReactNode;
  /** content scrolls (default) or fills the sheet (lists with their own FlatList) */
  scroll?: boolean;
  /** pinned area below the content (primary button) */
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}

/**
 * Layout of a sheet route (see `sheetScreenOptions`): header, scrolling
 * content, optional pinned footer. Keeps at most two direct subviews, as
 * react-native-screens form sheets expect.
 */
export function SheetContainer({ header, children, scroll = true, footer, contentStyle }: SheetContainerProps) {
  const { space } = useTheme();
  const insets = useSafeAreaInsets();
  const padTop = Platform.OS === 'ios' ? space.lg : space.md;
  const bottom = Math.max(insets.bottom, space.md);

  const body = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[{ paddingHorizontal: space.md, paddingBottom: footer ? space.md : bottom, gap: space.lg }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, { paddingHorizontal: space.md }, contentStyle]}>{children}</View>
  );

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: padTop, paddingHorizontal: space.md }}>{header}</View>
      <View style={styles.flex}>
        {body}
        {footer ? <View style={{ paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: bottom }}>{footer}</View> : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
