import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Button,
  GlassCircleButton,
  Icon,
  SheetContainer,
  SheetHeader,
  StatusBadge,
  Text,
  TextField,
  ToastProvider,
  useToast,
  type ToastContextValue,
} from '../components';
import { useAssignFlow, type AssignOutcome } from '../features/studium/assignFlow';
import { numberParam } from '../features/studium/navigation';
import { Card, InlineState } from '../features/studium/ui';
import { useAsyncData } from '../features/studium/useAsyncData';
import { selection } from '../lib/haptics';
import {
  canConfirmAssignment,
  filterEvents,
  groupEventsBySeries,
  isCurrentlyUnassigned,
  type StudiumEventGroup,
} from '../studium/assignUtils';
import type { StudiumEvent } from '../studium/types';
import { eventDate, eventTitle, formatTime, formatWeekdayDate, seriesColor } from '../studium/utils';
import { useRevision } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTheme } from '../theme';

interface AssignData {
  title: string;
  correspondent: number | null;
  created: string | null;
  currentEventId: number | null;
  currentSource: 'title' | 'manual' | 'metadata' | null;
  events: StudiumEvent[];
}

function dateLabel(event: StudiumEvent): string {
  return `${formatWeekdayDate(eventDate(event))}, ${event.all_day ? 'ganztägig' : formatTime(event.start)}`;
}

/** "Termin zuordnen" sheet: picks an event for a document (or none). */
export function StudiumAssignScreen() {
  // the root toast stays visible after the sheet has closed
  const rootToast = useToast();
  return (
    <ToastProvider inSheet>
      <AssignSheet rootToast={rootToast} />
    </ToastProvider>
  );
}

function close() {
  if (router.canGoBack()) router.back();
}

function AssignSheet({ rootToast }: { rootToast: ToastContextValue }) {
  const params = useLocalSearchParams<{ documentId?: string; preselectEventId?: string }>();
  const documentId = numberParam(params.documentId);
  const preselectEventId = numberParam(params.preselectEventId);
  const api = useApi();
  const toast = useToast();
  const revision = useRevision('studium');
  const { colors, space, radius } = useTheme();

  const load = useCallback(async (): Promise<AssignData> => {
    void revision;
    if (documentId === null) throw new Error('Kein Dokument angegeben.');
    const [doc, assignment] = await Promise.all([
      api.paperless.documents.get(documentId, { fields: 'id,title,correspondent,created', fullPerms: false }),
      api.studium.documentAssignment.get(documentId).catch(() => null),
    ]);
    const correspondent = doc.correspondent ?? null;
    let events: StudiumEvent[] = [];
    if (correspondent !== null) {
      // the events of the module plus the one-off events without a series
      const [moduleEvents, oneOff] = await Promise.all([
        api.studium.events({ correspondent }),
        api.studium.events({ status: 'neutral' }),
      ]);
      events = [...moduleEvents.filter((e) => !!e.series), ...oneOff.filter((e) => !e.series)];
    }
    return {
      title: doc.title ?? '',
      correspondent,
      created: doc.created ?? null,
      currentEventId: assignment?.event?.id ?? null,
      currentSource: assignment?.source ?? null,
      events,
    };
  }, [api, documentId, revision]);
  const { data, error, loading, reload } = useAsyncData(load, 'Die Termine konnten nicht geladen werden.');

  const [query, setQuery] = useState('');
  /** `undefined` = nothing picked by the user yet (falls back to the current state) */
  const [picked, setPicked] = useState<number | null | undefined>(undefined);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const onDone = useCallback(
    (outcome: AssignOutcome) => {
      const message = outcome.assignment.event
        ? outcome.titleChanged
          ? 'Termin zugeordnet und Titel angepasst.'
          : 'Termin zugeordnet.'
        : 'Dokument bleibt ohne Termin.';
      rootToast.showToast(message, { tone: 'success' });
      close();
    },
    [rootToast],
  );
  const flow = useAssignFlow({ documentId, documentTitle: data?.title ?? '', toast, onDone });

  // preselected event (from "Zuordnen" in a gap or a day suggestion): run the flow once
  const preselectStarted = useRef(false);
  const flowStart = flow.start;
  useEffect(() => {
    if (!data || preselectEventId === null || preselectStarted.current) return;
    preselectStarted.current = true;
    void Promise.resolve().then(() => flowStart(preselectEventId));
  }, [data, preselectEventId, flowStart]);

  const currentIsNone = data ? isCurrentlyUnassigned(data.currentEventId, data.currentSource) : false;
  const initialSelection = data ? (currentIsNone ? null : (preselectEventId ?? data.currentEventId ?? undefined)) : undefined;
  const selected = picked !== undefined ? picked : initialSelection;
  const canConfirm = !!data && canConfirmAssignment(selected, data.currentEventId, data.currentSource);

  const groups = useMemo(() => groupEventsBySeries(filterEvents(data?.events ?? [], query)), [data, query]);
  const searching = query.trim().length > 0;
  const isExpanded = (key: string) => searching || expanded.has(key);
  const toggleGroup = (key: string) => {
    if (searching) return;
    selection();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };

  const header = (
    <SheetHeader
      title="Termin zuordnen"
      subtitle={data?.title || undefined}
      leading={<GlassCircleButton icon="close" onPress={close} accessibilityLabel="Abbrechen" />}
      trailing={
        loading && data ? (
          <View style={styles.spinner}>
            <ActivityIndicator size="small" color={colors.textSecondary} />
          </View>
        ) : undefined
      }
    />
  );

  const footer = data ? (
    <Button
      label="Zuordnen"
      icon="assign"
      fullWidth
      size="large"
      disabled={!canConfirm || flow.busy !== null}
      loading={flow.busy !== null && !flow.questionOpen}
      onPress={() => {
        if (selected !== undefined) void flow.start(selected);
      }}
    />
  ) : undefined;

  const groupHasCurrent = (group: StudiumEventGroup) =>
    data?.currentEventId != null && group.events.some((e) => e.id === data.currentEventId);

  return (
    <SheetContainer header={header} footer={footer}>
      {documentId === null ? (
        <InlineState error="Kein Dokument angegeben." />
      ) : !data ? (
        <InlineState loading={loading} error={error} message="Lade Termine …" onRetry={reload} />
      ) : (
        <>
          {error ? <InlineState error={error} onRetry={reload} /> : null}
          <OptionRow
            icon="cancelled"
            label={currentIsNone ? 'Ohne Termin' : 'Ohne Termin lassen'}
            current={currentIsNone}
            selected={selected === null}
            onPress={() => setPicked(null)}
          />

          {data.correspondent === null ? (
            <Card>
              <Text variant="subheadline" color="textSecondary">
                Das Dokument hat keinen Korrespondenten, daher gibt es keine Termine zur Auswahl.
              </Text>
            </Card>
          ) : (
            <>
              <TextField
                icon="search"
                value={query}
                onChangeText={setQuery}
                placeholder="Suchen, z. B. VL 07 oder 17.11."
                accessibilityLabel="Termine suchen"
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
                returnKeyType="search"
              />
              {groups.length === 0 ? (
                <InlineState message="Keine passenden Termine." />
              ) : (
                <View style={{ gap: space.sm }}>
                  {groups.map((group) => {
                    const open = isExpanded(group.key);
                    const color = seriesColor(group.events[0]?.series ?? null);
                    return (
                      <View
                        key={group.key}
                        style={{
                          backgroundColor: colors.surface,
                          borderRadius: radius.md,
                          borderCurve: 'continuous',
                          overflow: 'hidden',
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.borderSubtle,
                        }}
                      >
                        <Pressable
                          onPress={() => toggleGroup(group.key)}
                          accessibilityRole="button"
                          accessibilityState={{ expanded: open }}
                          accessibilityLabel={`${group.title}, ${group.events.length} Termine`}
                          style={({ pressed }) => [
                            styles.row,
                            { padding: space.sm, gap: space.xs, backgroundColor: pressed ? colors.surfaceHover : colors.transparent },
                          ]}
                        >
                          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} color="textSecondary" weight="semibold" />
                          <View style={[styles.dot, { backgroundColor: color }]} />
                          <Text variant="subheadline" weight="600" numberOfLines={2} style={styles.flex}>
                            {group.title}
                          </Text>
                          {groupHasCurrent(group) && !open ? <StatusBadge label="aktuell" tone="accent" /> : null}
                          <Text variant="footnote" color="textTertiary" tabular>
                            {group.events.length}
                          </Text>
                        </Pressable>
                        {open
                          ? group.events.map((event) => (
                              <EventOption
                                key={event.id}
                                event={event}
                                selected={selected === event.id}
                                current={event.id === data.currentEventId}
                                onPress={() => setPicked(event.id)}
                              />
                            ))
                          : null}
                      </View>
                    );
                  })}
                </View>
              )}
            </>
          )}
        </>
      )}
      {flow.modal}
    </SheetContainer>
  );
}

function OptionRow({
  icon,
  label,
  current,
  selected,
  onPress,
}: {
  icon: string;
  label: string;
  current: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors, radius, space } = useTheme();
  return (
    <Pressable
      onPress={() => {
        selection();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: 48,
          paddingHorizontal: space.sm,
          gap: space.xs,
          borderRadius: radius.md,
          borderCurve: 'continuous',
          backgroundColor: selected ? colors.accentSoft : pressed ? colors.surfaceHover : colors.surface,
          borderWidth: 1,
          borderColor: selected ? colors.accentRing : colors.borderSubtle,
        },
      ]}
    >
      <Icon name={icon} size={16} color={selected ? 'accent' : 'textSecondary'} />
      <Text variant="body" weight={selected ? '600' : '400'} style={styles.flex}>
        {label}
      </Text>
      {current ? <StatusBadge label="aktuell" tone="accent" /> : null}
      {selected ? <Icon name="check" size={16} color="accent" weight="semibold" /> : null}
    </Pressable>
  );
}

function EventOption({
  event,
  selected,
  current,
  onPress,
}: {
  event: StudiumEvent;
  selected: boolean;
  current: boolean;
  onPress: () => void;
}) {
  const { colors, space } = useTheme();
  return (
    <Pressable
      onPress={() => {
        selection();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${eventTitle(event)}, ${dateLabel(event)}${event.cancelled ? ', ausgefallen' : ''}${current ? ', aktuell' : ''}`}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: 48,
          paddingVertical: space.xs,
          paddingLeft: space.xl + space.xs,
          paddingRight: space.sm,
          gap: space.xs,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.separator,
          backgroundColor: selected ? colors.accentSoft : pressed ? colors.surfaceHover : colors.transparent,
          opacity: event.cancelled ? 0.7 : 1,
        },
      ]}
    >
      <View style={styles.flex}>
        <Text
          variant="subheadline"
          weight={selected ? '600' : '500'}
          numberOfLines={1}
          style={event.cancelled ? styles.struck : null}
        >
          {eventTitle(event)}
        </Text>
        <Text variant="footnote" color="textSecondary" numberOfLines={1}>
          {dateLabel(event)}
        </Text>
      </View>
      {event.cancelled ? <StatusBadge label="ausgefallen" /> : null}
      {current ? <StatusBadge label="aktuell" tone="accent" /> : null}
      {event.documents.length > 0 ? (
        <View style={[styles.row, { gap: 2 }]} accessibilityLabel={`${event.documents.length} Dokument(e) am Termin`}>
          <Icon name="documents" size={12} color="textTertiary" />
          <Text variant="caption1" color="textTertiary" tabular>
            {event.documents.length}
          </Text>
        </View>
      ) : null}
      {selected ? <Icon name="check" size={16} color="accent" weight="semibold" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  struck: { textDecorationLine: 'line-through' },
  spinner: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
