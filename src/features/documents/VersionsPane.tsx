import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, EmptyState, Icon, InsetList, ListRow, Section, Text, TextField, useToast } from '../../components';
import { describeApiError } from '../../api/client';
import type { DocumentVersionInfo, PaperlessDocument } from '../../api/types';
import { formatDateTime } from '../../lib/format';
import { useAppActions } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { DocumentSearchPicker } from './DocumentSearchPicker';
import { ModalSheet } from './ModalSheet';
import { versionNumber } from './versionLabels';

export interface VersionsPaneProps {
  doc: PaperlessDocument;
  /** version shown in the preview, `null` = current */
  selectedVersionId: number | null;
  onPreviewVersion: (versionId: number | null) => void;
  /** versions changed on the server: reload the document */
  onChanged: () => void;
}

const LABEL_MAX = 64;

/** Version list (newest first) with preview, upload, merge, rename and delete. */
export function VersionsPane({ doc, selectedVersionId, onPreviewVersion, onChanged }: VersionsPaneProps) {
  const { space } = useTheme();
  const insets = useSafeAreaInsets();
  const { paperless } = useApi();
  const { invalidate, markVersionRead } = useAppActions();
  const { showToast } = useToast();
  const versions = doc.versions ?? [];
  const rootId = doc.root_document ?? doc.id;
  const latestId = versions[0]?.id;
  const [renaming, setRenaming] = useState<DocumentVersionInfo | null>(null);
  const [pickingDoc, setPickingDoc] = useState(false);
  const [busy, setBusy] = useState(false);

  // opening the versions marks the newest one as read (version inbox)
  useEffect(() => {
    if (versions.length > 1 && latestId !== undefined) markVersionRead(rootId, latestId);
  }, [versions.length, latestId, rootId, markVersionRead]);

  const afterChange = (message: string) => {
    invalidate('documents', 'versions');
    showToast(message, { tone: 'success' });
    onChanged();
  };

  const remove = (version: DocumentVersionInfo, index: number) => {
    Alert.alert('Version löschen?', `v${versionNumber(versions, index)}${version.version_label ? ` „${version.version_label}“` : ''} wird endgültig gelöscht.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await paperless.versions.delete(rootId, version.id);
            if (selectedVersionId === version.id) onPreviewVersion(null);
            afterChange('Version gelöscht');
          } catch (error) {
            showToast(describeApiError(error, 'Die Version konnte nicht gelöscht werden.'), { tone: 'error' });
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const showActions = (version: DocumentVersionInfo, index: number) => {
    Alert.alert(`Version v${versionNumber(versions, index)}`, version.version_label || undefined, [
      { text: 'Vorschau', onPress: () => onPreviewVersion(index === 0 ? null : version.id) },
      { text: 'Umbenennen', onPress: () => setRenaming(version) },
      ...(!version.is_root ? [{ text: 'Löschen', style: 'destructive' as const, onPress: () => remove(version, index) }] : []),
      { text: 'Abbrechen', style: 'cancel' as const },
    ]);
  };

  const addExisting = (picked: PaperlessDocument) => {
    Alert.alert('Als Version hinzufügen?', `„${picked.title || `Dokument #${picked.id}`}“ wird zur neuesten Version dieses Dokuments.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Hinzufügen',
        onPress: async () => {
          setBusy(true);
          try {
            await paperless.versions.mergeAsVersions([rootId, picked.id], rootId);
            afterChange('Wird als Version hinzugefügt …');
          } catch (error) {
            showToast(describeApiError(error, 'Das Dokument konnte nicht als Version hinzugefügt werden.'), { tone: 'error' });
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.flex} contentContainerStyle={{ padding: space.md, gap: space.lg, paddingBottom: space.xxl + insets.bottom }}>
      {versions.length ? (
        <InsetList>
          {versions.map((version, index) => {
            const selected = (selectedVersionId ?? latestId) === version.id;
            return (
              <ListRow
                key={version.id}
                title={version.version_label || `Version ${versionNumber(versions, index)}`}
                // "Aktuell" / "Original" in the subtitle instead of two badges next to the title
                subtitle={[index === 0 ? 'Aktuell' : null, version.is_root ? 'Original' : null, formatDateTime(version.added)].filter(Boolean).join(' · ')}
                leading={
                  <View style={styles.badgeCol}>
                    <Text variant="headline" color={selected ? 'accent' : 'text'} tabular>
                      v{versionNumber(versions, index)}
                    </Text>
                  </View>
                }
                selected={selected}
                accessory={
                  <View style={[styles.row, { gap: space.xs }]}>
                    <Pressable
                      onPress={() => showActions(version, index)}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={`Aktionen für Version ${versionNumber(versions, index)}`}
                    >
                      <Icon name="moreCircle" size={20} color="textSecondary" />
                    </Pressable>
                  </View>
                }
                onPress={() => onPreviewVersion(index === 0 ? null : version.id)}
                onLongPress={() => showActions(version, index)}
                disabled={busy}
                isLast={index === versions.length - 1}
              />
            );
          })}
        </InsetList>
      ) : (
        <EmptyState icon="versions" title="Nur eine Version" message="Neue Versionen erscheinen hier." />
      )}

      <Section title="Version hinzufügen">
        <View style={{ gap: space.xs }}>
          <Button
            label="Neue Version hochladen"
            icon="upload"
            variant="soft"
            fullWidth
            disabled={busy}
            onPress={() => router.push({ pathname: '/upload', params: { versionForDocId: String(rootId) } })}
          />
          <Button
            label="Vorhandenes Dokument wählen"
            accessibilityLabel="Bestehendes Dokument als Version hinzufügen"
            icon="versions"
            variant="secondary"
            fullWidth
            disabled={busy}
            onPress={() => setPickingDoc(true)}
          />
        </View>
      </Section>

      <RenameSheet
        version={renaming}
        onClose={() => setRenaming(null)}
        onSave={async (label) => {
          if (!renaming) return;
          await paperless.versions.rename(rootId, renaming.id, label || null);
          afterChange('Version umbenannt');
        }}
      />
      <DocumentSearchPicker
        visible={pickingDoc}
        title="Dokument als Version"
        excludeIds={[rootId, doc.id]}
        onPick={addExisting}
        onClose={() => setPickingDoc(false)}
      />
    </ScrollView>
  );
}

function RenameSheet({
  version,
  onClose,
  onSave,
}: {
  version: DocumentVersionInfo | null;
  onClose: () => void;
  onSave: (label: string) => Promise<void>;
}) {
  if (!version) return null;
  return <RenameSheetContent version={version} onClose={onClose} onSave={onSave} />;
}

function RenameSheetContent({
  version,
  onClose,
  onSave,
}: {
  version: DocumentVersionInfo;
  onClose: () => void;
  onSave: (label: string) => Promise<void>;
}) {
  const [label, setLabel] = useState(version.version_label ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(label.trim());
      onClose();
    } catch (e) {
      setError(describeApiError(e, 'Umbenennen fehlgeschlagen.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      visible
      title="Version umbenennen"
      onClose={onClose}
      footer={<Button label="Speichern" size="large" fullWidth loading={saving} onPress={() => void save()} />}
    >
      <TextField
        label="Versionsbezeichnung"
        value={label}
        onChangeText={(text) => setLabel(text.slice(0, LABEL_MAX))}
        maxLength={LABEL_MAX}
        placeholder="z. B. Korrigierte Fassung"
        autoFocus
        hint={error ?? `${label.length}/${LABEL_MAX} Zeichen – leer lassen entfernt die Bezeichnung.`}
        error={Boolean(error)}
        returnKeyType="done"
        onSubmitEditing={() => void save()}
      />
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  badgeCol: { width: 44, alignItems: 'center' },
});
