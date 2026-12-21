import React, { type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { OnGlassProvider } from './GlassBackdrop';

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
 * content, optional pinned footer.
 *
 * The root view must not be flattened. react-native-screens looks for a
 * scroll view among the direct native subviews of an iOS form sheet and, if
 * it is not the first or second one, stretches it to the whole sheet at
 * (0, 0). Without a native root, flattening makes the header and every
 * scroll view in the content (e.g. a horizontal chip row) such direct
 * subviews, so the first one ended up on top of the header. The sheets use
 * fixed detents, so the layout below already gets the sheet's real size.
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

  // the sheet is glass itself: lists inside stay solid (no glass on glass)
  return (
    <OnGlassProvider value>
      <KeyboardAvoidingView collapsable={false} style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingTop: padTop, paddingHorizontal: space.md }}>{header}</View>
        <View style={styles.flex}>
          {body}
          {footer ? <View style={{ paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: bottom }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </OnGlassProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
