import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Icon, Text, useToast } from '../../components';
import type { PaperlessDocument } from '../../api/types';
import { appResponseCache } from '../../lib/responseCache';
import { useAppActions, useRevision } from '../../state/AppStateContext';
import { useApi, useSessionScope } from '../../state/AuthContext';
import {
  STUDIUM_HINT_TEXTS,
  STUDIUM_PROBLEM_TEXTS,
  STUDIUM_SOURCE_LABELS,
  type StudiumDocumentAssignment,
  type StudiumSeries,
} from '../../studium/types';
import { activeHints, eventLongLabel, seriesColor } from '../../studium/utils';
import { useTheme } from '../../theme';

export interface StudiumEventBlockProps {
  doc: Pick<PaperlessDocument, 'id' | 'root_document' | 'correspondent' | 'title' | 'modified'>;
  /** unsaved edits in the inspector: assignment changes are blocked */
  dirty: boolean;
  /** the assignment renamed the document: reload it */
  onTitleChanged: () => void;
}

/**
 * „Termin“ block of the inspector (port of the web `studium-document-event`):
 * assigned event, source, part, problem and hints; „Ändern“, „Zurück auf
 * automatisch“ and „Titel-Vorschlag übernehmen“.
 */
export function StudiumEventBlock({ doc, dirty, onTitleChanged }: StudiumEventBlockProps) {
  const { colors, space, radius } = useTheme();
  const { studium } = useApi();
  const scope = useSessionScope();
  const { invalidate } = useAppActions();
  const { showToast } = useToast();
  const studiumRevision = useRevision('studium');
  const rootId = doc.root_document ?? doc.id;
  const assignmentCacheKey = `studium:docAssignment:${rootId}`;

  const [state, setState] = useState<{ key: string; assignment: StudiumDocumentAssignment | null }>(() => {
    const cached = scope ? appResponseCache.peek<StudiumDocumentAssignment>(scope, assignmentCacheKey) : undefined;
    return { key: '', assignment: cached ?? null };
  });
  const [series, setSeries] = useState<StudiumSeries[]>(() =>
    scope ? (appResponseCache.peek<StudiumSeries[]>(scope, 'studium:series') ?? []) : [],
  );
  const [proposal, setProposal] = useState<{ key: string; title: string | null }>({ key: '', title: null });
  const [busy, setBusy] = useState(false);
  const loadKey = `${rootId}|${doc.modified ?? ''}|${studiumRevision}`;

  useEffect(() => {
    let alive = true;
    const loader = () => studium.series.list();
    (scope
      ? appResponseCache.fetch(scope, 'studium:series', loader, {
          staleTimeMs: 5 * 60_000,
          tags: ['studium'],
          persist: true,
        })
      : loader()
    )
      .then((list) => {
        if (alive) setSeries(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [studium, scope, studiumRevision]);

  useEffect(() => {
    let alive = true;
    const loader = () => studium.documentAssignment.get(rootId);
    (scope
      ? appResponseCache.fetch(scope, assignmentCacheKey, loader, {
          staleTimeMs: 30_000,
          tags: ['studium', `document:${rootId}`],
        })
      : loader()
    )
      .then((assignment) => {
        if (alive) setState({ key: loadKey, assignment });
      })
      .catch(() => {
        // optional feature: stay hidden without the API
        if (alive) setState({ key: loadKey, assignment: null });
      });
    return () => {
      alive = false;
    };
  }, [studium, rootId, loadKey, scope, assignmentCacheKey]);

  const assignment = state.assignment;
  const event = assignment?.event ?? null;
  const proposalKey = event && event.series?.code && event.number !== null && event.number !== undefined ? `${rootId}|${event.id}|${state.key}` : '';

  useEffect(() => {
    if (!proposalKey || !event) return;
    let alive = true;
    studium.documentAssignment
      .preview(rootId, event.id)
      .then((preview) => {
        if (alive) setProposal({ key: proposalKey, title: preview?.proposed_title ?? null });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [studium, rootId, proposalKey, event]);

  const loading = state.key !== loadKey && !assignment;
  const visible =
    Boolean(assignment && (assignment.event || assignment.problem || assignment.source)) ||
    (doc.correspondent !== null && doc.correspondent !== undefined && series.some((s) => s.correspondent === doc.correspondent));
  if (!visible) return null;

  const currentTitle = assignment?.title ?? doc.title ?? '';
  const suggested = proposal.key === proposalKey && proposal.title && proposal.title !== currentTitle ? proposal.title : null;
  const hints = assignment ? activeHints(assignment) : [];
  const disabled = dirty || busy;

  const reset = async () => {
    if (disabled) return;
    setBusy(true);
    try {
      const next = await studium.documentAssignment.reset(rootId);
      setState({ key: loadKey, assignment: next ?? null });
      invalidate('studium');
      showToast('Zuordnung wird wieder automatisch ermittelt.', { tone: 'success' });
    } catch {
      showToast('Die Zuordnung konnte nicht zurückgesetzt werden.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const applyTitle = async () => {
    if (disabled || !suggested) return;
    setBusy(true);
    try {
      const next = await studium.documentAssignment.rename(rootId);
      setState({ key: loadKey, assignment: next });
      showToast(`Titel angepasst: ${next.title ?? suggested}`, { tone: 'success' });
      invalidate('documents', 'studium');
      onTitleChanged();
    } catch {
      showToast('Der Titel konnte nicht angepasst werden.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View
      accessibilityLabel="Termin"
      style={[
        styles.block,
        { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.md, gap: space.sm, borderColor: colors.borderSubtle },
      ]}
    >
      <View style={[styles.row, { gap: space.xs }]}>
        <Icon name="studium" size={15} color="accent" weight="semibold" />
        <Text variant="footnote" color="textSecondary" weight="600" style={styles.heading}>
          TERMIN
        </Text>
        <ActivityIndicator size="small" animating={busy || loading} hidesWhenStopped />
      </View>

      {event ? (
        <Pressable
          onPress={() => router.push({ pathname: '/studium-event/[id]', params: { id: String(event.id) } })}
          accessibilityRole="button"
          accessibilityLabel={`Termin ${eventLongLabel(event)} öffnen`}
          style={({ pressed }) => [styles.row, { gap: space.sm, opacity: pressed ? 0.7 : 1 }]}
        >
          <View style={[styles.stripe, { backgroundColor: seriesColor(event.series) }]} />
          <View style={styles.flex}>
            <Text variant="body" weight="600" style={event.cancelled ? styles.strike : null}>
              {eventLongLabel(event)}
            </Text>
          </View>
          <Icon name="chevronRight" size={13} color="textTertiary" weight="semibold" />
        </Pressable>
      ) : (
        <Text variant="body" color="textSecondary">
          {assignment?.source === 'manual' ? 'Ohne Termin' : 'Kein Termin'}
        </Text>
      )}

      <View style={[styles.wrap, { gap: space.xs }]}>
        {assignment?.part ? <SmallChip label={`Teil ${assignment.part}`} /> : null}
        {assignment?.source ? <SmallChip label={STUDIUM_SOURCE_LABELS[assignment.source]} /> : null}
      </View>

      {assignment?.problem ? (
        <View style={[styles.row, { gap: space.xs, alignItems: 'flex-start' }]}>
          <Icon name="warning" size={13} color="danger" />
          <Text variant="footnote" color="danger" style={styles.flex}>
            {STUDIUM_PROBLEM_TEXTS[assignment.problem]}
          </Text>
        </View>
      ) : null}
      {hints.map((hint) => (
        <View key={hint} style={[styles.row, { gap: space.xs, alignItems: 'flex-start' }]}>
          <Icon name="info" size={13} color="textSecondary" />
          <Text variant="footnote" color="textSecondary" style={styles.flex}>
            {STUDIUM_HINT_TEXTS[hint]}
          </Text>
        </View>
      ))}

      {suggested ? (
        <View style={[styles.suggestion, { backgroundColor: colors.accentSoft, borderRadius: radius.sm, padding: space.sm, gap: space.xs }]}>
          <Text variant="footnote" color="textSecondary">
            Titel-Vorschlag
          </Text>
          <Text variant="subheadline" weight="600" selectable>
            {suggested}
          </Text>
          <Button label="Titel-Vorschlag übernehmen" variant="primary" size="small" onPress={() => void applyTitle()} disabled={disabled} />
        </View>
      ) : null}

      <View style={[styles.wrap, { gap: space.xs }]}>
        <Button
          label="Ändern"
          icon="assign"
          variant="soft"
          size="small"
          disabled={disabled}
          onPress={() => router.push({ pathname: '/studium-assign', params: { documentId: String(rootId) } })}
        />
        {assignment?.source === 'manual' ? (
          <Button label="Zurück auf automatisch" variant="secondary" size="small" disabled={disabled} onPress={() => void reset()} />
        ) : null}
      </View>
      {dirty ? (
        <Text variant="caption1" color="textTertiary">
          Ungespeicherte Änderungen: erst speichern oder verwerfen, dann den Termin ändern.
        </Text>
      ) : null}
    </View>
  );
}

function SmallChip({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: colors.pill }]}>
      <Text variant="caption1" color="textSecondary" weight="500" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  heading: { letterSpacing: 0.4, flex: 1 },
  stripe: { width: 4, alignSelf: 'stretch', borderRadius: 2, minHeight: 24 },
  strike: { textDecorationLine: 'line-through' },
  chip: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  suggestion: {},
});
