import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeApiError } from '../api/client';
import type { PaperlessDocument } from '../api/types';
import {
  Banner,
  Button,
  ConfirmModal,
  EmptyState,
  GlassCircleButton,
  GlassSurface,
  InsetList,
  ScreenContainer,
  Section,
  useToast,
} from '../components';
import { BackButton } from '../features/ablage/FormControls';
import { TrashRow } from '../features/ablage/TrashRow';
import { usePagedList } from '../features/ablage/usePagedList';
import { plural } from '../lib/format';
import { useAppState, useRevision } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTaxonomy } from '../state/TaxonomyContext';
import { useTheme } from '../theme';

const PAGE_SIZE = 50;

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** What the confirmation dialog is about to delete for good. */
type PendingDelete = { scope: 'all' } | { scope: 'ids'; ids: number[] };

function restoreErrorMessage(error: unknown): string {
  const message = describeApiError(error, 'Wiederherstellen fehlgeschlagen.');
  return /restore the root document/i.test(message)
    ? 'Stelle das Hauptdokument wieder her – einzelne Versionen kommen mit ihm zurück.'
    : message;
}

/** `/papierkorb`: restore trashed documents or delete them for good. */
export function TrashScreen() {
  const { paperless } = useApi();
  const taxonomy = useTaxonomy();
  const { invalidate } = useAppState();
  const { showToast } = useToast();
  const { space, radius, layout } = useTheme();
  const insets = useSafeAreaInsets();
  const revision = useRevision('documents');

  const fetchPage = useCallback((page: number, pageSize: number) => paperless.trash.list(page, pageSize), [paperless]);
  const list = usePagedList<PaperlessDocument>(fetchPage, PAGE_SIZE, revision, 'Der Papierkorb konnte nicht geladen werden.');

  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingDelete | null>(null);

  // ids that have left the list since they were selected no longer count
  const selected = selectedIds.filter((id) => list.items.some((doc) => doc.id === id));
  const stopSelecting = () => {
    setSelecting(false);
    setSelectedIds([]);
  };

  const afterMutation = () => {
    stopSelecting();
    // bumps the revision, which also reloads this list
    invalidate('documents', 'versions', 'tasks');
    void taxonomy.refresh();
  };

  const restore = async (ids: number[]) => {
    if (busy || ids.length === 0) return;
    setBusy(true);
    try {
      await paperless.trash.restore(ids);
      showToast(ids.length === 1 ? 'Dokument wiederhergestellt' : `${plural(ids.length, 'Dokument', 'Dokumente')} wiederhergestellt`, {
        tone: 'success',
      });
      afterMutation();
    } catch (error) {
      showToast(restoreErrorMessage(error), { tone: 'error' });
      void list.reload();
    } finally {
      setBusy(false);
    }
  };

  const deleteForGood = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await paperless.trash.empty(pending.scope === 'ids' ? pending.ids : undefined);
      showToast(
        pending.scope === 'all'
          ? 'Papierkorb geleert'
          : pending.ids.length === 1
            ? 'Dokument endgültig gelöscht'
            : `${plural(pending.ids.length, 'Dokument', 'Dokumente')} endgültig gelöscht`,
        { tone: 'success' },
      );
      afterMutation();
    } catch (error) {
      showToast(describeApiError(error, 'Löschen fehlgeschlagen.'), { tone: 'error' });
      void list.reload();
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const metaFor = (doc: PaperlessDocument) =>
    [taxonomy.correspondentById(doc.correspondent)?.name, taxonomy.documentTypeById(doc.document_type)?.name]
      .filter(Boolean)
      .join(' · ');

  const allSelected = list.items.length > 0 && selected.length === list.items.length;
  const confirmTitle =
    pending?.scope === 'all'
      ? 'Papierkorb leeren?'
      : pending && pending.ids.length > 1
        ? `${plural(pending.ids.length, 'Dokument', 'Dokumente')} endgültig löschen?`
        : 'Dokument endgültig löschen?';
  const confirmMessage =
    pending?.scope === 'all'
      ? `Alle Dokumente im Papierkorb (${plural(list.count, 'Dokument', 'Dokumente')}) werden mit ihren Dateien und Versionen dauerhaft vom Server gelöscht. Das lässt sich nicht rückgängig machen.`
      : 'Dateien, Versionen und alle Angaben werden dauerhaft vom Server gelöscht. Das lässt sich nicht rückgängig machen.';

  return (
    <View style={{ flex: 1 }}>
      <ScreenContainer
        header={{
          title: 'Papierkorb',
          subtitle: list.loaded && !(list.error && list.items.length === 0) ? plural(list.count, 'Dokument', 'Dokumente') : undefined,
          leading: <BackButton onPress={goBack} />,
          trailing:
            list.count > 0 ? (
              selecting ? (
                <GlassCircleButton icon="close" accessibilityLabel="Auswahl beenden" disabled={busy} onPress={stopSelecting} />
              ) : (
                <Button label="Leeren" icon="delete" variant="destructive" disabled={busy} onPress={() => setPending({ scope: 'all' })} />
              )
            ) : undefined,
        }}
        refreshing={list.refreshing}
        onRefresh={() => void list.refresh()}
        contentStyle={{ gap: space.md, paddingBottom: selecting ? layout.accessoryHeight + space.xxl : 0 }}
      >
        {list.error ? (
          <Banner tone="danger" title="Laden fehlgeschlagen" message={list.error} actionLabel="Erneut versuchen" onAction={() => void list.reload()} />
        ) : null}
        {!list.loaded ? (
          <EmptyState loading title="Wird geladen …" />
        ) : list.items.length === 0 ? (
          list.error ? null : (
            <EmptyState icon="trash" title="Der Papierkorb ist leer" message="Gelöschte Dokumente erscheinen hier, bis sie endgültig entfernt werden." />
          )
        ) : (
          <>
            <Banner
              tone="info"
              title="Hauptdokument wiederherstellen"
              message="Versionen eines gelöschten Dokuments kommen zusammen mit ihm zurück. Stelle deshalb immer das Hauptdokument wieder her, nicht eine einzelne Version."
            />
            <Section
              actionLabel={selecting ? (allSelected ? 'Keine auswählen' : 'Alle auswählen') : 'Auswählen'}
              onActionPress={
                selecting
                  ? () => setSelectedIds(allSelected ? [] : list.items.map((doc) => doc.id))
                  : () => setSelecting(true)
              }
            >
              <InsetList>
                {list.items.map((doc, index) => (
                  <TrashRow
                    key={doc.id}
                    document={doc}
                    meta={metaFor(doc)}
                    selecting={selecting}
                    selected={selected.includes(doc.id)}
                    disabled={busy}
                    isLast={index === list.items.length - 1}
                    onToggle={() =>
                      setSelectedIds((prev) => (prev.includes(doc.id) ? prev.filter((id) => id !== doc.id) : [...prev, doc.id]))
                    }
                    onRestore={() => void restore([doc.id])}
                    onDelete={() => setPending({ scope: 'ids', ids: [doc.id] })}
                  />
                ))}
              </InsetList>
            </Section>
            {list.hasMore ? (
              <Button label="Mehr laden" variant="secondary" loading={list.loadingMore} onPress={() => void list.loadMore()} />
            ) : null}
          </>
        )}
      </ScreenContainer>

      {selecting && list.items.length > 0 ? (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', left: space.md, right: space.md, bottom: Math.max(insets.bottom, space.md), alignItems: 'center' }}
        >
          <GlassSurface radius={radius.pill} style={{ flexDirection: 'row', gap: space.xs, padding: space.xs }}>
            <Button
              label={selected.length > 0 ? `Wiederherstellen (${selected.length})` : 'Wiederherstellen'}
              variant="soft"
              disabled={selected.length === 0 || busy}
              onPress={() => void restore(selected)}
            />
            <Button
              label="Löschen"
              icon="delete"
              variant="destructive"
              accessibilityLabel="Ausgewählte endgültig löschen"
              disabled={selected.length === 0 || busy}
              onPress={() => setPending({ scope: 'ids', ids: selected })}
            />
          </GlassSurface>
        </View>
      ) : null}

      <ConfirmModal
        visible={pending !== null}
        title={confirmTitle}
        message={confirmMessage}
        confirmLabel={pending?.scope === 'all' ? 'Alles löschen' : 'Endgültig löschen'}
        destructive
        onCancel={() => setPending(null)}
        onConfirm={deleteForGood}
      />
    </View>
  );
}
