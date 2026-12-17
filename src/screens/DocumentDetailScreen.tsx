import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState, GlassCircleButton, GlassGroup, SegmentedControl, Text, useScreenGutter, useToast } from '../components';
import { describeApiError } from '../api/client';
import type { PaperlessDocument } from '../api/types';
import { parseIdList, parseIdParam } from '../features/documents/filterState';
import { InspectorPane } from '../features/documents/InspectorPane';
import { NotesPane } from '../features/documents/NotesPane';
import { OcrPane } from '../features/documents/OcrPane';
import { PdfPreviewPane } from '../features/documents/PdfPreviewPane';
import { VersionsPane } from '../features/documents/VersionsPane';
import { prefetchPreview } from '../lib/fileCache';
import { formatDate } from '../lib/format';
import { appResponseCache } from '../lib/responseCache';
import { useAppActions, useRevision } from '../state/AppStateContext';
import { useApi, useAuth, useSessionScope } from '../state/AuthContext';
import { useTaxonomyLookup } from '../state/TaxonomyContext';
import { useTheme } from '../theme';

type DetailTab = 'preview' | 'inspector' | 'versions' | 'notes' | 'ocr';

const TABS: readonly { value: DetailTab; label: string }[] = [
  { value: 'preview', label: 'Vorschau' },
  { value: 'inspector', label: 'Inspektor' },
  { value: 'versions', label: 'Versionen' },
  { value: 'notes', label: 'Notizen' },
  { value: 'ocr', label: 'Text' },
];

const DOC_DETAIL_STALE_MS = 30_000;
const ADJACENT_PREFETCH_DELAY_MS = 350;

function isDetailTab(value: string | undefined): value is DetailTab {
  return TABS.some((tab) => tab.value === value);
}

function detailCacheKey(id: number): string {
  return `document:detail:${id}`;
}

interface DetailParams {
  id: string;
  version?: string;
  tab?: string;
  docIds?: string;
  [key: string]: string | undefined;
}

/** Dokument-Detail: Vorschau, Inspektor, Versionen, Notizen und Text, mit Vor/Zurück. */
export function DocumentDetailScreen() {
  const params = useLocalSearchParams<DetailParams>();
  const id = parseIdParam(params.id);
  if (id === null) {
    return <InvalidDocument />;
  }
  return <DocumentDetail key={id} id={id} params={params} />;
}

function InvalidDocument() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.flex, { backgroundColor: colors.canvas, paddingTop: insets.top }]}>
      <EmptyState icon="error" title="Dokument nicht gefunden" actionLabel="Zurück" onAction={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </View>
  );
}

function DocumentDetail({ id, params }: { id: number; params: DetailParams }) {
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useScreenGutter();
  const { client, paperless } = useApi();
  const scope = useSessionScope();
  const { can } = useAuth();
  const taxonomy = useTaxonomyLookup();
  const { invalidate } = useAppActions();
  const { showToast } = useToast();
  const documentsRevision = useRevision('documents');
  const versionsRevision = useRevision('versions');

  const [tab, setTab] = useState<DetailTab>(isDetailTab(params.tab) ? params.tab : 'preview');
  const [versionId, setVersionId] = useState<number | null>(parseIdParam(params.version));
  const [nonce, setNonce] = useState(0);
  const cacheKey = detailCacheKey(id);
  const [state, setState] = useState<{ doc: PaperlessDocument | null; error: string | null }>(() => ({
    doc: scope ? (appResponseCache.peek<PaperlessDocument>(scope, cacheKey) ?? null) : null,
    error: null,
  }));
  const [sharing, setSharing] = useState(false);
  const [inspectorVisited, setInspectorVisited] = useState(tab === 'inspector');
  if (tab === 'inspector' && !inspectorVisited) setInspectorVisited(true);

  useEffect(() => {
    let alive = true;
    const loader = () => paperless.documents.get(id);
    (scope
      ? appResponseCache.fetch(scope, cacheKey, loader, {
          staleTimeMs: DOC_DETAIL_STALE_MS,
          tags: ['documents', 'versions', `document:${id}`],
          force: nonce > 0,
        })
      : loader()
    )
      .then((doc) => {
        if (alive) setState({ doc, error: null });
      })
      .catch((error) => {
        if (alive) setState((prev) => ({ doc: prev.doc, error: describeApiError(error, 'Das Dokument konnte nicht geladen werden.') }));
      });
    return () => {
      alive = false;
    };
  }, [paperless, id, documentsRevision, versionsRevision, nonce, scope, cacheKey]);

  const doc = state.doc;
  const docIds = parseIdList(params.docIds);
  const index = docIds.indexOf(id);
  const prevId = index > 0 ? docIds[index - 1] : null;
  const nextId = index >= 0 && index < docIds.length - 1 ? docIds[index + 1] : null;

  // Prefetch next & previous document metadata and PDF previews after active doc settles.
  useEffect(() => {
    if (!doc || !scope || (nextId === null && prevId === null)) return;
    let alive = true;
    const timer = setTimeout(() => {
      const targets = [nextId, prevId].filter((target): target is number => target !== null);
      void (async () => {
        for (const targetId of targets) {
          if (!alive) return;
          try {
            const neighbour = await appResponseCache.fetch(
              scope,
              detailCacheKey(targetId),
              () => paperless.documents.get(targetId),
              { staleTimeMs: DOC_DETAIL_STALE_MS, tags: ['documents', 'versions', `document:${targetId}`] },
            );
            if (!alive || !neighbour) return;
            const hasArchive = Boolean(neighbour.archived_file_name);
            const isImage = (neighbour.mime_type ?? '').startsWith('image/');
            // Prefetch PDF previews into the disk LRU cache (skip original images, handled by expo-image)
            if (hasArchive || !isImage) {
              const rev = neighbour.versions?.[0]?.checksum || neighbour.checksum || neighbour.modified || '';
              const ext = hasArchive ? 'pdf' : (/\.([a-z0-9]{1,8})$/i.exec(neighbour.original_file_name ?? '')?.[1] ?? 'pdf');
              prefetchPreview(client, scope, targetId, {
                original: !hasArchive,
                revision: rev,
                extension: ext,
              });
            }
          } catch {
            // Silent background prefetch failure
          }
        }
      })();
    }, ADJACENT_PREFETCH_DELAY_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [doc, scope, nextId, prevId, paperless, client]);

  const goTo = (target: number | null) => {
    if (target === null) return;
    router.setParams({ id: String(target), version: '', tab });
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const share = async () => {
    if (!doc) return;
    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        showToast('Teilen ist auf diesem Gerät nicht verfügbar.', { tone: 'error' });
        return;
      }
      const hasArchive = Boolean(doc.archived_file_name);
      const extension = hasArchive ? 'pdf' : (/\.([a-z0-9]{1,8})$/i.exec(doc.original_file_name ?? '')?.[1] ?? 'pdf');
      const name = `${(doc.title || `Dokument ${doc.id}`).slice(0, 120)}.${extension}`;
      const uri = await paperless.documents.downloadToCache(doc.id, name, { versionId });
      await Sharing.shareAsync(uri, {
        mimeType: hasArchive ? 'application/pdf' : (doc.mime_type ?? undefined),
        UTI: hasArchive ? 'com.adobe.pdf' : undefined,
        dialogTitle: doc.title,
      });
    } catch (error) {
      showToast(describeApiError(error, 'Die Datei konnte nicht geladen werden.'), { tone: 'error' });
    } finally {
      setSharing(false);
    }
  };

  const remove = () => {
    if (!doc) return;
    Alert.alert('In den Papierkorb?', `„${doc.title || 'Dokument'}“ wird in den Papierkorb verschoben.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'In Papierkorb',
        style: 'destructive',
        onPress: async () => {
          try {
            await paperless.documents.delete(doc.id);
            if (scope) appResponseCache.delete(scope, cacheKey);
            invalidate('documents', 'versions', 'studium');
            showToast('In den Papierkorb verschoben', { tone: 'success', icon: 'trash' });
            back();
          } catch (error) {
            showToast(describeApiError(error, 'Das Dokument konnte nicht gelöscht werden.'), { tone: 'error' });
          }
        },
      },
    ]);
  };

  const subtitle = doc
    ? [taxonomy.correspondentById(doc.correspondent)?.name, formatDate(doc.created), index >= 0 && docIds.length > 1 ? `${index + 1} / ${docIds.length}` : null]
        .filter(Boolean)
        .join(' · ')
    : undefined;
  const readOnly = doc?.user_can_change === false || !can('change', 'document');

  return (
    <View style={[styles.flex, { backgroundColor: colors.canvas }]}>
      <View style={{ paddingTop: insets.top + space.xs, paddingHorizontal: gutter, gap: space.sm, paddingBottom: space.sm }}>
        <View style={[styles.bar, { gap: space.xs }]}>
          <GlassCircleButton icon="chevronLeft" onPress={back} accessibilityLabel="Zurück" />
          <View style={styles.titleCol}>
            <Text variant="headline" numberOfLines={1} accessibilityRole="header">
              {doc?.title || (state.error ? 'Dokument' : 'Wird geladen …')}
            </Text>
            {subtitle ? (
              <Text variant="caption1" color="textSecondary" numberOfLines={1} tabular>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {docIds.length > 1 ? (
            <GlassGroup spacing={space.xxs}>
              <GlassCircleButton icon="chevronUp" size={36} onPress={() => goTo(prevId)} disabled={prevId === null} accessibilityLabel="Vorheriges Dokument" />
              <GlassCircleButton icon="chevronDown" size={36} onPress={() => goTo(nextId)} disabled={nextId === null} accessibilityLabel="Nächstes Dokument" />
            </GlassGroup>
          ) : null}
          <GlassGroup spacing={space.xxs}>
            <GlassCircleButton icon="share" size={36} onPress={() => void share()} disabled={!doc || sharing} accessibilityLabel="PDF teilen oder sichern" />
            {can('delete', 'document') ? (
              <GlassCircleButton icon="trash" size={36} iconColor="danger" onPress={remove} disabled={!doc} accessibilityLabel="In den Papierkorb" />
            ) : null}
          </GlassGroup>
        </View>
        <SegmentedControl<DetailTab> options={TABS} value={tab} onChange={setTab} />
      </View>

      <View style={styles.flex}>
        {!doc ? (
          <EmptyState
            loading={!state.error}
            icon="error"
            title={state.error ? 'Fehler' : 'Dokument wird geladen …'}
            message={state.error ?? undefined}
            actionLabel={state.error ? 'Erneut versuchen' : undefined}
            onAction={() => setNonce((n) => n + 1)}
          />
        ) : tab === 'preview' ? (
          <PdfPreviewPane doc={doc} versionId={versionId} onVersionChange={setVersionId} />
        ) : tab === 'inspector' ? null : tab === 'versions' ? (
          <VersionsPane
            doc={doc}
            selectedVersionId={versionId}
            onPreviewVersion={(version) => {
              setVersionId(version);
              setTab('preview');
            }}
            onChanged={() => setNonce((n) => n + 1)}
          />
        ) : tab === 'notes' ? (
          <NotesPane documentId={doc.id} />
        ) : (
          <OcrPane content={doc.content} />
        )}
        {doc && inspectorVisited ? (
          // stays mounted while other tabs are shown: unsaved edits survive a tab switch
          <View style={[StyleSheet.absoluteFill, tab !== 'inspector' ? styles.hidden : null]}>
            <InspectorPane
              key={`${doc.id}-${doc.modified ?? ''}`}
              doc={doc}
              readOnly={readOnly}
              onSaved={(saved) => {
                if (scope) {
                  appResponseCache.set(scope, cacheKey, saved, {
                    staleTimeMs: DOC_DETAIL_STALE_MS,
                    tags: ['documents', 'versions', `document:${saved.id}`],
                  });
                }
                setState({ doc: saved, error: null });
              }}
              onReload={() => setNonce((n) => n + 1)}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  titleCol: { flex: 1, minWidth: 0 },
  hidden: { display: 'none' },
});
