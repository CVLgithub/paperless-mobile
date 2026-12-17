import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Button, InsetList, ListRow, Section, Text } from '../../components';
import { describeApiError } from '../../api/client';
import type { PaperlessDocument } from '../../api/types';
import { useAppActions } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { ModalSheet } from './ModalSheet';
import { PickerSheet } from './PickerSheet';
import { usePickerItems } from './usePickerItems';

export interface BulkEditSheetProps {
  visible: boolean;
  ids: readonly number[];
  /** loaded documents (titles for the root choice) */
  documents: ReadonlyMap<number, PaperlessDocument>;
  onClose: () => void;
  /** after a successful action (the screen clears the selection, shows the toast) */
  onDone: (message: string) => void;
}

type Picker = 'addTags' | 'removeTags' | 'correspondent' | 'documentType' | 'storagePath' | null;

/** Actions for the multi-selection: metadata, merge, rotate, trash. */
export function BulkEditSheet(props: BulkEditSheetProps) {
  if (!props.visible) return null;
  return <BulkEditSheetContent {...props} />;
}

function BulkEditSheetContent({ visible, ids, documents, onClose, onDone }: BulkEditSheetProps) {
  const { space } = useTheme();
  const { paperless } = useApi();
  const { invalidate } = useAppActions();
  const items = usePickerItems();
  const [picker, setPicker] = useState<Picker>(null);
  const [choosingRoot, setChoosingRoot] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const count = ids.length;
  const list = [...ids];

  const run = async (label: string, action: () => Promise<unknown>, message: string) => {
    setBusy(label);
    setError(null);
    try {
      await action();
      invalidate('documents', 'versions', 'studium');
      onDone(message);
      onClose();
    } catch (e) {
      setError(describeApiError(e, 'Die Aktion ist fehlgeschlagen.'));
    } finally {
      setBusy(null);
    }
  };

  const plural = count === 1 ? '1 Dokument' : `${count} Dokumente`;

  const confirmTrash = () => {
    Alert.alert('In den Papierkorb?', `${plural} in den Papierkorb verschieben?`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'In Papierkorb',
        style: 'destructive',
        onPress: () => void run('trash', () => paperless.bulk.delete(list), `${plural} im Papierkorb`),
      },
    ]);
  };

  const docTitle = (id: number) => documents.get(id)?.title || `Dokument #${id}`;

  return (
    <ModalSheet
      visible={visible}
      title={choosingRoot ? 'Hauptdokument wählen' : 'Auswahl bearbeiten'}
      subtitle={`${plural} ausgewählt`}
      onClose={onClose}
      leading={
        choosingRoot ? <Button label="Zurück" variant="plain" size="small" onPress={() => setChoosingRoot(false)} /> : undefined
      }
    >
      {error ? (
        <Text variant="footnote" color="danger">
          {error}
        </Text>
      ) : null}
      {busy ? (
        <View style={[styles.busy, { gap: space.xs }]}>
          <ActivityIndicator />
          <Text variant="footnote" color="textSecondary">
            Wird ausgeführt …
          </Text>
        </View>
      ) : null}

      {choosingRoot ? (
        <Section
          title="Hauptdokument"
          footer="Die übrigen Dokumente werden zu Versionen dieses Dokuments."
        >
          <InsetList>
            {list.map((id, index) => (
              <ListRow
                key={id}
                title={docTitle(id)}
                subtitle={index === 0 ? 'Zuerst ausgewählt' : undefined}
                icon="versions"
                disabled={Boolean(busy)}
                onPress={() =>
                  void run(
                    'versions',
                    () => paperless.versions.mergeAsVersions([id, ...list.filter((x) => x !== id)], id),
                    'Als Versionen zusammengeführt',
                  )
                }
                isLast={index === list.length - 1}
              />
            ))}
          </InsetList>
        </Section>
      ) : (
        <>
          <Section title="Metadaten">
            <InsetList>
              <ListRow title="Tags hinzufügen" icon="tag" chevron disabled={Boolean(busy)} onPress={() => setPicker('addTags')} />
              <ListRow title="Tags entfernen" icon="tag" chevron disabled={Boolean(busy)} onPress={() => setPicker('removeTags')} />
              <ListRow title="Korrespondent setzen" icon="correspondent" chevron disabled={Boolean(busy)} onPress={() => setPicker('correspondent')} />
              <ListRow title="Dokumenttyp setzen" icon="documentType" chevron disabled={Boolean(busy)} onPress={() => setPicker('documentType')} />
              <ListRow
                title="Speicherpfad setzen"
                icon="storagePath"
                chevron
                isLast
                disabled={Boolean(busy)}
                onPress={() => setPicker('storagePath')}
              />
            </InsetList>
          </Section>

          <Section title="Dokumente">
            <InsetList>
              <ListRow
                title="Zusammenführen"
                subtitle="Neues PDF aus den ausgewählten Dokumenten"
                icon="merge"
                chevron
                disabled={count < 2 || Boolean(busy)}
                onPress={() => {
                  onClose();
                  router.push({ pathname: '/merge', params: { ids: list.join(',') } });
                }}
              />
              <ListRow
                title="Als Versionen zusammenführen"
                subtitle="Ein Dokument behalten, die anderen werden Versionen"
                icon="versions"
                chevron
                disabled={count < 2 || Boolean(busy)}
                onPress={() => setChoosingRoot(true)}
              />
              <ListRow
                title="Drehen (90°)"
                icon="rotate"
                disabled={Boolean(busy)}
                onPress={() => void run('rotate', () => paperless.bulk.rotate(list, 90), `${plural} werden gedreht`)}
                isLast
              />
            </InsetList>
          </Section>

          <Section>
            <InsetList>
              <ListRow title="In Papierkorb" icon="trash" destructive disabled={Boolean(busy)} onPress={confirmTrash} isLast />
            </InsetList>
          </Section>
        </>
      )}

      <PickerSheet
        visible={picker === 'addTags'}
        title="Tags hinzufügen"
        items={items.tags}
        selected={[]}
        multi
        onChange={(tags) => {
          if (tags.length)
            void run('tags', () => paperless.bulk.edit(list, 'modify_tags', { add_tags: tags, remove_tags: [] }), 'Tags hinzugefügt');
        }}
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'removeTags'}
        title="Tags entfernen"
        items={items.tags}
        selected={[]}
        multi
        onChange={(tags) => {
          if (tags.length)
            void run('tags', () => paperless.bulk.edit(list, 'modify_tags', { add_tags: [], remove_tags: tags }), 'Tags entfernt');
        }}
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'correspondent'}
        title="Korrespondent"
        items={items.correspondents}
        selected={[]}
        noneLabel="Korrespondent entfernen"
        onChange={([id]) =>
          void run(
            'correspondent',
            () => paperless.bulk.edit(list, 'set_correspondent', { correspondent: id ?? null }),
            id ? 'Korrespondent gesetzt' : 'Korrespondent entfernt',
          )
        }
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'documentType'}
        title="Dokumenttyp"
        items={items.documentTypes}
        selected={[]}
        noneLabel="Dokumenttyp entfernen"
        onChange={([id]) =>
          void run(
            'type',
            () => paperless.bulk.edit(list, 'set_document_type', { document_type: id ?? null }),
            id ? 'Dokumenttyp gesetzt' : 'Dokumenttyp entfernt',
          )
        }
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'storagePath'}
        title="Speicherpfad"
        items={items.storagePaths}
        selected={[]}
        noneLabel="Speicherpfad entfernen"
        onChange={([id]) =>
          void run(
            'path',
            () => paperless.bulk.edit(list, 'set_storage_path', { storage_path: id ?? null }),
            id ? 'Speicherpfad gesetzt' : 'Speicherpfad entfernt',
          )
        }
        onClose={() => setPicker(null)}
      />
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  busy: { flexDirection: 'row', alignItems: 'center' },
});
