import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { describeApiError } from '../../api/client';
import { ActionMenuButton, Button, Chip, Icon, StatusBadge, Text, useToast } from '../../components';
import { dateActionLabel, eventDayKey, hasOtherNote } from '../../studium/candidates';
import { automaticText, groupProblemsByModule, splitProblemItems, type StudiumProblemTab } from '../../studium/problemsUtils';
import {
  STUDIUM_HINT_TEXTS,
  STUDIUM_PROBLEM_TEXTS,
  type StudiumEvent,
  type StudiumHint,
  type StudiumManualAssignment,
  type StudiumProblemItem,
} from '../../studium/types';
import { activeHints, eventDate, eventLongLabel, eventTitle, formatTimeRange, formatWeekdayDate } from '../../studium/utils';
import { useAppActions, useRevision } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { useBulkRename, useBulkReset } from './BulkDialogs';
import { useStudiumGate } from './gate';
import { createdLabel, describeDateResult, indexDecisionMessage } from './logic';
import { openAssign, openDocument } from './navigation';
import { loadSuggestions, type StudiumSuggestion } from './suggestions';
import { Card, InlineState, LinkText, Row, WrapButton } from './ui';
import { useAsyncData } from './useAsyncData';

const EMPTY_ITEMS: StudiumProblemItem[] = [];
const PROBLEMS_CACHE = { cacheKey: 'studium:problems', staleTimeMs: 30_000, tags: ['studium'] as const, persist: true };
const PENDING_CACHE = { cacheKey: 'studium:pendingEvents', staleTimeMs: 30_000, tags: ['studium'] as const, persist: true };
const DISMISSED_CACHE = { cacheKey: 'studium:dismissedHints', staleTimeMs: 60_000, tags: ['studium'] as const };
const MANUAL_CACHE = { cacheKey: 'studium:manualAssignments', staleTimeMs: 60_000, tags: ['studium'] as const };

/** "Probleme": real problems, hints and manual assignments. */
export function ProblemsTab() {
  const api = useApi();
  const toast = useToast();
  const { invalidate } = useAppActions();
  const revision = useRevision('studium');
  const { level2, isStaff } = useStudiumGate();
  const { colors, space } = useTheme();
  const [tabChoice, setTab] = useState<StudiumProblemTab>('problems');
  const [showDismissed, setShowDismissed] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const [deciding, setDeciding] = useState<number | null>(null);
  // an old server has no manual list
  const tab: StudiumProblemTab = tabChoice === 'manual' && !level2 ? 'problems' : tabChoice;

  const loadProblems = useCallback(() => {
    void revision;
    return api.studium.problems();
  }, [api, revision]);
  const problems = useAsyncData(loadProblems, 'Die Probleme konnten nicht geladen werden.', PROBLEMS_CACHE);

  const loadPending = useCallback(() => {
    void revision;
    return api.studium.pendingEvents().catch(() => [] as StudiumEvent[]);
  }, [api, revision]);
  const pending = useAsyncData(loadPending, 'Laden fehlgeschlagen.', PENDING_CACHE);

  const loadDismissed = useCallback(() => {
    void revision;
    // level 2 only: older servers would list every problem
    return level2 ? api.studium.dismissedHints().catch(() => EMPTY_ITEMS) : Promise.resolve(EMPTY_ITEMS);
  }, [api, level2, revision]);
  const dismissed = useAsyncData(loadDismissed, 'Laden fehlgeschlagen.', level2 ? DISMISSED_CACHE : undefined);

  const loadManual = useCallback(() => {
    void revision;
    return level2 ? api.studium.manualAssignments() : Promise.resolve([] as StudiumManualAssignment[]);
  }, [api, level2, revision]);
  const manual = useAsyncData(loadManual, 'Die manuellen Zuordnungen konnten nicht geladen werden.', level2 ? MANUAL_CACHE : undefined);

  const items = problems.data ?? EMPTY_ITEMS;
  const loadSuggestionMap = useCallback(
    () => loadSuggestions(api.studium, api.paperless, items).catch(() => new Map<number, StudiumSuggestion>()),
    [api, items],
  );
  const suggestionData = useAsyncData(loadSuggestionMap);
  // never show buttons computed for an older state
  const suggestions = suggestionData.loading ? null : suggestionData.data;

  const split = useMemo(() => splitProblemItems(items), [items]);
  const pendingEvents = pending.data ?? [];
  const dismissedItems = dismissed.data ?? EMPTY_ITEMS;
  const manualItems = useMemo(() => manual.data ?? [], [manual.data]);
  const viewingDismissed = tab === 'hints' && level2 && showDismissed;
  const groups = useMemo(
    () =>
      viewingDismissed
        ? groupProblemsByModule(dismissedItems)
        : groupProblemsByModule(tab === 'problems' ? split.problems : split.hints),
    [viewingDismissed, dismissedItems, tab, split],
  );
  const manualGroups = useMemo(() => groupProblemsByModule(manualItems), [manualItems]);
  const outdatedTitles = useMemo(
    () => items.filter((item) => activeHints(item).includes('title_number') && !!item.event),
    [items],
  );
  const sameCount = useMemo(() => manualItems.filter((item) => item.same).length, [manualItems]);
  const docIds = useMemo(
    () => (tab === 'manual' ? manualGroups : groups).flatMap((g) => g.items.map((i) => i.document.id)),
    [tab, manualGroups, groups],
  );

  const bulkRename = useBulkRename();
  const bulkReset = useBulkReset();

  const reloadAll = () => {
    problems.reload();
    pending.reload();
    dismissed.reload();
    manual.reload();
  };

  /** runs a write for one document, toasts, then reloads everything Studium */
  const run = async (documentId: number, action: () => Promise<string>, failure: string, documentsChanged = false) => {
    setSaving(documentId);
    try {
      const message = await action();
      toast.showToast(message, { tone: 'success' });
      invalidate(...(documentsChanged ? (['studium', 'documents'] as const) : (['studium'] as const)));
    } catch (error) {
      toast.showToast(describeApiError(error, failure), { tone: 'error' });
      // e.g. the hint is gone meanwhile
      reloadAll();
    } finally {
      setSaving(null);
    }
  };

  const decideNumber = async (event: StudiumEvent, action: 'insert' | 'append') => {
    setDeciding(event.id);
    try {
      const updated = await api.studium.patchEvent(event.id, { index_action: action });
      toast.showToast(indexDecisionMessage(updated.label, action), { tone: 'success' });
      invalidate('studium');
    } catch (error) {
      toast.showToast(describeApiError(error, 'Das konnte nicht gespeichert werden.'), { tone: 'error' });
    } finally {
      setDeciding(null);
    }
  };

  const setDate = (item: StudiumProblemItem, event: StudiumEvent) =>
    run(
      item.document.id,
      async () => {
        // a plain YYYY-MM-DD: `created` is a date field, no time zone involved
        await api.paperless.documents.patch(item.document.id, { created: eventDayKey(event) });
        const assignment = await api.studium.documentAssignment.get(item.document.id).catch(() => null);
        return describeDateResult(event, assignment);
      },
      'Das Datum konnte nicht gespeichert werden.',
      true,
    );

  const acknowledge = (item: StudiumProblemItem) =>
    run(
      item.document.id,
      async () => {
        await api.studium.documentAssignment.set(item.document.id, null, false);
        return 'Bestätigt: Dokument bleibt ohne Termin.';
      },
      'Das konnte nicht gespeichert werden.',
    );

  const renameToNumber = (item: StudiumProblemItem) =>
    run(
      item.document.id,
      async () => {
        const result = await api.studium.documentAssignment.rename(item.document.id);
        return `Titel angepasst: ${result.title ?? ''}`;
      },
      'Der Titel konnte nicht angepasst werden.',
      true,
    );

  const setDismissedHints = (item: StudiumProblemItem, hints: StudiumHint[], message: string) =>
    run(
      item.document.id,
      async () => {
        await api.studium.documentAssignment.setDismissedHints(item.document.id, hints);
        return message;
      },
      'Das konnte nicht gespeichert werden.',
    );

  const resetToAutomatic = (item: StudiumManualAssignment) =>
    run(
      item.document.id,
      async () => {
        await api.studium.documentAssignment.reset(item.document.id);
        return 'Zuordnung wird wieder automatisch ermittelt.';
      },
      'Die Zuordnung konnte nicht zurückgesetzt werden.',
    );

  const tabOptions = [
    { value: 'problems' as const, label: `Probleme ${split.problems.length + pendingEvents.length}` },
    { value: 'hints' as const, label: `Hinweise ${split.hints.length}` },
    ...(level2 ? [{ value: 'manual' as const, label: `Manuell ${manualItems.length}` }] : []),
  ];

  const anyLoading = problems.loading || pending.loading || manual.loading || dismissed.loading;
  const showDismissedToggle = level2 && (dismissedItems.length > 0 || showDismissed);
  const showBulkRename = !viewingDismissed && outdatedTitles.length > 0;

  return (
    <View style={{ gap: space.md }}>
      <View style={[styles.row, { gap: space.xs }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.flex}
          contentContainerStyle={[styles.row, { gap: space.xs }]}
        >
          {tabOptions.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              selected={tab === option.value}
              onPress={() => setTab(option.value)}
            />
          ))}
        </ScrollView>
        {/* always mounted (hidden when idle) so the tab strip does not shift on every reload */}
        <ActivityIndicator size="small" color={colors.textSecondary} animating={anyLoading && Boolean(problems.data)} hidesWhenStopped />
      </View>

      {tab === 'hints' ? (
        <View style={{ gap: space.xs }}>
          <Text variant="footnote" color="textSecondary">
            Hinweise sind keine Fehler, die Zuordnung ist trotzdem gültig.
          </Text>
          {showDismissedToggle || showBulkRename ? (
            <Row>
              {showDismissedToggle ? (
                <Button
                  label={`Ausgeblendete (${dismissedItems.length})`}
                  icon={showDismissed ? 'eye' : 'eyeSlash'}
                  variant={showDismissed ? 'soft' : 'secondary'}
                  size="small"
                  onPress={() => setShowDismissed((v) => !v)}
                />
              ) : null}
              {showBulkRename ? (
                <Button
                  label={`Alle Titel anpassen (${outdatedTitles.length})`}
                  icon="edit"
                  variant="secondary"
                  size="small"
                  disabled={problems.loading}
                  onPress={() => void bulkRename.open(outdatedTitles)}
                />
              ) : null}
            </Row>
          ) : null}
        </View>
      ) : null}

      {tab === 'problems' && pendingEvents.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <GroupTitle title="Nachgetragene Termine" count={pendingEvents.length} warn />
          <Text variant="footnote" color="textSecondary">
            Diese vergangenen Termine stehen erst jetzt im Kalender, nach schon nummerierten Terminen ihrer Veranstaltung. Wähle einmal,
            welche Nummer sie bekommen.
          </Text>
          {pendingEvents.map((event) => (
            <Card key={event.id}>
              <Text variant="headline">{event.label ?? eventTitle(event)}</Text>
              <Text variant="footnote" color="textSecondary">
                {`${formatWeekdayDate(eventDate(event))} · ${event.summary}`}
              </Text>
              {isStaff ? (
                <Row>
                  <Button
                    label="Einsortieren"
                    size="small"
                    loading={deciding === event.id}
                    disabled={deciding !== null}
                    onPress={() => void decideNumber(event, 'insert')}
                    accessibilityLabel="Einsortieren: bekommt seinen Platz nach Datum, spätere Termine rücken weiter"
                  />
                  <Button
                    label="Hinten anhängen"
                    size="small"
                    variant="secondary"
                    disabled={deciding !== null}
                    onPress={() => void decideNumber(event, 'append')}
                    accessibilityLabel="Hinten anhängen: bekommt die nächste freie Nummer"
                  />
                </Row>
              ) : (
                <Text variant="footnote" color="textTertiary">
                  Nur Administratoren können die Nummer festlegen.
                </Text>
              )}
            </Card>
          ))}
        </View>
      ) : null}

      {tab === 'manual' ? (
        !manual.data ? (
          <InlineState loading={manual.loading} error={manual.error} message="Lade manuelle Zuordnungen …" onRetry={manual.reload} />
        ) : manualItems.length === 0 ? (
          <Card>
            <InlineState icon="checkCircle" message="Keine manuellen Zuordnungen – alle Zuordnungen werden automatisch ermittelt." />
          </Card>
        ) : (
          <>
            {manual.error ? <InlineState error={manual.error} onRetry={manual.reload} /> : null}
            {sameCount > 0 ? (
              <Button
                label={`Identische zurücksetzen (${sameCount})`}
                icon="restore"
                variant="secondary"
                size="small"
                disabled={manual.loading}
                onPress={() => void bulkReset.open()}
                accessibilityLabel={`Identische zurücksetzen (${sameCount}): alle manuellen Zuordnungen zurücksetzen, bei denen automatisch dasselbe herauskommt`}
                style={styles.start}
              />
            ) : null}
            {manualGroups.map((group) => (
              <View key={group.key} style={{ gap: space.sm }}>
                <GroupTitle title={group.title} count={group.items.length} />
                {group.items.map((item) => (
                  <Card key={item.document.id}>
                    <View style={[styles.row, styles.cardHeader, { gap: space.xs }]}>
                      <View style={[styles.flex, { gap: 2 }]}>
                        <LinkText label={item.document.title} variant="headline" onPress={() => openDocument(item.document.id, docIds)} />
                        <Text variant="footnote" color="textSecondary">
                          {createdLabel(item.document.created)}
                        </Text>
                      </View>
                      <ActionMenuButton
                        size={36}
                        title={item.document.title}
                        accessibilityLabel={`Weitere Aktionen für ${item.document.title}`}
                        actions={[
                          { label: 'Dokument öffnen', icon: 'document', onPress: () => openDocument(item.document.id, docIds) },
                        ]}
                      />
                    </View>
                    <View style={{ gap: 2 }}>
                      <Text variant="subheadline">
                        <Text variant="subheadline" weight="600">
                          Manuell:{' '}
                        </Text>
                        {item.event ? eventLongLabel(item.event) : 'Ohne Termin'}
                      </Text>
                      <Row gap={space.xxs + 2}>
                        <Text variant="subheadline">
                          <Text variant="subheadline" weight="600">
                            Automatisch:{' '}
                          </Text>
                          {automaticText(item)}
                        </Text>
                        {item.same ? <StatusBadge label="dasselbe" tone="success" /> : null}
                      </Row>
                    </View>
                    {item.problem ? <Reason problem text={STUDIUM_PROBLEM_TEXTS[item.problem]} /> : null}
                    <Button
                      label="Zurück auf automatisch"
                      size="small"
                      loading={saving === item.document.id}
                      disabled={saving !== null}
                      onPress={() => void resetToAutomatic(item)}
                      style={styles.start}
                    />
                  </Card>
                ))}
              </View>
            ))}
          </>
        )
      ) : !problems.data ? (
        <InlineState
          loading={problems.loading}
          error={
            problems.errorStatus === 403 ? 'Du darfst die Probleme nicht sehen (keine Berechtigung für Dokumente).' : problems.error
          }
          message="Lade Probleme …"
          onRetry={problems.reload}
        />
      ) : groups.length === 0 && (tab === 'hints' || pendingEvents.length === 0) ? (
        <Card>
          <InlineState
            icon="checkCircle"
            message={
              tab === 'problems'
                ? 'Keine Probleme – alle Dokumente sind eindeutig zugeordnet.'
                : viewingDismissed
                  ? 'Keine ausgeblendeten Hinweise.'
                  : 'Keine Hinweise.'
            }
          />
        </Card>
      ) : (
        <>
          {problems.error ? <InlineState error={problems.error} onRetry={problems.reload} /> : null}
          {groups.map((group) => (
            <View key={group.key} style={{ gap: space.sm }}>
              <GroupTitle title={group.title} count={group.items.length} />
              {group.items.map((item) => {
                const suggestion = suggestions?.get(item.document.id);
                const shownHints = viewingDismissed ? (item.dismissed_hints ?? []) : activeHints(item);
                const busy = saving === item.document.id;
                const offered = (suggestion?.events.length ?? 0) > 0;
                const canRename = !viewingDismissed && activeHints(item).includes('title_number') && !!item.event;
                const primaryIsRename = tab === 'hints' && canRename;
                return (
                  <Card key={item.document.id}>
                    <View style={[styles.row, styles.cardHeader, { gap: space.xs }]}>
                      <View style={[styles.flex, { gap: 2 }]}>
                        <LinkText label={item.document.title} variant="headline" onPress={() => openDocument(item.document.id, docIds)} />
                        <Text variant="footnote" color="textSecondary">
                          {[
                            item.document.correspondent_name,
                            createdLabel(item.document.created),
                            item.event ? eventLongLabel(item.event) : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                      <ActionMenuButton
                        size={36}
                        title={item.document.title}
                        accessibilityLabel={`Weitere Aktionen für ${item.document.title}`}
                        actions={[
                          canRename && !primaryIsRename
                            ? {
                                label: 'Titel anpassen',
                                icon: 'edit',
                                disabled: saving !== null,
                                onPress: () => void renameToNumber(item),
                              }
                            : null,
                          primaryIsRename
                            ? {
                                label: 'Termin zuordnen',
                                icon: 'assign',
                                disabled: saving !== null,
                                onPress: () => openAssign(item.document.id),
                              }
                            : null,
                          !viewingDismissed && item.problem
                            ? {
                                label: 'Ohne Termin lassen',
                                icon: 'cancelled',
                                disabled: saving !== null,
                                onPress: () => void acknowledge(item),
                              }
                            : null,
                          !viewingDismissed && tab === 'hints' && level2
                            ? {
                                label: 'Nicht mehr melden',
                                icon: 'eyeSlash',
                                disabled: saving !== null,
                                onPress: () =>
                                  void setDismissedHints(
                                    item,
                                    [...(item.dismissed_hints ?? []), ...activeHints(item)],
                                    'Wird nicht mehr gemeldet.',
                                  ),
                              }
                            : null,
                          {
                            label: 'Dokument öffnen',
                            icon: 'document',
                            onPress: () => openDocument(item.document.id, docIds),
                          },
                        ]}
                      />
                    </View>
                    <View style={{ gap: space.xxs }}>
                      {item.problem && !viewingDismissed ? <Reason problem text={STUDIUM_PROBLEM_TEXTS[item.problem]} /> : null}
                      {shownHints.map((hint) => (
                        <Reason key={hint} text={STUDIUM_HINT_TEXTS[hint]} />
                      ))}
                    </View>

                    {!viewingDismissed && item.problem === 'no_event' && suggestion ? (
                      offered ? (
                        <View style={{ gap: space.xs }}>
                          {suggestion.events.map((event, index) => {
                            const notes = [
                              suggestion.severalOnDay.has(event.id) ? 'mehrere Termine an dem Tag' : null,
                              hasOtherNote(event, item.document.id) ? 'hat schon Mitschrift' : null,
                            ].filter(Boolean);
                            return (
                              <WrapButton
                                key={event.id}
                                label={dateActionLabel(event)}
                                note={notes.join(', ')}
                                primary={index === 0}
                                disabled={busy}
                                onPress={() => void setDate(item, event)}
                              />
                            );
                          })}
                        </View>
                      ) : (
                        <Text variant="footnote" color="textSecondary">
                          Kein passender Termin 7 Tage vor oder nach dem Datum.
                        </Text>
                      )
                    ) : null}
                    {!viewingDismissed && item.problem === 'ambiguous' && suggestion && offered ? (
                      <Row>
                        {suggestion.events.map((event) => {
                          const notes = [
                            event.cancelled ? 'ausgefallen' : null,
                            hasOtherNote(event, item.document.id) ? 'hat schon Mitschrift' : null,
                          ].filter(Boolean);
                          return (
                            <WrapButton
                              key={event.id}
                              label={`${eventTitle(event)} · ${formatTimeRange(event)}`}
                              note={notes.join(', ')}
                              disabled={busy}
                              onPress={() => openAssign(item.document.id, event.id)}
                            />
                          );
                        })}
                      </Row>
                    ) : null}

                    {viewingDismissed ? (
                      <Button
                        label="Wieder melden"
                        size="small"
                        variant="secondary"
                        loading={busy}
                        disabled={saving !== null}
                        onPress={() => void setDismissedHints(item, [], 'Wird wieder gemeldet.')}
                        style={styles.start}
                      />
                    ) : primaryIsRename ? (
                      <Button
                        label="Titel anpassen"
                        size="small"
                        variant="primary"
                        loading={busy}
                        disabled={saving !== null}
                        onPress={() => void renameToNumber(item)}
                        accessibilityLabel="Titel anpassen: Nummer im Titel an den Termin anpassen"
                        style={styles.start}
                      />
                    ) : (
                      <Button
                        label={item.problem === 'no_event' || item.problem === 'ambiguous' ? 'Termin wählen …' : 'Termin zuordnen'}
                        size="small"
                        variant={
                          tab === 'hints' || ((item.problem === 'no_event' || item.problem === 'ambiguous') && offered)
                            ? 'secondary'
                            : 'primary'
                        }
                        loading={busy}
                        disabled={saving !== null}
                        onPress={() => openAssign(item.document.id)}
                        style={styles.start}
                      />
                    )}
                  </Card>
                );
              })}
            </View>
          ))}
        </>
      )}

      {bulkRename.modal}
      {bulkReset.modal}
    </View>
  );
}

function GroupTitle({ title, count, warn = false }: { title: string; count: number; warn?: boolean }) {
  const { space } = useTheme();
  return (
    <View style={[styles.row, { gap: space.xs }]}>
      <Text variant="headline" numberOfLines={1} style={styles.shrink}>
        {title}
      </Text>
      <StatusBadge label={String(count)} tone={warn ? 'warn' : 'neutral'} />
    </View>
  );
}

function Reason({ text, problem = false }: { text: string; problem?: boolean }) {
  const { space } = useTheme();
  return (
    <View style={[styles.row, { gap: space.xs, alignItems: 'flex-start' }]}>
      <View style={styles.reasonIcon}>
        <Icon name={problem ? 'warning' : 'info'} size={13} color={problem ? 'warn' : 'textSecondary'} />
      </View>
      <Text variant="footnote" color={problem ? 'text' : 'textSecondary'} style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  cardHeader: { alignItems: 'flex-start' },
  start: { alignSelf: 'flex-start' },
  reasonIcon: { paddingTop: 2 },
});
