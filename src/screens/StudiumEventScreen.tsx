import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { describeApiError } from '../api/client';
import {
  Button,
  GlassCircleButton,
  Icon,
  SheetContainer,
  StatusBadge,
  Text,
  ToastProvider,
  useToast,
} from '../components';
import { ServerLevelBanner } from '../features/studium/gate';
import { GapDocumentsSection } from '../features/studium/GapDocumentsSection';
import { ATTENDANCE_OPTIONS, effectiveAttendanceLabel } from '../features/studium/logic';
import { numberParam, openDocument, openSeriesEvents, openStudiumSettings } from '../features/studium/navigation';
import { Card, ColorDot, DocTypeChip, HintChip, InfoLine, InlineState, LinkText, Row, StatusChip } from '../features/studium/ui';
import { useAsyncData } from '../features/studium/useAsyncData';
import { selection } from '../lib/haptics';
import { STUDIUM_ATTENDANCE_LABELS, type StudiumAttendance, type StudiumEvent, type StudiumEventPatch } from '../studium/types';
import { activeHints, attendanceIcon, eventDate, eventTitle, formatTimeRange, formatWeekdayDate, seriesColor } from '../studium/utils';
import { useAppActions, useRevision } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTheme } from '../theme';

/** Details of an event: documents, gap actions, attendance, "Ausgefallen". */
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
    <View style={[styles.row, { gap: space.sm, minHeight: space.hit, marginBottom: space.md }]}>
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
      {loading && event ? <ActivityIndicator size="small" color={colors.textSecondary} /> : null}
      <GlassCircleButton icon="close" onPress={close} accessibilityLabel="Schließen" />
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
    <SheetContainer header={header}>
      <ServerLevelBanner />
      {error ? <InlineState error={error} onRetry={reload} /> : null}

      <Row>
        <StatusChip status={event.status} />
        {event.frozen ? <StatusBadge label="eingefroren" icon="lock" /> : null}
        {event.index_pending ? <StatusBadge label="Nachgetragener Termin" tone="accent" /> : null}
      </Row>

      <Card>
        <InfoLine label="Wann" value={`${formatWeekdayDate(eventDate(event))}, ${formatTimeRange(event)}`} />
        {event.location ? <InfoLine label="Ort" value={event.location} /> : null}
        {event.number !== null ? <InfoLine label="Nummer" value={String(event.number)} /> : null}
      </Card>

      <View style={{ gap: space.sm }}>
        <Text variant="headline">Dokumente</Text>
        {event.documents.length === 0 ? (
          <Text variant="subheadline" color="textSecondary">
            Keine Dokumente zugeordnet.
          </Text>
        ) : (
          <Card style={{ gap: space.md }}>
            {event.documents.map((doc) => (
              <View key={doc.id} style={{ gap: space.xxs + 2 }}>
                <LinkText label={doc.title} icon="document" onPress={() => openDocument(doc.id, docIds)} />
                <Row gap={space.xxs + 2}>
                  <DocTypeChip typeId={doc.document_type} isNote={doc.is_note} />
                  {doc.part ? <StatusBadge label={`Teil ${doc.part}`} /> : null}
                  {activeHints(doc).map((hint) => (
                    <HintChip key={hint} hint={hint} />
                  ))}
                </Row>
              </View>
            ))}
          </Card>
        )}
      </View>

      {event.status === 'gap' && event.series ? (
        <Card>
          <GapDocumentsSection key={event.id} event={event} />
        </Card>
      ) : null}

      {event.status === 'gap' ? (
        <Card>
          <Text variant="subheadline" color="textSecondary">
            Zu diesem Termin gibt es keine Mitschrift.
          </Text>
          <Button label="Als erledigt markieren" icon="checkCircle" variant="secondary" disabled={saving} onPress={() => void patch({ done: true })} />
        </Card>
      ) : event.status === 'done' ? (
        <Card>
          <Text variant="subheadline" color="textSecondary">
            Erledigt – für diesen Termin ist kein Dokument nötig.
          </Text>
          <Button label="Erledigt zurücknehmen" icon="restore" variant="secondary" disabled={saving} onPress={() => void patch({ done: false })} />
        </Card>
      ) : event.status === 'optional' ? (
        <Card>
          <Text variant="subheadline" color="textSecondary">
            Diese Veranstaltung erfordert kein Dokument.
          </Text>
        </Card>
      ) : null}

      {!event.all_day ? (
        <View style={{ gap: space.sm }}>
          <Text variant="headline">Anwesenheit</Text>
          <Text variant="subheadline" color="textSecondary">
            {effectiveAttendanceLabel(event)}
          </Text>
          <View style={[styles.grid, { gap: space.xs }]}>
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
          <Button
            label="Zurücksetzen"
            variant="plain"
            size="small"
            disabled={saving || event.attendance === null}
            onPress={() => void patch({ attendance: null })}
            style={styles.start}
          />
        </View>
      ) : null}

      <Card>
        <View style={[styles.row, { gap: space.sm }]}>
          <View style={styles.flex}>
            <Text variant="body" weight="600">
              Ausgefallen
            </Text>
            <Text variant="footnote" color="textSecondary">
              Markierung für Kalender und Anwesenheit, die Nummer bleibt erhalten.
            </Text>
          </View>
          <Switch
            value={event.cancelled}
            disabled={saving}
            onValueChange={() => {
              selection();
              void patch({ cancelled: !event.cancelled });
            }}
            trackColor={{ true: colors.accent, false: colors.subtle }}
            accessibilityLabel="Ausgefallen"
          />
        </View>
      </Card>

      {event.series ? (
        <Card style={{ gap: space.md }}>
          <LinkText label="Veranstaltung bearbeiten" icon="settings" onPress={() => openStudiumSettings(event.series!.id)} />
          <LinkText label="Alle Termine der Veranstaltung" icon="list" onPress={() => openSeriesEvents(event.series!.id)} />
        </Card>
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
  struck: { textDecorationLine: 'line-through', opacity: 0.7 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  attButton: { flexDirection: 'row', alignItems: 'center', minHeight: 44, flexGrow: 1, flexBasis: '45%' },
  start: { alignSelf: 'flex-start' },
});
