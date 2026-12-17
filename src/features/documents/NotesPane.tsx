import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, EmptyState, Icon, SegmentedControl, StatusBadge, Text, TextField, useToast } from '../../components';
import { describeApiError } from '../../api/client';
import type { DocumentNote, NoteFormat } from '../../api/types';
import { formatDateTime } from '../../lib/format';
import { useAppState } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';

function noteAuthor(note: DocumentNote): string {
  const user = note.user;
  if (!user) return 'Unbekannt';
  if (typeof user === 'number') return `Benutzer #${user}`;
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ');
  return name || user.username;
}

/** Notes of a document: list, add (plain / Markdown), delete. */
export function NotesPane({ documentId }: { documentId: number }) {
  const { colors, space, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const { client, paperless } = useApi();
  const { invalidate } = useAppState();
  const { showToast } = useToast();
  const [notes, setNotes] = useState<DocumentNote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [format, setFormat] = useState<NoteFormat>('plain');
  const [saving, setSaving] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    paperless.documents.notes
      .list(documentId)
      .then((list) => {
        if (!alive) return;
        setNotes(Array.isArray(list) ? list : []);
        setError(null);
      })
      .catch((e) => {
        if (alive) setError(describeApiError(e, 'Notizen konnten nicht geladen werden.'));
      });
    return () => {
      alive = false;
    };
  }, [paperless, documentId, nonce]);

  const add = async () => {
    const text = draft.trim();
    if (!text) return;
    setSaving(true);
    try {
      const list =
        format === 'plain'
          ? await paperless.documents.notes.add(documentId, text)
          : await client.post<DocumentNote[]>(`/api/documents/${documentId}/notes/`, { note: text, format });
      setNotes(Array.isArray(list) ? list : notes);
      setDraft('');
      invalidate('documents');
      showToast('Notiz hinzugefügt', { tone: 'success' });
    } catch (e) {
      showToast(describeApiError(e, 'Die Notiz konnte nicht gespeichert werden.'), { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const remove = (note: DocumentNote) => {
    Alert.alert('Notiz löschen?', 'Die Notiz wird endgültig gelöscht.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          try {
            const list = await paperless.documents.notes.delete(documentId, note.id);
            setNotes(Array.isArray(list) ? list : (notes ?? []).filter((n) => n.id !== note.id));
            invalidate('documents');
          } catch (e) {
            showToast(describeApiError(e, 'Die Notiz konnte nicht gelöscht werden.'), { tone: 'error' });
          }
        },
      },
    ]);
  };

  const sorted = [...(notes ?? [])].sort((a, b) => (b.created ?? '').localeCompare(a.created ?? ''));

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ padding: space.md, gap: space.md, paddingBottom: space.xxl + insets.bottom }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View style={{ gap: space.xs }}>
          <TextField
            label="Neue Notiz"
            value={draft}
            onChangeText={setDraft}
            multiline
            placeholder={format === 'markdown' ? '**Markdown** ist erlaubt' : 'Notiz schreiben …'}
          />
          <View style={[styles.row, { gap: space.xs }]}>
            <SegmentedControl<NoteFormat>
              options={[
                { value: 'plain', label: 'Text' },
                { value: 'markdown', label: 'Markdown' },
              ]}
              value={format}
              onChange={setFormat}
              style={styles.flex}
            />
            <Button label="Hinzufügen" icon="add" size="small" onPress={() => void add()} loading={saving} disabled={!draft.trim()} />
          </View>
        </View>

        {error ? <EmptyState icon="error" title="Fehler" message={error} actionLabel="Erneut versuchen" onAction={() => setNonce((n) => n + 1)} /> : null}
        {!notes && !error ? <ActivityIndicator /> : null}
        {notes && !sorted.length ? <EmptyState icon="notes" title="Keine Notizen" message="Notizen sind für alle mit Zugriff auf das Dokument sichtbar." /> : null}

        {sorted.map((note) => (
          <View
            key={note.id}
            style={[styles.note, { backgroundColor: colors.surface, borderRadius: radius.md, padding: space.sm, gap: space.xs, borderColor: colors.borderSubtle }]}
          >
            <View style={[styles.row, { gap: space.xs }]}>
              <Icon name="user" size={14} color="textSecondary" />
              <Text variant="footnote" weight="600" style={styles.flex} numberOfLines={1}>
                {noteAuthor(note)}
              </Text>
              {note.format === 'markdown' ? <StatusBadge label="Markdown" /> : null}
              <Text variant="caption1" color="textSecondary" tabular>
                {formatDateTime(note.created)}
              </Text>
              <Pressable onPress={() => remove(note)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Notiz löschen">
                <Icon name="trash" size={15} color="danger" />
              </Pressable>
            </View>
            <Text variant="subheadline" selectable>
              {note.note}
            </Text>
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  note: { borderWidth: StyleSheet.hairlineWidth },
});
