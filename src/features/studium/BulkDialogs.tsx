import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, Text } from '../../components';
import type { StudiumManualAssignment, StudiumProblemItem } from '../../studium/types';
import { useAppActions } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { renameErrorMessage, resetErrorMessage } from './logic';
import { CardModal, ProgressBar, type CardModalAction } from './ui';

interface BulkError {
  documentId: number;
  title: string;
  message: string;
}

// ---------------------------------------------------------------------------
// "Alle Titel anpassen"
// ---------------------------------------------------------------------------

interface RenameEntry {
  documentId: number;
  title: string;
  /** `null`: there is nothing the title could be changed to */
  proposed: string | null;
  previewFailed: boolean;
}

type RenamePhase = 'idle' | 'preview' | 'confirm' | 'running' | 'done';

/**
 * Loads a proposal per document (one after the other), shows "alt → neu",
 * then renames one after the other and reports what failed. Not closable
 * while titles are being written.
 */
export function useBulkRename() {
  const api = useApi();
  const { invalidate } = useAppActions();
  const { space } = useTheme();
  const [phase, setPhase] = useState<RenamePhase>('idle');
  const [total, setTotal] = useState(0);
  const [progress, setProgress] = useState(0);
  const [entries, setEntries] = useState<RenameEntry[]>([]);
  const [renamed, setRenamed] = useState(0);
  const [errors, setErrors] = useState<BulkError[]>([]);

  const open = async (items: StudiumProblemItem[]) => {
    setPhase('preview');
    setTotal(items.length);
    setProgress(0);
    setEntries([]);
    setRenamed(0);
    setErrors([]);
    const result: RenameEntry[] = [];
    for (const item of items) {
      try {
        const preview = await api.studium.documentAssignment.preview(item.document.id, item.event?.id ?? null);
        result.push({ documentId: item.document.id, title: item.document.title, proposed: preview?.proposed_title ?? null, previewFailed: false });
      } catch {
        result.push({ documentId: item.document.id, title: item.document.title, proposed: null, previewFailed: true });
      }
      setProgress((n) => n + 1);
    }
    setEntries(result);
    setProgress(0);
    setPhase('confirm');
  };

  const renameable = entries.filter((e) => e.proposed !== null);
  const skipped = entries.filter((e) => e.proposed === null);

  const start = async () => {
    if (phase !== 'confirm' || !renameable.length) return;
    setPhase('running');
    let done = 0;
    for (const entry of renameable) {
      try {
        await api.studium.documentAssignment.rename(entry.documentId);
        done++;
        setRenamed(done);
      } catch (error) {
        setErrors((list) => [...list, { documentId: entry.documentId, title: entry.title, message: renameErrorMessage(error) }]);
      }
      setProgress((n) => n + 1);
    }
    if (done > 0) invalidate('studium', 'documents');
    setPhase('done');
  };

  const close = () => {
    if (phase === 'running') return;
    setPhase('idle');
  };

  const actions: CardModalAction[] =
    phase === 'done'
      ? [{ label: 'Fertig', variant: 'primary', onPress: close }]
      : [
          {
            label: renameable.length === 1 ? '1 Titel anpassen' : `${renameable.length} Titel anpassen`,
            variant: 'primary',
            onPress: () => void start(),
            disabled: phase !== 'confirm' || renameable.length === 0,
            loading: phase === 'running',
          },
          { label: 'Abbrechen', variant: 'secondary', onPress: close, disabled: phase === 'running' },
        ];

  const modal = (
    <CardModal visible={phase !== 'idle'} title="Alle Titel anpassen" onClose={close} dismissible={phase !== 'running'} actions={actions}>
      {phase === 'preview' ? (
        <>
          <Text variant="subheadline" color="textSecondary">{`Vorschläge werden geladen … ${progress} von ${total}`}</Text>
          <ProgressBar value={progress} max={total} />
        </>
      ) : null}
      {phase === 'confirm' ? (
        <>
          <Text variant="subheadline" color="textSecondary">
            {renameable.length > 0
              ? 'Die Zuordnungen bleiben, nur die Titel werden geändert.'
              : 'Es gibt keinen Titel, der angepasst werden kann.'}
          </Text>
          {renameable.map((entry) => (
            <View key={entry.documentId} style={{ gap: 2 }}>
              <Text variant="footnote" color="textSecondary" numberOfLines={2}>
                {entry.title}
              </Text>
              <View style={[styles.row, { gap: space.xxs }]}>
                <Icon name="chevronRight" size={10} color="textTertiary" />
                <Text variant="footnote" weight="600" numberOfLines={2} style={styles.flex} accessibilityLabel={`wird zu ${entry.proposed}`}>
                  {entry.proposed}
                </Text>
              </View>
            </View>
          ))}
          {skipped.length > 0 ? (
            <>
              <Text variant="subheadline" weight="600">{`Wird übersprungen (${skipped.length})`}</Text>
              {skipped.map((entry) => (
                <Text key={entry.documentId} variant="footnote" color="textSecondary">
                  {`${entry.title} – ${entry.previewFailed ? 'Vorschlag konnte nicht geladen werden' : 'kein Vorschlag'}`}
                </Text>
              ))}
            </>
          ) : null}
        </>
      ) : null}
      {phase === 'running' ? (
        <>
          <Text variant="subheadline" color="textSecondary">{`Titel werden angepasst … ${progress} von ${renameable.length}`}</Text>
          <ProgressBar value={progress} max={renameable.length} />
        </>
      ) : null}
      {phase === 'done' ? (
        <>
          <Text variant="subheadline">{`${renamed} von ${renameable.length} Titeln angepasst.`}</Text>
          {skipped.length > 0 ? (
            <Text variant="subheadline" color="textSecondary">{`${skipped.length} ohne Vorschlag übersprungen.`}</Text>
          ) : null}
          <ErrorList errors={errors} />
        </>
      ) : null}
    </CardModal>
  );

  return { open, modal };
}

// ---------------------------------------------------------------------------
// "Alle zurücksetzen, bei denen automatisch dasselbe herauskommt"
// ---------------------------------------------------------------------------

type ResetPhase = 'idle' | 'loading' | 'failed' | 'confirm' | 'running' | 'done';

/**
 * Loads the current manual list first (never resets on the basis of an old
 * list), asks, then resets one after the other and reports what failed.
 */
export function useBulkReset() {
  const api = useApi();
  const { invalidate } = useAppActions();
  const [phase, setPhase] = useState<ResetPhase>('idle');
  const [entries, setEntries] = useState<StudiumManualAssignment[]>([]);
  const [progress, setProgress] = useState(0);
  const [reset, setReset] = useState(0);
  const [errors, setErrors] = useState<BulkError[]>([]);

  const open = async () => {
    setPhase('loading');
    setProgress(0);
    setReset(0);
    setErrors([]);
    try {
      const items = await api.studium.manualAssignments();
      setEntries(items.filter((item) => item.same));
      setPhase('confirm');
    } catch {
      setPhase('failed');
    }
  };

  const start = async () => {
    if (phase !== 'confirm' || !entries.length) return;
    setPhase('running');
    let done = 0;
    for (const entry of entries) {
      try {
        await api.studium.documentAssignment.reset(entry.document.id);
        done++;
        setReset(done);
      } catch (error) {
        setErrors((list) => [...list, { documentId: entry.document.id, title: entry.document.title, message: resetErrorMessage(error) }]);
      }
      setProgress((n) => n + 1);
    }
    if (done > 0) invalidate('studium');
    setPhase('done');
  };

  const close = () => {
    if (phase === 'running') return;
    setPhase('idle');
  };

  const actions: CardModalAction[] =
    phase === 'done' || phase === 'failed'
      ? [{ label: 'Schließen', variant: 'primary', onPress: close }]
      : [
          {
            label: `${entries.length} zurücksetzen`,
            variant: 'primary',
            onPress: () => void start(),
            disabled: phase !== 'confirm' || entries.length === 0,
            loading: phase === 'running' || phase === 'loading',
          },
          { label: 'Abbrechen', variant: 'secondary', onPress: close, disabled: phase === 'running' },
        ];

  const modal = (
    <CardModal visible={phase !== 'idle'} title="Zurück auf automatisch" onClose={close} dismissible={phase !== 'running'} actions={actions}>
      {phase === 'loading' ? <Text variant="subheadline" color="textSecondary">Zuordnungen werden geprüft …</Text> : null}
      {phase === 'failed' ? <Text variant="subheadline" color="danger">Die Zuordnungen konnten nicht geladen werden.</Text> : null}
      {phase === 'confirm' ? (
        entries.length > 0 ? (
          <>
            <Text variant="subheadline" color="textSecondary">
              Bei diesen Dokumenten kommt automatisch dasselbe heraus. Termin und Titel bleiben, nur die Zuordnung ist danach nicht mehr manuell.
            </Text>
            {entries.map((entry) => (
              <View key={entry.document.id}>
                <Text variant="footnote" weight="600" numberOfLines={2}>
                  {entry.document.title}
                </Text>
                <Text variant="footnote" color="textSecondary">
                  {entry.automatic.label ?? 'ohne Termin'}
                </Text>
              </View>
            ))}
          </>
        ) : (
          <Text variant="subheadline" color="textSecondary">
            Es gibt keine Zuordnung mehr, bei der automatisch dasselbe herauskommt.
          </Text>
        )
      ) : null}
      {phase === 'running' ? (
        <>
          <Text variant="subheadline" color="textSecondary">{`Wird zurückgesetzt … ${progress} von ${entries.length}`}</Text>
          <ProgressBar value={progress} max={entries.length} />
        </>
      ) : null}
      {phase === 'done' ? (
        <>
          <Text variant="subheadline">{`${reset} von ${entries.length} auf automatisch gesetzt.`}</Text>
          <ErrorList errors={errors} />
        </>
      ) : null}
    </CardModal>
  );

  return { open, modal };
}

function ErrorList({ errors }: { errors: BulkError[] }) {
  const { colors, radius, space } = useTheme();
  if (!errors.length) return null;
  return (
    <View style={{ backgroundColor: colors.dangerSoft, borderRadius: radius.sm, padding: space.sm, gap: space.xxs }} accessibilityRole="alert">
      <Text variant="subheadline" weight="700" color="danger">{`${errors.length} fehlgeschlagen:`}</Text>
      {errors.map((error) => (
        <Text key={error.documentId} variant="footnote" color="danger">
          {`${error.title} – ${error.message}`}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
