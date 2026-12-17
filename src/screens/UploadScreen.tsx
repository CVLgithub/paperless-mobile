import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  Banner,
  Button,
  Chip,
  GlassSurface,
  Icon,
  InsetList,
  ListRow,
  Section,
  SheetContainer,
  SheetHeader,
  Text,
  TextField,
  ToastProvider,
  useToast,
  type ToastContextValue,
} from '../components';
import type { PostDocumentFields } from '../api/types';
import { DateField } from '../features/documents/DateField';
import { parseIdParam } from '../features/documents/filterState';
import { PickerSheet } from '../features/documents/PickerSheet';
import { usePickerItems } from '../features/documents/usePickerItems';
import { formatBytes, parseDateKey, toDateKey } from '../lib/format';
import { impactLight } from '../lib/haptics';
import { useAppActions } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTaxonomy } from '../state/TaxonomyContext';
import { useTheme } from '../theme';

const LABEL_MAX = 64;

const DOCUMENT_TYPES = [
  'application/pdf',
  'image/*',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'message/rfc822',
];

interface PickedFile {
  uri: string;
  name: string;
  mimeType: string | null;
  size: number | null;
}

type Picker = 'correspondent' | 'documentType' | 'storagePath' | 'tags' | null;

/** Sheet „Hochladen“: Datei, Kamera oder Mediathek; neue Dokumente oder neue Version. */
export function UploadScreen() {
  // the root toast survives closing the sheet
  const rootToast = useToast();
  return (
    <ToastProvider inSheet>
      <UploadSheet rootToast={rootToast} />
    </ToastProvider>
  );
}

function UploadSheet({ rootToast }: { rootToast: ToastContextValue }) {
  const { colors, space, radius } = useTheme();
  const params = useLocalSearchParams<{ versionForDocId?: string }>();
  const versionForDocId = parseIdParam(params.versionForDocId);
  const { paperless } = useApi();
  const { startUpload, startVersionUpload } = useAppActions();
  const { showToast } = useToast();
  const taxonomy = useTaxonomy();
  const items = usePickerItems();

  const [file, setFile] = useState<PickedFile | null>(null);
  const [title, setTitle] = useState('');
  const [created, setCreated] = useState('');
  const [correspondent, setCorrespondent] = useState<number | null>(null);
  const [documentType, setDocumentType] = useState<number | null>(null);
  const [storagePath, setStoragePath] = useState<number | null>(null);
  const [tags, setTags] = useState<number[]>([]);
  const [versionLabel, setVersionLabel] = useState('');
  const [picker, setPicker] = useState<Picker>(null);
  const [targetTitle, setTargetTitle] = useState<string | null>(null);

  useEffect(() => {
    if (versionForDocId === null) return;
    let alive = true;
    paperless.documents
      .get(versionForDocId, { fields: 'id,title', fullPerms: false })
      .then((doc) => {
        if (alive) setTargetTitle(doc.title ?? null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [paperless, versionForDocId]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: DOCUMENT_TYPES, copyToCacheDirectory: true, multiple: false });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setFile({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? null, size: asset.size ?? null });
    } catch {
      showToast('Die Datei konnte nicht geöffnet werden.', { tone: 'error' });
    }
  };

  const pickImage = async (source: 'camera' | 'library') => {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          showToast('Kein Zugriff auf die Kamera. Bitte in den Einstellungen erlauben.', { tone: 'error' });
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: false };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType ?? 'image/jpeg';
      const extension = mimeType.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg';
      const stamp = new Date();
      const fallback = `${source === 'camera' ? 'Foto' : 'Bild'} ${toDateKey(stamp)} ${String(stamp.getHours()).padStart(2, '0')}${String(stamp.getMinutes()).padStart(2, '0')}.${extension}`;
      setFile({ uri: asset.uri, name: asset.fileName || fallback, mimeType, size: asset.fileSize ?? null });
    } catch {
      showToast(source === 'camera' ? 'Die Kamera konnte nicht geöffnet werden.' : 'Die Mediathek konnte nicht geöffnet werden.', { tone: 'error' });
    }
  };

  const createdInvalid = created.length > 0 && !parseDateKey(created);

  const submit = () => {
    if (!file) return;
    const upload = { uri: file.uri, name: file.name, mimeType: file.mimeType };
    if (versionForDocId !== null) {
      startVersionUpload(versionForDocId, upload, versionLabel.trim() || undefined);
      rootToast.showToast('Neue Version wird hochgeladen …', { icon: 'upload' });
    } else {
      const fields: PostDocumentFields = {};
      if (title.trim()) fields.title = title.trim();
      if (created && parseDateKey(created)) fields.created = created;
      if (correspondent !== null) fields.correspondent = correspondent;
      if (documentType !== null) fields.document_type = documentType;
      if (storagePath !== null) fields.storage_path = storagePath;
      if (tags.length) fields.tags = tags;
      startUpload([upload], fields);
      rootToast.showToast('Upload gestartet – Fortschritt unten in der Leiste.', { icon: 'upload' });
    }
    close();
  };

  const sources = [
    { key: 'file', label: 'Datei wählen', icon: 'file', onPress: () => void pickFile() },
    { key: 'camera', label: 'Foto aufnehmen', icon: 'camera', onPress: () => void pickImage('camera') },
    { key: 'library', label: 'Mediathek', icon: 'photo', onPress: () => void pickImage('library') },
  ];

  const isVersion = versionForDocId !== null;

  return (
    <SheetContainer
      header={
        <SheetHeader
          title={isVersion ? 'Neue Version' : 'Dokument hochladen'}
          subtitle={isVersion ? (targetTitle ?? `Dokument #${versionForDocId}`) : undefined}
          onClose={close}
          closeLabel="Abbrechen"
        />
      }
      footer={
        <Button
          label={isVersion ? 'Version hochladen' : 'Hochladen'}
          icon="upload"
          size="large"
          fullWidth
          disabled={!file || createdInvalid}
          onPress={submit}
        />
      }
    >
      <View style={[styles.sources, { gap: space.sm }]}>
        {sources.map((source) => (
          <Pressable
            key={source.key}
            onPress={() => {
              impactLight();
              source.onPress();
            }}
            accessibilityRole="button"
            accessibilityLabel={source.label}
            style={({ pressed }) => [styles.flex, { opacity: pressed ? 0.75 : 1 }]}
          >
            <GlassSurface radius={radius.lg} interactive solidFallbackColor={colors.surface} style={[styles.source, { padding: space.md, gap: space.xs }]}>
              <View style={[styles.sourceIcon, { backgroundColor: colors.accentSoft }]}>
                <Icon name={source.icon} size={22} color="accent" weight="medium" />
              </View>
              <Text variant="footnote" weight="600" align="center" numberOfLines={2}>
                {source.label}
              </Text>
            </GlassSurface>
          </Pressable>
        ))}
      </View>

      {file ? (
        <InsetList>
          <ListRow
            title={file.name}
            subtitle={[file.mimeType, file.size !== null ? formatBytes(file.size) : null].filter(Boolean).join(' · ')}
            icon={file.mimeType?.startsWith('image/') ? 'photo' : 'pdf'}
            accessory={
              <Pressable onPress={() => setFile(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Datei entfernen">
                <Icon name="close" size={14} color="textSecondary" weight="semibold" />
              </Pressable>
            }
            isLast
          />
        </InsetList>
      ) : (
        <Text variant="footnote" color="textSecondary" align="center">
          {isVersion ? 'Die Datei wird zur neuesten Version des Dokuments.' : 'PDF, Bilder und Office-Dokumente werden von Paperless verarbeitet.'}
        </Text>
      )}

      {isVersion ? (
        <TextField
          label="Versionsbezeichnung (optional)"
          value={versionLabel}
          onChangeText={(text) => setVersionLabel(text.slice(0, LABEL_MAX))}
          maxLength={LABEL_MAX}
          placeholder="z. B. Unterschriebene Fassung"
          hint={`${versionLabel.length}/${LABEL_MAX} Zeichen`}
        />
      ) : (
        <>
          <TextField label="Titel (optional)" value={title} onChangeText={setTitle} placeholder="Aus dem Dateinamen" />
          <DateField label="Ausgestellt (optional)" value={created} onChange={setCreated} />
          <Section title="Zuordnung (optional)">
            <InsetList>
              <ListRow
                title="Korrespondent"
                icon="correspondent"
                value={correspondent !== null ? taxonomy.correspondentName(correspondent) : 'Automatisch'}
                valueColor={correspondent !== null ? 'text' : 'textTertiary'}
                chevron
                onPress={() => setPicker('correspondent')}
              />
              <ListRow
                title="Dokumenttyp"
                icon="documentType"
                value={documentType !== null ? taxonomy.documentTypeName(documentType) : 'Automatisch'}
                valueColor={documentType !== null ? 'text' : 'textTertiary'}
                chevron
                onPress={() => setPicker('documentType')}
              />
              <ListRow
                title="Speicherpfad"
                icon="storagePath"
                value={storagePath !== null ? taxonomy.storagePathName(storagePath) : 'Automatisch'}
                valueColor={storagePath !== null ? 'text' : 'textTertiary'}
                chevron
                onPress={() => setPicker('storagePath')}
              />
              <ListRow
                title="Tags"
                icon="tag"
                value={tags.length ? `${tags.length} ausgewählt` : 'Automatisch'}
                valueColor={tags.length ? 'text' : 'textTertiary'}
                chevron
                onPress={() => setPicker('tags')}
                isLast
              />
            </InsetList>
          </Section>
          {tags.length ? (
            <View style={[styles.wrap, { gap: space.xs }]}>
              {tags.map((id) => {
                const tag = taxonomy.tagById(id);
                return <Chip key={id} label={tag?.name ?? `#${id}`} color={tag?.color} onRemove={() => setTags(tags.filter((x) => x !== id))} />;
              })}
            </View>
          ) : null}
          <Banner tone="info" title="Läuft im Hintergrund" message="Nach dem Hochladen kannst du weiterarbeiten – der Fortschritt erscheint unten in der Leiste." />
        </>
      )}

      <PickerSheet
        visible={picker === 'correspondent'}
        title="Korrespondent"
        items={items.correspondents}
        selected={correspondent !== null ? [correspondent] : []}
        noneLabel="Automatisch"
        onChange={([id]) => setCorrespondent(id ?? null)}
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'documentType'}
        title="Dokumenttyp"
        items={items.documentTypes}
        selected={documentType !== null ? [documentType] : []}
        noneLabel="Automatisch"
        onChange={([id]) => setDocumentType(id ?? null)}
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'storagePath'}
        title="Speicherpfad"
        items={items.storagePaths}
        selected={storagePath !== null ? [storagePath] : []}
        noneLabel="Automatisch"
        onChange={([id]) => setStoragePath(id ?? null)}
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'tags'}
        title="Tags"
        items={items.tags}
        selected={tags}
        multi
        onChange={setTags}
        onClose={() => setPicker(null)}
      />
    </SheetContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sources: { flexDirection: 'row' },
  source: { alignItems: 'center', justifyContent: 'center', minHeight: 108 },
  sourceIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
});
