import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Paths } from 'expo-file-system';
import { WebView } from 'react-native-webview';
import {
  Banner,
  Button,
  DocumentThumbnail,
  EmptyState,
  GlassCircleButton,
  Icon,
  InsetList,
  ListRow,
  Section,
  SegmentedControl,
  SheetContainer,
  SheetHeader,
  Text,
  ToastProvider,
  useToast,
} from '../components';
import { describeApiError } from '../api/client';
import type { PaperlessDocument } from '../api/types';
import { markJobBackgrounded } from '../features/documents/backgroundJobs';
import { parseIdList } from '../features/documents/filterState';
import { PickerSheet } from '../features/documents/PickerSheet';
import { formatDate } from '../lib/format';
import { quickMergeDocuments, type QuickMergeProgress, type QuickMergeResult } from '../lib/quickMerge';
import { MERGE_PHASE_LABELS } from '../lib/taskTracking';
import { useAppActions, useJobs, useSelection } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTheme } from '../theme';

type MergeMode = 'save' | 'view';

const STEPS: readonly { phase: 'merging' | 'ocr' | 'archiving'; label: string }[] = [
  { phase: 'merging', label: 'Seiten werden zusammengefügt' },
  { phase: 'ocr', label: 'Text wird erkannt (OCR)' },
  { phase: 'archiving', label: 'Vorschau und Archivversion werden erstellt' },
];

/** Sheet „Zusammenführen“: Reihenfolge, In Paperless speichern oder einmalig ansehen. */
export function MergeScreen() {
  return (
    <ToastProvider inSheet>
      <MergeSheet />
    </ToastProvider>
  );
}

function MergeSheet() {
  const { colors, space, radius } = useTheme();
  const params = useLocalSearchParams<{ ids?: string }>();
  const { paperless } = useApi();
  const { selection } = useSelection();
  const { jobs } = useJobs();
  const { startMerge, clearSelection, dismissJob } = useAppActions();
  const { showToast } = useToast();

  const [initialIds] = useState(() => {
    const fromParams = parseIdList(params.ids);
    return fromParams.length ? fromParams : [...selection.ids];
  });
  const [order, setOrder] = useState<number[]>(initialIds);
  const [docs, setDocs] = useState<{ map: Map<number, PaperlessDocument>; error: string | null } | null>(null);
  const [mode, setMode] = useState<MergeMode>('save');
  const [metadataId, setMetadataId] = useState<number | null>(null);
  const [deleteOriginals, setDeleteOriginals] = useState(false);
  const [archiveFallback, setArchiveFallback] = useState(false);
  const [metadataPicker, setMetadataPicker] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [quick, setQuick] = useState<{ progress: QuickMergeProgress | null; result: QuickMergeResult | null; error: string | null; running: boolean }>({
    progress: null,
    result: null,
    error: null,
    running: false,
  });

  useEffect(() => {
    if (!initialIds.length) return;
    let alive = true;
    paperless.documents
      .list({ id__in: initialIds.join(','), page_size: 100, fields: 'id,title,created,page_count,mime_type,modified,correspondent' })
      .then((response) => {
        if (alive) setDocs({ map: new Map((response.results ?? []).map((doc) => [doc.id, doc])), error: null });
      })
      .catch((error) => {
        if (alive) setDocs({ map: new Map(), error: describeApiError(error, 'Die Dokumente konnten nicht geladen werden.') });
      });
    return () => {
      alive = false;
    };
  }, [paperless, initialIds]);

  const job = useMemo(() => (jobId ? (jobs.find((j) => j.id === jobId) ?? null) : null), [jobs, jobId]);
  const jobRunning = job?.status === 'running';

  // swiped away while the merge runs: announce the end like „Im Hintergrund fortsetzen“
  useEffect(() => {
    if (!jobRunning || !jobId) return;
    return () => markJobBackgrounded(jobId);
  }, [jobRunning, jobId]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // finished in the foreground: open the new document
  useEffect(() => {
    if (!job || job.status !== 'done') return;
    clearSelection();
    if (job.documentId) {
      dismissJob(job.id);
      router.replace({ pathname: '/dokument/[id]', params: { id: String(job.documentId) } });
    }
  }, [job, clearSelection, dismissJob]);

  const move = (index: number, delta: number) =>
    setOrder((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const title = (id: number) => docs?.map.get(id)?.title || `Dokument #${id}`;

  const startSave = () => {
    const id = startMerge(
      order,
      {
        ...(metadataId !== null ? { metadata_document_id: metadataId } : null),
        delete_originals: deleteOriginals,
        archive_fallback: archiveFallback,
      },
      `${order.length} Dokumente zusammenführen`,
    );
    setJobId(id);
  };

  const runQuick = async () => {
    setQuick({ progress: null, result: null, error: null, running: true });
    try {
      const result = await quickMergeDocuments(paperless, order, (progress) => setQuick((prev) => ({ ...prev, progress })));
      setQuick({ progress: null, result, error: null, running: false });
    } catch (error) {
      setQuick({ progress: null, result: null, error: error instanceof Error ? error.message : describeApiError(error), running: false });
    }
  };

  const shareQuick = async () => {
    if (!quick.result) return;
    try {
      await Sharing.shareAsync(quick.result.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: quick.result.filename });
    } catch {
      showToast('Teilen fehlgeschlagen.', { tone: 'error' });
    }
  };

  // --- quick merge result: the PDF fills the sheet --------------------------------------------------
  if (quick.result) {
    return (
      <SheetContainer
        scroll={false}
        contentStyle={styles.noPad}
        header={
          <SheetHeader
            title="Zusammengefügt"
            subtitle={`${quick.result.pageCount} Seiten · nicht gespeichert`}
            leading={<GlassCircleButton icon="chevronLeft" onPress={() => setQuick({ progress: null, result: null, error: null, running: false })} accessibilityLabel="Zurück" />}
            trailing={<GlassCircleButton icon="share" onPress={() => void shareQuick()} accessibilityLabel="Teilen oder sichern" />}
            onClose={close}
          />
        }
      >
        <WebView
          source={{ uri: quick.result.uri }}
          originWhitelist={['*']}
          allowFileAccess
          allowingReadAccessToURL={Paths.cache.uri}
          style={[styles.flex, { backgroundColor: colors.viewerCanvas }]}
          containerStyle={{ backgroundColor: colors.viewerCanvas }}
        />
      </SheetContainer>
    );
  }

  // --- server merge running ---------------------------------------------------------------------------
  if (job) {
    const currentStep = STEPS.findIndex((step) => MERGE_PHASE_LABELS[step.phase] === job.phaseLabel);
    const failed = job.status === 'error';
    const done = job.status === 'done';
    return (
      <SheetContainer
        header={<SheetHeader title="Zusammenführen" subtitle={`${order.length} Dokumente`} onClose={close} />}
        footer={
          done || failed ? (
            <Button label="Schließen" size="large" fullWidth variant="secondary" onPress={close} />
          ) : (
            <Button
              label="Im Hintergrund fortsetzen"
              size="large"
              fullWidth
              variant="soft"
              onPress={() => {
                markJobBackgrounded(job.id);
                clearSelection();
                close();
              }}
            />
          )
        }
      >
        <InsetList>
          {STEPS.map((step, index) => {
            const stepDone = done || (currentStep >= 0 && index < currentStep);
            const active = !done && !failed && (index === currentStep || (currentStep < 0 && index === 0));
            return (
              <ListRow
                key={step.phase}
                title={step.label}
                leading={
                  <View style={styles.stepIcon}>
                    {active ? (
                      <ActivityIndicator size="small" color={colors.accent} />
                    ) : (
                      <Icon name={stepDone ? 'checkCircle' : 'unselected'} size={20} color={stepDone ? 'success' : 'textTertiary'} />
                    )}
                  </View>
                }
                isLast={index === STEPS.length - 1}
              />
            );
          })}
        </InsetList>
        {job.progress !== null && !done && !failed ? (
          <View style={[styles.track, { backgroundColor: colors.subtle, borderRadius: radius.pill }]}>
            <View style={[styles.fill, { backgroundColor: colors.accent, width: `${Math.round(Math.max(0.04, Math.min(1, job.progress)) * 100)}%` }]} />
          </View>
        ) : null}
        <Text variant="footnote" color={failed ? 'danger' : 'textSecondary'} align="center">
          {failed ? (job.error ?? job.phaseLabel) : job.phaseLabel}
        </Text>
        {done && !job.documentId ? (
          <Banner tone="info" title="Fast fertig" message="Das neue Dokument erscheint in der Liste, sobald Paperless es verarbeitet hat." />
        ) : null}
      </SheetContainer>
    );
  }

  // --- setup ---------------------------------------------------------------------------------------------
  const canMerge = order.length >= 2;
  return (
    <SheetContainer
      header={<SheetHeader title="Zusammenführen" subtitle={`${order.length} Dokumente`} onClose={close} closeLabel="Abbrechen" />}
      footer={
        mode === 'save' ? (
          <Button label="Zusammenführen und speichern" icon="merge" size="large" fullWidth disabled={!canMerge} onPress={startSave} />
        ) : (
          <Button
            label={quick.running ? quickLabel(quick.progress) : 'Zusammenfügen und ansehen'}
            icon="eye"
            size="large"
            fullWidth
            loading={quick.running}
            disabled={!canMerge}
            onPress={() => void runQuick()}
          />
        )
      }
    >
      {!initialIds.length ? (
        <EmptyState icon="merge" title="Keine Dokumente ausgewählt" message="Wähle in der Dokumentliste mindestens zwei Dokumente aus." />
      ) : null}
      {docs?.error ? <Banner tone="danger" title="Fehler" message={docs.error} /> : null}

      <SegmentedControl<MergeMode>
        options={[
          { value: 'save', label: 'In Paperless speichern' },
          { value: 'view', label: 'Einmalig ansehen' },
        ]}
        value={mode}
        onChange={setMode}
      />

      <Section
        title="Reihenfolge"
        trailing={
          order.length > 1 ? (
            <Pressable onPress={() => setOrder((prev) => [...prev].reverse())} hitSlop={10} accessibilityRole="button">
              <Text variant="footnote" color="accent" weight="600">
                Umkehren
              </Text>
            </Pressable>
          ) : undefined
        }
      >
        <InsetList>
          {order.map((id, index) => {
            const doc = docs?.map.get(id);
            return (
              <ListRow
                key={id}
                title={`${index + 1}. ${title(id)}`}
                subtitle={[doc?.created ? formatDate(doc.created) : null, doc?.page_count ? `${doc.page_count} S.` : null].filter(Boolean).join(' · ') || undefined}
                numberOfLines={1}
                leading={<DocumentThumbnail documentId={id} cacheKey={doc?.modified} width={34} height={44} radius={5} />}
                accessory={
                  <View style={[styles.row, { gap: space.xxs }]}>
                    <GlassCircleButton icon="chevronUp" size={36} onPress={() => move(index, -1)} disabled={index === 0} accessibilityLabel={`${title(id)} nach oben`} />
                    <GlassCircleButton
                      icon="chevronDown"
                      size={36}
                      onPress={() => move(index, 1)}
                      disabled={index === order.length - 1}
                      accessibilityLabel={`${title(id)} nach unten`}
                    />
                    <GlassCircleButton
                      icon="close"
                      size={36}
                      onPress={() => {
                        setOrder((prev) => prev.filter((x) => x !== id));
                        if (metadataId === id) setMetadataId(null);
                      }}
                      accessibilityLabel={`${title(id)} entfernen`}
                    />
                  </View>
                }
                isLast={index === order.length - 1}
              />
            );
          })}
        </InsetList>
      </Section>

      {mode === 'save' ? (
        <Section title="Optionen">
          <InsetList>
            <ListRow
              title="Metadaten"
              value={metadataId !== null ? title(metadataId) : 'Alle neu generieren'}
              chevron
              onPress={() => setMetadataPicker(true)}
            />
            <ListRow
              title="Originale danach löschen"
              subtitle="Die Ausgangsdokumente kommen in den Papierkorb"
              accessory={<Switch value={deleteOriginals} onValueChange={setDeleteOriginals} />}
            />
            <ListRow
              title="Archivversion für Nicht-PDF-Dateien"
              subtitle="Bilder und Office-Dateien über ihre Archiv-PDF einbeziehen"
              accessory={<Switch value={archiveFallback} onValueChange={setArchiveFallback} />}
              isLast
            />
          </InsetList>
        </Section>
      ) : (
        <Text variant="footnote" color="textSecondary">
          Die PDFs werden auf diesem Gerät zusammengefügt und nur angezeigt – in Paperless wird nichts gespeichert. Danach kannst du die Datei teilen.
        </Text>
      )}
      {quick.error ? <Banner tone="danger" title="Zusammenfügen fehlgeschlagen" message={quick.error} /> : null}

      <PickerSheet
        visible={metadataPicker}
        title="Metadaten übernehmen von"
        items={order.map((id) => ({ id, label: title(id) }))}
        selected={metadataId !== null ? [metadataId] : []}
        noneLabel="Alle Metadaten neu generieren"
        onChange={([id]) => setMetadataId(id ?? null)}
        onClose={() => setMetadataPicker(false)}
      />
    </SheetContainer>
  );
}

function quickLabel(progress: QuickMergeProgress | null): string {
  if (!progress) return 'Wird vorbereitet …';
  if (progress.phase === 'download') return `Lade ${progress.loaded} von ${progress.total} …`;
  if (progress.phase === 'merge') return 'Seiten werden zusammengefügt …';
  return 'Wird gespeichert …';
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  noPad: { paddingHorizontal: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  stepIcon: { width: 30, alignItems: 'center' },
  track: { height: 6, overflow: 'hidden' },
  fill: { height: 6 },
});
