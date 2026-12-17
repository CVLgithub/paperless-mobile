import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { ActionMenu, type ActionMenuOptions } from './ActionMenu';
import { GlassSurface } from './GlassSurface';
import { Icon } from './Icon';
import { Text } from './Text';

export interface DropdownButtonProps extends ActionMenuOptions {
  /** the current choice, shown in the button */
  label: string;
  /**
   * Every label the button can show. It is as wide as the longest of them,
   * so it keeps its width when the choice changes (also with Dynamic Type).
   */
  sizingLabels?: readonly string[];
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Glass capsule with the current choice and ⌃⌄ that opens an `ActionMenu`,
 * like an iOS pop-up button (e.g. the view of a document). The menu may list
 * other actions under the choices.
 */
export function DropdownButton({ label, sizingLabels = [], title, message, actions, accessibilityLabel, accessibilityHint, style }: DropdownButtonProps) {
  const { radius, space } = useTheme();
  return (
    <ActionMenu actions={actions} title={title} message={message} style={style}>
      <View accessible accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityHint={accessibilityHint}>
        <GlassSurface radius={radius.pill} interactive style={[styles.pill, { paddingLeft: space.sm, paddingRight: space.sm - 2, gap: space.xxs + 2 }]}>
          {/* the column is as wide as its widest label; the hidden ones have no height */}
          <View style={styles.labels}>
            <Text variant="footnote" weight="600" numberOfLines={1}>
              {label}
            </Text>
            {sizingLabels.map((sizing) => (
              <View key={sizing} style={styles.sizer} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text variant="footnote" weight="600" numberOfLines={1}>
                  {sizing}
                </Text>
              </View>
            ))}
          </View>
          <Icon name="selector" size={11} weight="semibold" color="textSecondary" />
        </GlassSurface>
      </View>
    </ActionMenu>
  );
}

const styles = StyleSheet.create({
  pill: { height: 36, flexDirection: 'row', alignItems: 'center' },
  labels: { flexShrink: 1 },
  sizer: { height: 0, overflow: 'hidden' },
});
