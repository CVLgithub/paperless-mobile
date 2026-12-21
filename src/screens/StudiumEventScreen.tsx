import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { describeApiError } from '../api/client';
import {
  ActionMenuButton,
  Button,
  GlassCircleButton,
  Icon,
  InsetList,
  SheetContainer,
  StatusBadge,
  Text,
  ToastProvider,
  useToast,
} from '../components';
import { ServerLevelBanner } from '../features/studium/gate';
import { GapDocumentsSection } from '../features/studium/GapDocumentsSection';
import { ATTENDANCE_OPTIONS, effectiveAttendanceLabel } from '../features/studium/logic';
import { leaveSheet, numberParam, openDocument, openSeriesEvents, openStudiumSettings } from '../features/studium/navigation';
import { Card, ColorDot, DocTypeChip, HintChip, InfoLine, InlineState, Row, StatusChip } from '../features/studium/ui';
import { useAsyncData } from '../features/studium/useAsyncData';
import { impactLight, selection } from '../lib/haptics';
import { STUDIUM_ATTENDANCE_LABELS, type StudiumAttendance, type StudiumEvent, type StudiumEventPatch } from '../studium/types';
import { activeHints, attendanceIcon, eventDate, eventTitle, formatTimeRange, formatWeekdayDate, seriesColor } from '../studium/utils';
import { useAppActions, useRevision } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTheme } from '../theme';

/**
 * Details of an event: documents, gap actions, attendance, overflow admin menu.
 * Links (documents, "Zuordnen", settings) close the sheet; changes
 * (attendance, done, cancelled) keep it open to show the result.
 */
export function StudiumEventScreen() {
  return (
    <ToastProvider inSheet>
      <EventSheet />
    </ToastProvider>
  );
}

function EventSheet() {
  const params = useLocalSearchParams<{ id?: string }>();
  const id = numberParam(params.id);
  const api = useApi();
  const toast = useToast();
  const { invalidate } = useAppActions();
  const revision = useRevision('studium');
  const { colors, space } = useTheme();
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    void revision;
    if (id === null) throw new Error('Kein Termin angegeben.');
    return api.studium.event(id);
  }, [api, id, revision]);
  const eventCache = useMemo(
    () => (id !== null ? { cacheKey: `studium:event:${id}`, staleTimeMs: 30_000, tags: ['studium'] as const } : undefined),
    [id],
  );
  const { data: event, error, loading, reload, mutate } = useAsyncData<StudiumEvent>(load, 'Der Termin konnte nicht geladen werden.', eventCache);

  const patch = async (change: StudiumEventPatch) => {
    if (!event || saving) return;
    setSaving(true);
    try {
      const updated = await api.studium.patchEvent(event.id, change);
      mutate(() => updated);
      invalidate('studium');
    } catch (err) {
      toast.showToast(describeApiError(err, 'Der Termin konnte nicht gespeichert werden.'), { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    if (router.canGoBack()) router.back();
  };

  const title = event ? eventTitle(event) : 'Termin';
  const color = event ? seriesColor(event.series) : colors.neutralSeries;

  const header = (
    <View style={[styles.row, { gap: space.xs, minHeight: space.hit, marginBottom: space.md }]}>
      <View style={styles.headerDot}>
        <ColorDot color={color} size={14} />
      </View>
      <View style={[styles.flex, { gap: 2 }]}>
        <Text
          variant="headline"
          numberOfLines={2}
          accessibilityRole="header"
          accessibilityLabel={event?.cancelled ? `${title}, ausgefallen` : title}
          style={event?.cancelled ? styles.struck : null}
        >
          {title}
        </Text>
        {event?.label ? (
          <Text variant="footnote" color="textSecondary" numberOfLines={1}>
            {event.summary}
          </Text>
        ) : null}
      </View>
      <ActivityIndicator size="small" color={colors.textSecondary} animating={loading && Boolean(event)} hidesWhenStopped />
      {event ? (
        <ActionMenuButton
          size={36}
          title={title}
          accessibilityLabel="Weitere Aktionen"
          actions={[
            {
              label: event.cancelled ? 'Ausgefallen zurücknehmen' : 'Als ausgefallen markieren',
              icon: 'cancelled',
              disabled: saving,
              onPress: () => void patch({ cancelled: !event.cancelled }),
            },
            event.series
              ? {
                  label: 'Alle Termine der Veranstaltung',
                  icon: 'list',
                  onPress: () => openSeriesEvents(event.series!.id),
                }
              : null,
            event.series
              ? {
                  label: 'Veranstaltung bearbeiten',
                  icon: 'settings',
                  onPress: () => leaveSheet(() => openStudiumSettings(event.series!.id)),
                }
              : null,
          ]}
        />
      ) : null}
      <GlassCircleButton icon="close" size={36} onPress={close} accessibilityLabel="Schließen" />
    </View>
  );

  if (!event) {
    return (
      <SheetContainer header={header}>
        <InlineState loading={loading} error={id === null ? 'Kein Termin angegeben.' : error} message="Lade Termin …" onRetry={reload} />
      </SheetContainer>
    );
  }

  const docIds = event.documents.map((d) => d.id);

  return (
    <SheetContainer header={header} contentStyle={{ gap: space.md }}>
      <ServerLevelBanner />
      {error ? <InlineState error={error} onRetry={reload} /> : null}

      <Card style={{ gap: space.xs }}>
        <Row>
          <StatusChip status={event.status} />
          {event.frozen ? <StatusBadge label="eingefroren" icon="lock" /> : null}
          {event.index_pending ? <StatusBadge label="Nachgetragener Termin" tone="accent" /> : null}
        </Row>
        <View style={[styles.divider, { backgroundColor: colors.separator, marginVertical: space.xxs }]} />
        <InfoLine label="Wann" value={`${formatWeekdayDate(eventDate(event))}, ${formatTimeRange(event)}`} />
        {event.location ? <InfoLine label="Ort" value={event.location} /> : null}
        {event.number !== null ? <InfoLine label="Nummer" value={String(event.number)} /> : null}
      </Card>

      <View style={{ gap: space.xs }}>
        <Text variant="headline">Dokumente</Text>
        {event.documents.length > 0 ? (
          <InsetList>
            {event.documents.map((doc, index) => (
              <Pressable
                key={doc.id}
                onPress={() => {
                  impactLight();
                  leaveSheet(() => openDocument(doc.id, docIds));
                }}
                accessibilityRole="link"
                accessibilityLabel={`Dokument ${doc.title}`}
                style={({ pressed }) => [
                  styles.row,
                  {
                    minHeight: 48,
                    paddingHorizontal: space.md,
                    paddingVertical: space.xs + 2,
                    gap: space.sm,
                    backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                    borderTopWidth: index > 0 ? StyleSheet.hairlineWidth : 0,
                    borderTopColor: colors.separator,
                  },
                ]}
              >
                <Icon name="document" size={17} color="accent" />
                <View style={[styles.flex, { gap: space.xxs }]}>
                  <Text variant="subheadline" weight="600" numberOfLines={2}>
                    {doc.title}
                  </Text>
                  <Row gap={space.xxs + 2}>
                    <DocTypeChip typeId={doc.document_type} isNote={doc.is_note} />
                    {doc.part ? <StatusBadge label={`Teil ${doc.part}`} /> : null}
                    {activeHints(doc).map((hint) => (
                      <HintChip key={hint} hint={hint} />
                    ))}
                  </Row>
                </View>
                <Icon name="chevronRight" size={13} color="textTertiary" weight="semibold" />
              </Pressable>
            ))}
          </InsetList>
        ) : event.status !== 'gap' && event.status !== 'done' ? (
          <Text variant="subheadline" color="textSecondary">
            {event.status === 'optional' ? 'Diese Veranstaltung erfordert kein Dokument.' : 'Keine Dokumente zugeordnet.'}
          </Text>
        ) : null}

        {event.status === 'gap' ? (
          <Card style={{ gap: space.sm }}>
            {event.series ? (
              <>
                <GapDocumentsSection key={event.id} event={event} />
                <View style={[styles.divider, { backgroundColor: colors.separator }]} />
              </>
            ) : (
              <Text variant="footnote" color="textSecondary">
                Zu diesem Termin gibt es keine Mitschrift.
              </Text>
            )}
            <Button
              label="Als erledigt markieren"
              icon="checkCircle"
              variant="secondary"
              disabled={saving}
              onPress={() => void patch({ done: true })}
            />
          </Card>
        ) : event.status === 'done' ? (
          <Card style={{ gap: space.xs }}>
            <Text variant="footnote" color="textSecondary">
              Erledigt – für diesen Termin ist kein Dokument nötig.
            </Text>
            <Button
              label="Erledigt zurücknehmen"
              icon="restore"
              variant="secondary"
              size="small"
              disabled={saving}
              onPress={() => void patch({ done: false })}
              style={styles.start}
            />
          </Card>
        ) : null}
      </View>

      {!event.all_day ? (
        <View style={{ gap: space.xs }}>
          <View style={[styles.row, { gap: space.xs }]}>
            <Text variant="headline" style={styles.flex}>
              Anwesenheit
            </Text>
            {event.attendance !== null ? (
              <Button
                label="Zurücksetzen"
                variant="plain"
                size="small"
                disabled={saving}
                onPress={() => void patch({ attendance: null })}
              />
            ) : null}
          </View>
          <Text variant="footnote" color="textSecondary">
            {effectiveAttendanceLabel(event)}
          </Text>
          <View style={[styles.grid, { gap: space.xs, marginTop: space.xxs }]}>
            {ATTENDANCE_OPTIONS.map((option) => (
              <AttendanceButton
                key={option}
                option={option}
                active={event.attendance === option}
                disabled={saving}
                onPress={() => void patch({ attendance: option })}
              />
            ))}
          </View>
        </View>
      ) : null}
    </SheetContainer>
  );
}

function AttendanceButton({
  option,
  active,
  disabled,
  onPress,
}: {
  option: StudiumAttendance;
  active: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors, radius, space, motion } = useTheme();
  const label = STUDIUM_ATTENDANCE_LABELS[option];
  return (
    <Pressable
      onPress={() => {
        selection();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.attButton,
        {
          gap: space.xs,
          paddingHorizontal: space.sm,
          borderRadius: radius.md,
          borderCurve: 'continuous',
          backgroundColor: active ? colors.accent : pressed ? colors.pillHover : colors.pill,
          opacity: disabled ? motion.disabledOpacity : 1,
        },
      ]}
    >
      <Icon name={attendanceIcon(option)} size={15} color={active ? 'onAccent' : 'text'} />
      <Text variant="subheadline" weight="600" color={active ? 'onAccent' : 'text'} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  headerDot: { width: 20, alignItems: 'center' },
  divider: { height: StyleSheet.hairlineWidth },
  struck: { textDecorationLine: 'line-through', opacity: 0.7 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  attButton: { flexDirection: 'row', alignItems: 'center', minHeight: 44, flexGrow: 1, flexBasis: '45%' },
  start: { alignSelf: 'flex-start' },
});
