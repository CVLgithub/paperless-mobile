import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import * as Sharing from 'expo-sharing';
import { Paths } from 'expo-file-system';
import { EmptyState, GlassPill, SegmentedControl, Text } from '../../components';
import { describeApiError } from '../../api/client';
import type { PaperlessDocument } from '../../api/types';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { PickerSheet } from './PickerSheet';
import { versionDisplayLabel } from './versionLabels';

export interface PdfPreviewPaneProps {
  doc: PaperlessDocument;
  /** shown version, `null` = current */
  versionId: number | null;
  onVersionChange: (versionId: number | null) => void;
}

function extensionOf(name: string | null | undefined): string {
  const match = /\.([a-z0-9]{1,8})$/i.exec(name ?? '');
  return match ? match[1].toLowerCase() : 'pdf';
}

/**
 * Preview of the archived (or original) file: downloaded with the session
 * token into the cache and shown in WKWebView (native PDF rendering with
 * pinch zoom). Images are shown directly. Share opens the system sheet
 * (QuickLook, Files, AirDrop …).
 */
export function PdfPreviewPane({ doc, versionId, onVersionChange }: PdfPreviewPaneProps) {
  const { colors, space } = useTheme();
  const { client } = useApi();
  const versions = useMemo(() => doc.versions ?? [], [doc.versions]);
  const hasArchive = doc.archived_file_name !== null && doc.archived_file_name !== undefined && doc.archived_file_name !== '';
  const isImage = (doc.mime_type ?? '').startsWith('image/');
  const [original, setOriginal] = useState(!hasArchive);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [nonce, setNonce] = useState(0);
  const useOriginal = original || !hasArchive;
  const showImage = isImage && useOriginal;

  const query = useMemo(
    () => ({ original: useOriginal ? 'true' : undefined, version: versionId ?? undefined }),
    [useOriginal, versionId],
  );
  const key = `${doc.id}|${versionId ?? ''}|${useOriginal ? 'o' : 'a'}|${nonce}`;
  const filename = `vorschau-${doc.id}${versionId ? `-v${versionId}` : ''}${useOriginal ? '-original' : ''}.${useOriginal ? extensionOf(doc.original_file_name) : 'pdf'}`;
  const [file, setFile] = useState<{ key: string; uri: string | null; error: string | null }>({ key: '', uri: null, error: null });

  useEffect(() => {
    if (showImage) return;
    let alive = true;
    client
      .downloadToCache(`/api/documents/${doc.id}/preview/`, filename, query)
      .then((uri) => {
        if (alive) setFile({ key, uri, error: null });
      })
      .catch((error) => {
        if (alive) setFile({ key, uri: null, error: describeApiError(error, 'Die Vorschau konnte nicht geladen werden.') });
      });
    return () => {
      alive = false;
    };
  }, [client, doc.id, filename, query, key, showImage]);

  const imageSource = useMemo(() => {
    if (!showImage) return null;
    try {
      return { uri: client.url(`/api/documents/${doc.id}/preview/`, query), headers: client.authHeaders() };
    } catch {
      return null;
    }
  }, [client, doc.id, query, showImage]);

  const ready = file.key === key;
  const [shareError, setShareError] = useState<string | null>(null);
  const share = async () => {
    setShareError(null);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        setShareError('Teilen ist auf diesem Gerät nicht verfügbar.');
        return;
      }
      const uri = ready && file.uri ? file.uri : await client.downloadToCache(`/api/documents/${doc.id}/preview/`, filename, query);
      await Sharing.shareAsync(uri, {
        mimeType: useOriginal ? (doc.mime_type ?? undefined) : 'application/pdf',
        UTI: useOriginal ? undefined : 'com.adobe.pdf',
        dialogTitle: doc.title,
      });
    } catch (error) {
      setShareError(describeApiError(error, 'Teilen fehlgeschlagen.'));
    }
  };

  const versionIndex = versionId ? versions.findIndex((v) => v.id === versionId) : 0;
  const versionLabel = versions.length > 1 ? versionDisplayLabel(versions, Math.max(0, versionIndex)) : null;

  return (
    <View style={styles.flex}>
      <View style={[styles.controls, { paddingHorizontal: space.md, paddingVertical: space.xs, gap: space.xs }]}>
        {versionLabel ? (
          <GlassPill label={versionLabel} icon="versions" onPress={() => setPickerOpen(true)} accessibilityLabel={`Version: ${versionLabel}. Andere Version wählen`} />
        ) : null}
        {hasArchive ? (
          <SegmentedControl<'archive' | 'original'>
            options={[
              { value: 'archive', label: 'Archiv' },
              { value: 'original', label: 'Original' },
            ]}
            value={original ? 'original' : 'archive'}
            onChange={(value) => setOriginal(value === 'original')}
            style={styles.flex}
          />
        ) : (
          <View style={styles.flex} />
        )}
        <GlassPill label="Teilen" icon="share" onPress={() => void share()} accessibilityLabel="Teilen oder in QuickLook öffnen" />
      </View>
      {shareError ? (
        <Text variant="footnote" color="danger" style={{ paddingHorizontal: space.md }}>
          {shareError}
        </Text>
      ) : null}

      <View style={[styles.flex, { backgroundColor: colors.viewerCanvas }]}>
        {showImage && imageSource ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.flexGrow}
            maximumZoomScale={5}
            minimumZoomScale={1}
            centerContent
          >
            <Image source={imageSource} style={styles.image} resizeMode="contain" accessibilityLabel={doc.title} />
          </ScrollView>
        ) : !ready ? (
          <View style={[styles.flex, styles.center]}>
            <ActivityIndicator color={colors.textSecondary} />
            <Text variant="footnote" color="textSecondary" style={{ marginTop: space.xs }}>
              Vorschau wird geladen …
            </Text>
          </View>
        ) : file.error || !file.uri ? (
          <EmptyState
            icon="error"
            title="Keine Vorschau"
            message={file.error ?? undefined}
            actionLabel="Erneut versuchen"
            onAction={() => setNonce((n) => n + 1)}
          />
        ) : (
          <WebView
            key={file.uri}
            source={{ uri: file.uri }}
            originWhitelist={['*']}
            allowFileAccess
            allowingReadAccessToURL={Paths.cache.uri}
            style={[styles.flex, { backgroundColor: colors.viewerCanvas }]}
            containerStyle={{ backgroundColor: colors.viewerCanvas }}
            startInLoadingState
            renderLoading={() => (
              <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.viewerCanvas }]}>
                <ActivityIndicator color={colors.textSecondary} />
              </View>
            )}
            onError={() => setFile((prev) => ({ ...prev, uri: null, error: 'Die Datei kann hier nicht angezeigt werden. Über „Teilen“ öffnen.' }))}
          />
        )}
      </View>

      <PickerSheet
        visible={pickerOpen}
        title="Version anzeigen"
        items={versions.map((version, index) => ({
          id: version.id,
          label: versionDisplayLabel(versions, index),
          subtitle: version.version_label || undefined,
        }))}
        selected={[versionId ?? versions[0]?.id ?? -1]}
        allowNone={false}
        onChange={([id]) => onVersionChange(id === versions[0]?.id ? null : (id ?? null))}
        onClose={() => setPickerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexGrow: { flexGrow: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center' },
  image: { flex: 1, width: '100%', minHeight: 400 },
});
