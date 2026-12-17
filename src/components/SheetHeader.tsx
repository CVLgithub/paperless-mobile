import React, { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';
import { GlassCircleButton, GlassGroup } from './GlassSurface';
import { Text } from './Text';

export interface SheetHeaderProps {
  title: string;
  subtitle?: string;
  /** leading control, e.g. "Abbrechen" or a back button */
  leading?: ReactNode;
  /** extra trailing controls before the close button */
  trailing?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
}

/** Centred sheet title with symmetric glass controls (the title stays centred). */
export function SheetHeader({ title, subtitle, leading, trailing, onClose, closeLabel = 'Schließen' }: SheetHeaderProps) {
  const { space, layout } = useTheme();
  const [leadingWidth, setLeadingWidth] = useState(0);
  const [trailingWidth, setTrailingWidth] = useState(0);
  const side = Math.max(leadingWidth, trailingWidth, 44);
  const hasTrailing = Boolean(trailing || onClose);

  return (
    <View style={[styles.row, { gap: space.sm, minHeight: space.hit, marginBottom: space.md }]}>
      <View style={[styles.side, styles.start, { width: side }]}>
        <View onLayout={(e) => setLeadingWidth(Math.ceil(e.nativeEvent.layout.width))}>{leading}</View>
      </View>
      <View style={[styles.title, { gap: layout.textStackGap }]}>
        <Text variant="headline" align="center" numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" color="textSecondary" align="center" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={[styles.side, styles.end, { width: side }]}>
        {hasTrailing ? (
          <View onLayout={(e) => setTrailingWidth(Math.ceil(e.nativeEvent.layout.width))}>
            <GlassGroup spacing={space.xs}>
              {trailing}
              {onClose ? <GlassCircleButton icon="close" onPress={onClose} accessibilityLabel={closeLabel} /> : null}
            </GlassGroup>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  side: { flexShrink: 0, flexDirection: 'row' },
  start: { justifyContent: 'flex-start' },
  end: { justifyContent: 'flex-end' },
  title: { flex: 1, minWidth: 0, alignItems: 'center' },
});
