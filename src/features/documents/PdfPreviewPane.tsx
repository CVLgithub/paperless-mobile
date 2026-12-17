import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState, GlassCircleButton, GlassPill, Text, useScreenGutter } from '../../components';
import { describeApiError } from '../../api/client';
import type { PaperlessDocument } from '../../api/types';
import { getOrDownloadPreview, peekCachedPreviewUri, previewCacheRootUri } from '../../lib/fileCache';
import { useApi, useSessionScope } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { PickerSheet } from './PickerSheet';
import { versionDisplayLabel } from './versionLabels';
import { PdfJsView, type PdfJsViewHandle } from './pdfViewer/PdfJsView';
import { PdfPageIndicator } from './pdfViewer/PdfPageIndicator';
import { KeyboardFollowingView } from './pdfViewer/KeyboardFollowingView';
import { PDF_SEARCH_BAR_HEIGHT, PdfSearchBar } from './pdfViewer/PdfSearchBar';
import { useKeyboardHeight } from './pdfViewer/useKeyboardHeight';
import { findCounterLabel, type PdfFindResult } from './pdfViewer/viewerHtml';

export interface PdfPreviewPaneProps {
  doc: PaperlessDocument;
  /** shown version, `null` = current */
  versionId: number | null;
  onVersionChange: (versionId: number | null) => void;
  /**
   * Original instead of the archive PDF (ignored without an archive). Held by
   * the parent, whose "…" menu shares the variant shown here.
   */
  original: boolean;
  onOriginalChange: (original: boolean) => void;
  /**
   * Full screen: the controls give way to one floating "Vollbild beenden"
   * button and the file fills the screen. The parent hides its own header
   * (which holds the full-screen button); the WebView stays the same, so page
   * and zoom survive the switch.
   */
  fullscreen?: boolean;
  onFullscreenChange?: (fullscreen: boolean) => void;
  /** whether there is something to show full screen (file loaded, no error) */
  onCanFullscreenChange?: (canFullscreen: boolean) => void;
}

/** Room for the floating button above the first page in full screen. */
const FULLSCREEN_BAR_HEIGHT = 44;
/** the round search button in the bottom right corner */
const SEARCH_BUTTON_SIZE = 44;
const PAGE_BADGE_HEIGHT = 26;

function extensionOf(name: string | null | undefined): string {
  const match = /\.([a-z0-9]{1,8})$/i.exec(name ?? '');
  return match ? match[1].toLowerCase() : 'pdf';
}

function isPdfFile(mimeType: string | null | undefined, fileName: string | null | undefined): boolean {
  return (mimeType ?? '').toLowerCase() === 'application/pdf' || extensionOf(fileName) === 'pdf';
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
 * per `(account, docId, version, mode, revision)`. PDFs are drawn by pdf.js in
 * a WebView (pages fill the width, search via the magnifier in the bottom
 * right, pinch zoom); other files and PDFs pdf.js cannot open fall back to the
 * system viewer in WKWebView. Images use `expo-image` memory+disk caching.
 * Sharing is in the detail screen's "…" menu, so the row above the file only
 * holds version and archive/original.
 */
export function PdfPreviewPane({
  doc,
  versionId,
  onVersionChange,
  original,
  onOriginalChange,
  fullscreen = false,
  onFullscreenChange,
  onCanFullscreenChange,
}: PdfPreviewPaneProps) {
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useScreenGutter();
  const { client } = useApi();
  const scope = useSessionScope();
  const versions = useMemo(() => doc.versions ?? [], [doc.versions]);
  const hasArchive = doc.archived_file_name !== null && doc.archived_file_name !== undefined && doc.archived_file_name !== '';
  const isImage = (doc.mime_type ?? '').startsWith('image/');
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

  // ---- pdf.js viewer, search ------------------------------------------------
  const pdfRef = useRef<PdfJsViewHandle>(null);
  const keyboardHeight = useKeyboardHeight();
  const [pdfJsFailedKey, setPdfJsFailedKey] = useState<string | null>(null);
  const usePdfJs = !showImage && isPdfFile(useOriginal ? doc.mime_type : 'application/pdf', useOriginal ? doc.original_file_name : null) && pdfJsFailedKey !== key;
  // page count and position of the shown file; `tick` re-shows the page badge
  const [viewer, setViewer] = useState<{ key: string; pages: number; page: number; tick: number } | null>(null);
  const viewerReady = usePdfJs && viewer?.key === key;
  const [search, setSearch] = useState<{ key: string; query: string; result: PdfFindResult | null } | null>(null);
  const searchOpen = usePdfJs && search?.key === key;
  const searchQuery = searchOpen ? search.query : '';

  const onPdfJsFailure = useCallback(
    (reason: string) => {
      if (__DEV__) console.warn(`pdf.js preview unavailable (${reason}), using the system viewer`);
      setPdfJsFailedKey(key);
    },
    [key],
  );
  const closeSearch = useCallback(() => {
    pdfRef.current?.closeFind();
    Keyboard.dismiss();
    setSearch(null);
  }, []);
  const changeQuery = (next: string) => {
    setSearch((current) => (current && current.key === key ? { ...current, query: next } : current));
    pdfRef.current?.find(next);
  };
  const step = (previous: boolean) => {
    if (searchQuery.trim() === '') return;
    pdfRef.current?.find(searchQuery, { again: true, previous });
  };

  // Android back closes the search first (registered after the full-screen handler, so it runs first)
  useEffect(() => {
    if (!searchOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeSearch();
      return true;
    });
    return () => subscription.remove();
  }, [searchOpen, closeSearch]);

  // the pane reaches the bottom edge of the window, so the keyboard covers its lower part;
  // the find bar itself follows the keyboard natively (KeyboardFollowingView), this only
  // keeps hits clear of it
  const searchBarBottom = Math.max(keyboardHeight, insets.bottom) + space.xs;
  const pdfInsets = {
    top: fullscreen ? insets.top + space.xs + FULLSCREEN_BAR_HEIGHT + space.xs : space.xs,
    bottom: searchOpen
      ? searchBarBottom + PDF_SEARCH_BAR_HEIGHT + space.xs
      : viewerReady
        ? insets.bottom + space.xs + SEARCH_BUTTON_SIZE + space.xs
        : insets.bottom,
  };
  const pageBadgeTop = fullscreen ? insets.top + space.xs + (FULLSCREEN_BAR_HEIGHT - PAGE_BADGE_HEIGHT) / 2 : space.xs;

  const versionIndex = versionId ? versions.findIndex((v) => v.id === versionId) : 0;
  const versionLabel = versions.length > 1 ? versionDisplayLabel(versions, Math.max(0, versionIndex)) : null;
  const canFullscreen = showImage ? imageSource !== null : resolvedUri !== null && resolvedError === null;
  useEffect(() => {
    onCanFullscreenChange?.(canFullscreen);
    return () => onCanFullscreenChange?.(false);
  }, [canFullscreen, onCanFullscreenChange]);
  // full screen: page 1 starts below the floating buttons, later pages scroll under them
  const fullscreenInset = fullscreen ? { top: FULLSCREEN_BAR_HEIGHT + space.xs, left: 0, bottom: 0, right: 0 } : undefined;
  const insetBehavior = fullscreen ? 'always' : 'never';
  const sideGutter = { left: Math.max(gutter, insets.left), right: Math.max(gutter, insets.right) };

  return (
    <View style={styles.flex}>
      {/* "Teilen" and "Vollbild" are in the header's view drop-down */}
      {fullscreen || (!versionLabel && !hasArchive) ? null : (
        <View style={[styles.controls, { paddingHorizontal: space.md, paddingVertical: space.xs, gap: space.xs }]}>
          {versionLabel ? (
            <GlassPill label={versionLabel} icon="versions" onPress={() => setPickerOpen(true)} accessibilityLabel={`Version: ${versionLabel}. Andere Version wählen`} />
          ) : null}
          <View style={styles.flex} />
          {/* one pill instead of a second segmented control under the tabs */}
          {hasArchive ? (
            <GlassPill
              label={original ? 'Archiv-PDF' : 'Original'}
              onPress={() => onOriginalChange(!original)}
              accessibilityLabel={original ? 'Zeigt das Original. Tippen für das Archiv-PDF' : 'Zeigt das Archiv-PDF. Tippen für das Original'}
            />
          ) : null}
        </View>
      )}

      <View style={[styles.flex, { backgroundColor: colors.viewerCanvas }]}>
        {showImage && imageSource ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.flexGrow}
            contentInsetAdjustmentBehavior={insetBehavior}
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
        ) : usePdfJs ? (
          // landscape: pages stay inside the safe area, the canvas colour fills the rest
          <View style={[styles.flex, { paddingLeft: insets.left, paddingRight: insets.right }]}>
            <PdfJsView
              key={`${key}|${resolvedUri}`}
              ref={pdfRef}
              fileUri={resolvedUri}
              insets={pdfInsets}
              onFailure={onPdfJsFailure}
              onReady={(pages) => setViewer({ key, pages, page: 1, tick: 0 })}
              onPageChange={(page, pages) =>
                setViewer((current) => (current && current.key === key ? { key, pages, page, tick: current.tick + 1 } : current))
              }
              onFindResult={(result) =>
                setSearch((current) => (current && current.key === key ? { ...current, result } : current))
              }
              onInteract={() => {
                if (searchOpen) Keyboard.dismiss();
              }}
            />
          </View>
        ) : (
          <WebView
            key={resolvedUri}
            source={{ uri: resolvedUri }}
            originWhitelist={['*']}
            allowFileAccess
            allowingReadAccessToURL={previewCacheRootUri()}
            style={[styles.flex, { backgroundColor: colors.viewerCanvas }]}
            containerStyle={{ backgroundColor: colors.viewerCanvas }}
            contentInsetAdjustmentBehavior={insetBehavior}
            contentInset={fullscreenInset}
            startInLoadingState
            renderLoading={() => (
              <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.viewerCanvas }]}>
                <ActivityIndicator color={colors.textSecondary} />
              </View>
            )}
            onError={() => setFile({ key, uri: null, error: 'Die Datei kann hier nicht angezeigt werden. Über „…“ › „Teilen oder sichern“ öffnen.' })}
          />
        )}
      </View>

      {viewerReady && viewer ? (
        <PdfPageIndicator
          page={viewer.page}
          pages={viewer.pages}
          tick={viewer.tick}
          style={{ top: pageBadgeTop, left: sideGutter.left }}
        />
      ) : null}

      {viewerReady || searchOpen ? (
        // magnifier and find bar share one container that is mounted with the viewer, so
        // on iOS it already tracks the keyboard when the field focuses and slides in with it
        <KeyboardFollowingView
          pointerEvents="box-none"
          restingOffset={insets.bottom}
          style={[styles.floating, styles.searchDock, { left: sideGutter.left, right: sideGutter.right, bottom: insets.bottom + space.xs }]}
        >
          {searchOpen ? (
            <PdfSearchBar
              query={searchQuery}
              onQueryChange={changeQuery}
              onNext={() => step(false)}
              onPrevious={() => step(true)}
              onClose={closeSearch}
              counter={findCounterLabel(searchQuery, search.result)}
              canStep={(search.result?.total ?? 0) > 0 && search.result?.query === searchQuery}
              style={styles.searchBar}
            />
          ) : (
            <GlassCircleButton
              icon="search"
              size={SEARCH_BUTTON_SIZE}
              onPress={() => setSearch({ key, query: '', result: null })}
              accessibilityLabel="Im Dokument suchen"
            />
          )}
        </KeyboardFollowingView>
      ) : null}

      {fullscreen ? (
        // box-none: taps next to the button reach the PDF; top right, because the
        // page number badge sits top left
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <View pointerEvents="box-none" style={[styles.fullscreenBar, sideGutter, { top: insets.top + space.xs, height: FULLSCREEN_BAR_HEIGHT }]}>
            <GlassCircleButton icon="exitFullscreen" onPress={() => onFullscreenChange?.(false)} accessibilityLabel="Vollbild beenden" />
          </View>
        </View>
      ) : null}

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
  fullscreenBar: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  floating: { position: 'absolute' },
  // the magnifier sits in the bottom right corner, the find bar spans the width
  searchDock: { alignItems: 'flex-end' },
  searchBar: { alignSelf: 'stretch' },
});
