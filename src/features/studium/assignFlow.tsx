import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeApiError } from '../../api/client';
import { Icon, Text, type ToastContextValue } from '../../components';
import type { StudiumDocumentAssignment } from '../../studium/types';
import { useAppActions } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { CardModal } from './ui';

export type RenameChoice = 'rename' | 'keep';

/** "Titel anpassen?": current → proposed title, three choices. */
export function RenameConfirmModal({
  visible,
  oldTitle,
  newTitle,
  busy,
  onChoose,
  onCancel,
}: {
  visible: boolean;
  oldTitle: string;
  newTitle: string;
  busy: RenameChoice | null;
  onChoose: (choice: RenameChoice) => void;
  onCancel: () => void;
}) {
  const { colors, radius, space } = useTheme();
  return (
    <CardModal
      visible={visible}
      title="Titel anpassen?"
      onClose={onCancel}
      dismissible={busy === null}
      actions={[
        { label: 'Titel anpassen', variant: 'primary', onPress: () => onChoose('rename'), loading: busy === 'rename', disabled: busy !== null },
        { label: 'Nur Zuordnung ändern', variant: 'soft', onPress: () => onChoose('keep'), loading: busy === 'keep', disabled: busy !== null },
        { label: 'Abbrechen', variant: 'secondary', onPress: onCancel, disabled: busy !== null },
      ]}
    >
      <Text variant="subheadline" color="textSecondary">
        Der Titel kann an den gewählten Termin angepasst werden. Die Zuordnung bleibt in jedem Fall der gewählte Termin.
      </Text>
      <View
        style={{
          borderRadius: radius.sm,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.borderSubtle,
          backgroundColor: colors.surface,
          padding: space.sm,
          gap: space.xxs,
        }}
      >
        <View style={styles.line}>
          <Text variant="caption2" color="textTertiary" weight="600" style={styles.label}>
            BISHER
          </Text>
          <Text variant="mono" color="textSecondary" style={styles.flex} selectable>
            {oldTitle}
          </Text>
        </View>
        <View style={{ marginLeft: 54 }}>
          <Icon name="chevronDown" size={13} color="textTertiary" />
        </View>
        <View style={styles.line}>
          <Text variant="caption2" color="textTertiary" weight="600" style={styles.label}>
            NEU
          </Text>
          <Text variant="mono" weight="600" style={styles.flex} selectable>
            {newTitle}
          </Text>
        </View>
      </View>
      <Text variant="footnote" color="textSecondary">
        „Nur Zuordnung ändern“ behält den Titel und merkt sich den Termin manuell.
      </Text>
    </CardModal>
  );
}

export interface AssignOutcome {
  assignment: StudiumDocumentAssignment;
  titleChanged: boolean;
}

interface Question {
  eventId: number | null;
  proposed: string;
}

/**
 * Manual assignment of one document: `POST preview/` → (only if there is a
 * proposal) "Titel anpassen?" → `PUT`. Invalidates `studium` (and
 * `documents` when the title changed) after saving.
 */
export function useAssignFlow({
  documentId,
  documentTitle,
  toast,
  onDone,
}: {
  documentId: number | null;
  documentTitle: string;
  toast: ToastContextValue;
  onDone: (outcome: AssignOutcome) => void;
}) {
  const api = useApi();
  const { invalidate } = useAppActions();
  const [question, setQuestion] = useState<Question | null>(null);
  const [busy, setBusy] = useState<'preview' | RenameChoice | null>(null);

  const save = useCallback(
    async (eventId: number | null, rename: boolean) => {
      if (documentId === null) return;
      setBusy(rename ? 'rename' : 'keep');
      try {
        const assignment = await api.studium.documentAssignment.set(documentId, eventId, rename);
        invalidate(...(rename ? (['studium', 'documents'] as const) : (['studium'] as const)));
        setQuestion(null);
        onDone({ assignment, titleChanged: rename });
      } catch (error) {
        toast.showToast(describeApiError(error, 'Die Zuordnung konnte nicht gespeichert werden.'), { tone: 'error' });
      } finally {
        setBusy(null);
      }
    },
    [api, documentId, invalidate, onDone, toast],
  );

  /** Starts the flow for an event (`null` = "Ohne Termin lassen"). */
  const start = useCallback(
    async (eventId: number | null) => {
      if (documentId === null) return;
      setBusy('preview');
      let proposed: string | null = null;
      try {
        const preview = await api.studium.documentAssignment.preview(documentId, eventId);
        proposed = preview?.proposed_title ?? null;
      } catch (error) {
        setBusy(null);
        toast.showToast(describeApiError(error, 'Der Titelvorschlag konnte nicht geladen werden.'), { tone: 'error' });
        return;
      }
      if (proposed === null) {
        await save(eventId, false);
        return;
      }
      setBusy(null);
      setQuestion({ eventId, proposed });
    },
    [api, documentId, save, toast],
  );

  const modal = (
    <RenameConfirmModal
      visible={question !== null}
      oldTitle={documentTitle}
      newTitle={question?.proposed ?? ''}
      busy={busy === 'rename' || busy === 'keep' ? busy : null}
      onChoose={(choice) => {
        if (question) void save(question.eventId, choice === 'rename');
      }}
      onCancel={() => setQuestion(null)}
    />
  );

  return { start, busy, modal, questionOpen: question !== null };
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  label: { width: 44 },
});
