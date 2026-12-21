import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeApiError } from '../../api/client';
import { Button, Text, useToast } from '../../components';
import { GAP_DOCUMENT_WINDOW_DAYS, eventDayKey, eventDayLabel, isNoteOfSeries, shiftDayKey } from '../../studium/candidates';
import type { StudiumEvent, StudiumUnassignedDocument } from '../../studium/types';
import { useAppActions, useRevision } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { createdLabel, describeDateResult, visibleGapEntries } from './logic';
import { leaveSheet, openAssign, openDocument } from './navigation';
import { InlineState, LinkText } from './ui';
import { useAsyncData } from './useAsyncData';

interface GapDocument {
  document: StudiumUnassignedDocument;
  /** setting the date to the event's day makes the server assign it */
  canSetDate: boolean;
  /** the user chose "Ohne Termin lassen" for it */
  keptWithoutEvent: boolean;
}

/**
 * "Passende Dokumente" of a gap: documents of the module without an event,
 * created up to three days before or after it. Part of the event sheet: its
 * links close the sheet first.
 */
export function GapDocumentsSection({ event }: { event: StudiumEvent }) {
  const api = useApi();
  const toast = useToast();
  const { invalidate } = useAppActions();
  const revision = useRevision('studium');
  const { colors, space } = useTheme();
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const day = eventDayKey(event);
  const correspondent = event.series?.correspondent ?? null;
  const seriesId = event.series?.id ?? null;

  const load = useCallback(async (): Promise<GapDocument[]> => {
    void revision;
    if (correspondent === null) return [];
    const calendar = await api.studium.calendar(shiftDayKey(day, -GAP_DOCUMENT_WINDOW_DAYS), shiftDayKey(day, GAP_DOCUMENT_WINDOW_DAYS));
    const documents = calendar.unassigned_documents.filter((d) => d.correspondent === correspondent);
    if (!documents.length) return [];
    // without a problem it may be "Ohne Termin lassen" (manual), only the assignment tells
    const manual = await Promise.all(
      documents.map((doc) =>
        doc.problem
          ? Promise.resolve(doc.problem === 'event_removed')
          : api.studium.documentAssignment
              .get(doc.id)
              .then((a) => a.source === 'manual')
              .catch(() => false),
      ),
    );
    const [series, tagged] = await Promise.all([
      api.studium.series.list(),
      // the calendar has no tags, a series may require one
      api.paperless.documents.list({ id__in: documents.map((d) => d.id).join(','), fields: 'id,tags', page_size: documents.length }),
    ]);
    const own = series.find((s) => s.id === seriesId);
    const tags = new Map(tagged.results.map((d) => [d.id, d.tags ?? []]));
    return documents
      .map((doc, index) => ({
        document: doc,
        keptWithoutEvent: manual[index] && !doc.problem,
        canSetDate:
          !manual[index] &&
          doc.created.slice(0, 10) !== day &&
          isNoteOfSeries(own, { id: doc.id, document_type: doc.document_type, tags: tags.get(doc.id) }),
      }))
      .sort(
        (a, b) =>
          Number(b.canSetDate) - Number(a.canSetDate) ||
          a.document.created.localeCompare(b.document.created) ||
          a.document.id - b.document.id,
      );
  }, [api, correspondent, day, revision, seriesId]);
  const { data, error, loading, reload } = useAsyncData(load, 'Die Dokumente konnten nicht geladen werden.');

  const entries = data ?? [];
  const visible = visibleGapEntries(entries, showAll);
  const hidden = entries.length - visible.length;
  const ids = entries.map((e) => e.document.id);

  const setDate = async (entry: GapDocument) => {
    setSaving(entry.document.id);
    try {
      // a plain YYYY-MM-DD: `created` is a date field, no time zone involved
      await api.paperless.documents.patch(entry.document.id, { created: day });
      const assignment = await api.studium.documentAssignment.get(entry.document.id).catch(() => null);
      toast.showToast(describeDateResult(event, assignment), { tone: 'success' });
      invalidate('studium', 'documents');
    } catch (err) {
      toast.showToast(describeApiError(err, 'Das Datum konnte nicht gespeichert werden.'), { tone: 'error' });
    } finally {
      setSaving(null);
    }
  };

  return (
    <View style={{ gap: space.xs }}>
      <Text variant="subheadline" weight="600">
        Passende Dokumente
      </Text>
      {!data ? (
        <InlineState loading={loading} error={error} message="Suche Dokumente …" onRetry={reload} />
      ) : entries.length === 0 ? (
        <Text variant="footnote" color="textSecondary">
          Kein Dokument ohne Termin in den 3 Tagen davor und danach.
        </Text>
      ) : (
        <>
          {visible.map((entry, index) => (
            <View
              key={entry.document.id}
              style={[
                styles.entry,
                {
                  gap: space.xs,
                  paddingTop: index > 0 ? space.xs : 0,
                  borderTopWidth: index > 0 ? StyleSheet.hairlineWidth : 0,
                  borderTopColor: colors.separator,
                },
              ]}
            >
              <View style={{ gap: 2 }}>
                <LinkText label={entry.document.title} onPress={() => leaveSheet(() => openDocument(entry.document.id, ids))} />
                <Text variant="footnote" color="textSecondary">
                  {createdLabel(entry.document.created)}
                  {entry.keptWithoutEvent ? ' · Ohne Termin' : ''}
                </Text>
              </View>
              <View style={[styles.actions, { gap: space.xs }]}>
                {entry.canSetDate ? (
                  <Button
                    label="Auf Termindatum setzen"
                    size="small"
                    onPress={() => void setDate(entry)}
                    loading={saving === entry.document.id}
                    disabled={saving !== null}
                    accessibilityLabel={`Erstelldatum auf ${eventDayLabel(event)} setzen`}
                  />
                ) : null}
                <Button
                  label="Zuordnen"
                  size="small"
                  variant="secondary"
                  disabled={saving !== null}
                  onPress={() => leaveSheet(() => openAssign(entry.document.id, event.id))}
                />
              </View>
            </View>
          ))}
          {hidden > 0 ? (
            <Button label={`Weitere Dokumente (${hidden})`} variant="secondary" size="small" onPress={() => setShowAll(true)} />
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { alignItems: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
