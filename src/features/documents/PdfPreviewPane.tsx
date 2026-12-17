import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { WebView } from 'react-native-webview';
import * as Sharing from 'expo-sharing';
import { EmptyState, GlassPill, SegmentedControl, Text } from '../../components';
import { describeApiError } from '../../api/client';
import type { PaperlessDocument } from '../../api/types';
import { getOrDownloadPreview, peekCachedPreviewUri, previewCacheRootUri } from '../../lib/fileCache';
import { useApi, useSessionScope } from '../../state/AuthContext';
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

function revisionFor(doc: PaperlessDocument, versionId: number | null): string {
  if (versionId !== null) {
    const matched = (doc.versions ?? []).find((v) => v.id === versionId);
    if (matched) return matched.checksum || matched.added || String(matched.id);
  }
  return doc.versions?.[0]?.checksum || doc.checksum || doc.modified || '';
}

/**
 * Preview of the archived (or original) file: cached on disk with LRU eviction
 * per `(account, docId, version, mode, revision)` and shown in WKWebView
 * (native PDF rendering with pinch zoom). Images use `expo-image` memory+disk
 * caching. Share opens the system sheet (QuickLook, Files, AirDrop …).
 */
export function PdfPreviewPane({ doc, versionId, onVersionChange }: PdfPreviewPaneProps) {
  const { colors, space } = useTheme();
  const { client } = useApi();
  const scope = useSessionScope();
  const versions = useMemo(() => doc.versions ?? [], [doc.versions]);
  const hasArchive = doc.archived_file_name !== null && doc.archived_file_name !== undefined && doc.archived_file_name !== '';
  const isImage = (doc.mime_type ?? '').startsWith('image/');
  const [original, setOriginal] = useState(!hasArchive);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [nonce, setNonce] = useState(0);
  const useOriginal = original || !hasArchive;
  const showImage = isImage && useOriginal;

  const revision = revisionFor(doc, versionId);
  const extension = useOriginal ? extensionOf(doc.original_file_name) : 'pdf';
  const cacheOptions = useMemo(
    () => ({ versionId, original: useOriginal, revision, extension }),
    [versionId, useOriginal, revision, extension],
  );
  const query = useMemo(
    () => ({
      original: useOriginal ? 'true' : undefined,
      version: versionId ?? undefined,
      v: revision || undefined,
    }),
    [useOriginal, versionId, revision],
  );
  const key = `${scope}|${doc.id}|${versionId ?? ''}|${useOriginal ? 'o' : 'a'}|${revision}|${nonce}`;

  // Synchronous disk-cache lookup: instant render when reopening or switching detail tabs.
  const cachedUri = !showImage && nonce === 0 ? peekCachedPreviewUri(scope, doc.id, cacheOptions) : null;
  const [file, setFile] = useState<{ key: string; uri: string | null; error: string | null }>(() =>
    cachedUri ? { key, uri: cachedUri, error: null } : { key: '', uri: null, error: null },
  );

  useEffect(() => {
    if (showImage) return;
    if (nonce === 0 && cachedUri) return;
    let alive = true;
    getOrDownloadPreview(client, scope, doc.id, { ...cacheOptions, force: nonce > 0 })
      .then((uri) => {
        if (alive) setFile({ key, uri, error: null });
      })
      .catch((error) => {
        if (alive) setFile({ key, uri: null, error: describeApiError(error, 'Die Vorschau konnte nicht geladen werden.') });
      });
    return () => {
      alive = false;
    };
  }, [client, scope, doc.id, cacheOptions, key, showImage, nonce, cachedUri]);

  const imageSource = useMemo(() => {
    if (!showImage) return null;
    try {
      return { uri: client.url(`/api/documents/${doc.id}/preview/`, query), headers: client.authHeaders() };
    } catch {
      return null;
    }
  }, [client, doc.id, query, showImage]);

  const resolvedUri = file.key === key ? file.uri : cachedUri;
  const resolvedError = file.key === key ? file.error : null;
  const ready = resolvedUri !== null || resolvedError !== null;
  const [shareError, setShareError] = useState<string | null>(null);

  const share = async () => {
    setShareError(null);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        setShareError('Teilen ist auf diesem Gerät nicht verfügbar.');
        return;
      }
      const uri = resolvedUri ?? (await getOrDownloadPreview(client, scope, doc.id, cacheOptions));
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
            <Image
              source={imageSource}
              cachePolicy="memory-disk"
              contentFit="contain"
              style={styles.image}
              accessibilityLabel={doc.title}
            />
          </ScrollView>
        ) : !ready ? (
          <View style={[styles.flex, styles.center]}>
            <ActivityIndicator color={colors.textSecondary} />
            <Text variant="footnote" color="textSecondary" style={{ marginTop: space.xs }}>
              Vorschau wird geladen …
            </Text>
          </View>
        ) : resolvedError || !resolvedUri ? (
          <EmptyState
            icon="error"
            title="Keine Vorschau"
            message={resolvedError ?? undefined}
            actionLabel="Erneut versuchen"
            onAction={() => setNonce((n) => n + 1)}
          />
        ) : (
          <WebView
            key={resolvedUri}
            source={{ uri: resolvedUri }}
            originWhitelist={['*']}
            allowFileAccess
            allowingReadAccessToURL={previewCacheRootUri()}
            style={[styles.flex, { backgroundColor: colors.viewerCanvas }]}
            containerStyle={{ backgroundColor: colors.viewerCanvas }}
            startInLoadingState
            renderLoading={() => (
              <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.viewerCanvas }]}>
                <ActivityIndicator color={colors.textSecondary} />
              </View>
            )}
            onError={() => setFile({ key, uri: null, error: 'Die Datei kann hier nicht angezeigt werden. Über „Teilen“ öffnen.' })}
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
