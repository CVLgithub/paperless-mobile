import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon } from '../../components';
import type { StudiumEvent } from '../../studium/types';
import { attendanceIcon, seriesColor, statusIcon } from '../../studium/utils';
import { studiumTileColors, useTheme, type ColorTokenKey } from '../../theme';

/** Tile colours of an event (series colour, status variants, dashed one-off events). */
export function useTileColors(event: StudiumEvent) {
  const { isDark } = useTheme();
  return studiumTileColors(event.series ? seriesColor(event.series) : null, isDark, event.status);
}

export function statusIconColor(event: StudiumEvent): ColorTokenKey {
  if (event.status === 'documented') return 'success';
  if (event.status === 'gap') return 'warn';
  if (event.status === 'pending') return 'accent';
  return 'textSecondary';
}

/**
 * Attendance and status symbols of a tile: attendance faded when automatic,
 * in the accent colour when set by hand.
 */
export function TileIcons({ event, size = 11 }: { event: StudiumEvent; size?: number }) {
  const icon = statusIcon(event.status);
  const attendance = event.effective_attendance;
  if (!icon && !attendance) return null;
  const manual = event.attendance_source === 'manual';
  return (
    <View style={styles.icons}>
      {attendance ? (
        <View style={{ opacity: manual ? 1 : 0.45 }}>
          <Icon name={attendanceIcon(attendance)} size={size} color={manual ? 'accent' : 'textSecondary'} weight="semibold" />
        </View>
      ) : null}
      {icon ? <Icon name={icon} size={size} color={statusIconColor(event)} weight="semibold" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  icons: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 0 },
});
