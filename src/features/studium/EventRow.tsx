import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, Text } from '../../components';
import { STUDIUM_ATTENDANCE_LABELS, type StudiumEvent } from '../../studium/types';
import { attendanceIcon, eventTitle, seriesColor } from '../../studium/utils';
import { useTheme } from '../../theme';
import { attendanceAutoLabel, eventDateLabel } from './logic';
import { openDocument, openEvent } from './navigation';
import { ColorDot, DocTypeChip, Row, StatusChip } from './ui';

/**
 * One event of the "Termine" list: title, date, status (with the quick done
 * action), attendance picker and the linked documents. Tap opens the panel.
 */
export const EventRow = memo(function EventRow({
  event,
  busy,
  onSetDone,
  onPickAttendance,
}: {
  event: StudiumEvent;
  busy: boolean;
  onSetDone: (event: StudiumEvent, done: boolean) => void;
  onPickAttendance: (event: StudiumEvent) => void;
}) {
  const { colors, space, radius, motion } = useTheme();
  const title = eventTitle(event);
  const docIds = event.documents.map((d) => d.id);
  const manual = event.attendance !== null;
  const attendanceLabel = event.attendance ? STUDIUM_ATTENDANCE_LABELS[event.attendance] : attendanceAutoLabel(event);
  const attendanceValue = event.attendance ?? event.effective_attendance;

  return (
    <Pressable
      onPress={() => openEvent(event.id)}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${eventDateLabel(event)}`}
      style={({ pressed }) => [
        {
          padding: space.sm,
          gap: space.xs,
          backgroundColor: pressed ? colors.surfaceHover : colors.surface,
          opacity: event.cancelled ? 0.75 : 1,
        },
      ]}
    >
      <View style={[styles.row, { gap: space.xs, alignItems: 'flex-start' }]}>
        <View style={styles.dot}>
          <ColorDot color={seriesColor(event.series)} />
        </View>
        <View style={styles.flex}>
          <Text variant="subheadline" weight="700" numberOfLines={2} style={event.cancelled ? styles.struck : null}>
            {title}
          </Text>
          {event.label ? (
            <Text variant="footnote" color="textSecondary" numberOfLines={1}>
              {event.summary}
            </Text>
          ) : null}
          <Text variant="footnote" color="textSecondary" tabular>
            {eventDateLabel(event)}
          </Text>
        </View>
      </View>

      <Row style={{ paddingLeft: space.md + 2 }}>
        <StatusChip status={event.status} />
        {event.status === 'gap' || event.status === 'done' ? (
          <Pressable
            onPress={() => onSetDone(event, event.status === 'gap')}
            disabled={busy}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={event.status === 'gap' ? `Als erledigt markieren: ${title}` : `Erledigt zurücknehmen: ${title}`}
            style={({ pressed }) => [
              styles.iconButton,
              {
                borderRadius: radius.pill,
                backgroundColor: pressed ? colors.pillHover : colors.pill,
                opacity: busy ? motion.disabledOpacity : 1,
              },
            ]}
          >
            <Icon name={event.status === 'gap' ? 'check' : 'restore'} size={12} color="text" weight="bold" />
          </Pressable>
        ) : null}
        <View style={styles.spacer} />
        {event.all_day ? (
          <Text variant="footnote" color="textTertiary" accessibilityLabel="Ganztägige Termine haben keine Anwesenheit">
            –
          </Text>
        ) : (
          <Pressable
            onPress={() => onPickAttendance(event)}
            disabled={busy}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Anwesenheit ${title}: ${attendanceLabel}`}
            style={({ pressed }) => [
              styles.row,
              {
                gap: 4,
                height: 26,
                paddingHorizontal: space.xs,
                borderRadius: radius.pill,
                backgroundColor: manual ? colors.accentSoft : pressed ? colors.pillHover : colors.pill,
                opacity: busy ? motion.disabledOpacity : 1,
              },
            ]}
          >
            {attendanceValue ? (
              <View style={{ opacity: manual ? 1 : 0.55 }}>
                <Icon name={attendanceIcon(attendanceValue)} size={12} color={manual ? 'accent' : 'textSecondary'} />
              </View>
            ) : null}
            <Text variant="caption1" weight="600" color={manual ? 'accent' : 'textSecondary'} numberOfLines={1}>
              {attendanceLabel}
            </Text>
            <Icon name="chevronDown" size={9} color="textTertiary" weight="semibold" />
          </Pressable>
        )}
      </Row>

      {event.documents.length > 0 ? (
        <View style={{ paddingLeft: space.md + 2, gap: space.xxs }}>
          {event.documents.map((doc) => (
            <Pressable
              key={doc.id}
              onPress={() => openDocument(doc.id, docIds)}
              hitSlop={4}
              accessibilityRole="link"
              accessibilityLabel={`Dokument ${doc.title}`}
              style={({ pressed }) => [styles.row, { gap: space.xxs + 2, opacity: pressed ? 0.6 : 1 }]}
            >
              <Icon name="document" size={12} color="accent" />
              <Text variant="footnote" color="accent" weight="600" numberOfLines={1} style={styles.shrink}>
                {doc.title}
              </Text>
              <DocTypeChip typeId={doc.document_type} isNote={doc.is_note} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { paddingTop: 5 },
  struck: { textDecorationLine: 'line-through' },
  iconButton: { width: 26, height: 22, alignItems: 'center', justifyContent: 'center' },
  spacer: { flex: 1 },
});
