import React, { useCallback, useMemo, useState } from 'react';
import { Animated, Platform, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeApiError } from '../api/client';
import type { PaperlessDocument } from '../api/types';
import {
  Banner,
  Button,
  CollapsingBar,
  ConfirmModal,
  EmptyState,
  GlassCircleButton,
  GlassSurface,
  NAV_BAR_HEIGHT,
  ScreenHeader,
  useScreenGutter,
  useToast,
} from '../components';
import { BackButton } from '../features/ablage/FormControls';
import { TrashRow } from '../features/ablage/TrashRow';
import { usePagedList } from '../features/ablage/usePagedList';
import { plural } from '../lib/format';
import { useAppActions, useRevision } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTaxonomy } from '../state/TaxonomyContext';
import { useTheme } from '../theme';

const PAGE_SIZE = 50;
const TRASH_CACHE = { cacheKey: 'trash:list', tags: ['documents'] as const, staleTimeMs: 30_000 };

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

const keyExtractor = (doc: PaperlessDocument) => String(doc.id);

/** `/papierkorb`: virtualized list to restore trashed documents or delete them for good. */
export function TrashScreen() {
  const { paperless } = useApi();
  const taxonomy = useTaxonomy();
  const { invalidate } = useAppActions();
  const { showToast } = useToast();
  const { colors, space, radius, layout } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useScreenGutter();
  const revision = useRevision('documents');

  const fetchPage = useCallback((page: number, pageSize: number) => paperless.trash.list(page, pageSize), [paperless]);
  const list = usePagedList<PaperlessDocument>(fetchPage, PAGE_SIZE, revision, 'Der Papierkorb konnte nicht geladen werden.', TRASH_CACHE);

  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingDelete | null>(null);

  // ids that have left the list since they were selected no longer count
  const itemIdSet = useMemo(() => new Set(list.items.map((doc) => doc.id)), [list.items]);
  const selected = useMemo(() => selectedIds.filter((id) => itemIdSet.has(id)), [selectedIds, itemIdSet]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const stopSelecting = useCallback(() => {
    setSelecting(false);
    setSelectedIds([]);
  }, []);

  const afterMutation = useCallback(() => {
    stopSelecting();
    // bumps the revision, which also reloads this list
    invalidate('documents', 'versions', 'tasks');
    void taxonomy.refresh();
  }, [stopSelecting, invalidate, taxonomy]);

  const restore = useCallback(
    async (ids: number[]) => {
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
    },
    [busy, paperless, showToast, afterMutation, list],
  );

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

  const onToggleRow = useCallback((id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);
  const onRestoreRow = useCallback(
    (id: number) => {
      void restore([id]);
    },
    [restore],
  );
  const onDeleteRow = useCallback((id: number) => {
    setPending({ scope: 'ids', ids: [id] });
  }, []);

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

  const itemCount = list.items.length;
  const renderItem = useCallback(
    ({ item, index }: { item: PaperlessDocument; index: number }) => {
      const first = index === 0;
      const last = index === itemCount - 1;
      const meta = [taxonomy.correspondentById(item.correspondent)?.name, taxonomy.documentTypeById(item.document_type)?.name]
        .filter(Boolean)
        .join(' · ');
      return (
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: first ? radius.card : 0,
            borderTopRightRadius: first ? radius.card : 0,
            borderBottomLeftRadius: last ? radius.card : 0,
            borderBottomRightRadius: last ? radius.card : 0,
            borderLeftWidth: StyleSheet.hairlineWidth,
            borderRightWidth: StyleSheet.hairlineWidth,
            borderTopWidth: first ? StyleSheet.hairlineWidth : 0,
            borderBottomWidth: last ? StyleSheet.hairlineWidth : 0,
            borderColor: colors.borderSubtle,
            overflow: 'hidden',
          }}
        >
          <TrashRow
            document={item}
            meta={meta}
            selecting={selecting}
            selected={selectedSet.has(item.id)}
            disabled={busy}
            isLast={last}
            onToggle={onToggleRow}
            onRestore={onRestoreRow}
            onDelete={onDeleteRow}
          />
        </View>
      );
    },
    [itemCount, taxonomy, colors.surface, colors.borderSubtle, radius.card, selecting, selectedSet, busy, onToggleRow, onRestoreRow, onDeleteRow],
  );

  const isIos = Platform.OS === 'ios';
  const collapsing = Platform.OS !== 'web';
  const [scrollY] = useState(() => new Animated.Value(0));
  const restOffset = isIos ? -insets.top : 0;
  const paddingTop = collapsing ? (isIos ? NAV_BAR_HEIGHT : insets.top + NAV_BAR_HEIGHT) : space.xs;
  const barScroll = useMemo(() => Animated.add(scrollY, -restOffset), [scrollY, restOffset]);
  const onScroll = useMemo(
    () => (collapsing ? Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true }) : undefined),
    [collapsing, scrollY],
  );

  const headerConfig = {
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
  };

  const listHeader = (
    <View style={{ gap: space.md, paddingBottom: list.items.length > 0 ? space.xs : 0 }}>
      <ScreenHeader
        title={headerConfig.title}
        subtitle={headerConfig.subtitle}
        trailing={collapsing ? undefined : headerConfig.trailing}
      />
      {list.error ? (
        <Banner tone="danger" title="Laden fehlgeschlagen" message={list.error} actionLabel="Erneut versuchen" onAction={() => void list.reload()} />
      ) : null}
      {list.loaded && list.items.length > 0 ? (
        <>
          <Banner
            tone="info"
            title="Hauptdokument wiederherstellen"
            message="Versionen eines gelöschten Dokuments kommen zusammen mit ihm zurück. Stelle deshalb immer das Hauptdokument wieder her, nicht eine einzelne Version."
          />
          <View style={styles.sectionAction}>
            <Button
              label={selecting ? (allSelected ? 'Keine auswählen' : 'Alle auswählen') : 'Auswählen'}
              variant="plain"
              size="small"
              onPress={
                selecting
                  ? () => setSelectedIds(allSelected ? [] : list.items.map((doc) => doc.id))
                  : () => setSelecting(true)
              }
            />
          </View>
        </>
      ) : null}
    </View>
  );

  const listEmpty = !list.loaded ? (
    <EmptyState loading title="Wird geladen …" />
  ) : list.error ? null : (
    <EmptyState icon="trash" title="Der Papierkorb ist leer" message="Gelöschte Dokumente erscheinen hier, bis sie endgültig entfernt werden." />
  );

  const listFooter = list.hasMore ? (
    <View style={{ marginTop: space.md }}>
      <Button label="Mehr laden" variant="secondary" loading={list.loadingMore} onPress={() => void list.loadMore()} />
    </View>
  ) : undefined;

  const extraData = useMemo(() => ({ selecting, selectedSet, busy }), [selecting, selectedSet, busy]);

  return (
    <View style={[styles.flex, { backgroundColor: colors.canvas }]}>
      <Animated.FlatList
        data={list.loaded ? list.items : []}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty ?? undefined}
        ListFooterComponent={listFooter}
        onScroll={onScroll}
        scrollEventThrottle={16}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        updateCellsBatchingPeriod={40}
        extraData={extraData}
        contentInsetAdjustmentBehavior={isIos ? 'automatic' : undefined}
        contentContainerStyle={{
          paddingTop,
          paddingHorizontal: gutter,
          paddingBottom: selecting ? layout.accessoryHeight + space.xxl * 2 : space.xxl,
          width: '100%',
          maxWidth: layout.maxContentWidth + gutter * 2,
          alignSelf: 'center',
        }}
        refreshControl={
          <RefreshControl
            refreshing={list.refreshing}
            onRefresh={() => void list.refresh()}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressViewOffset={collapsing && !isIos ? insets.top + NAV_BAR_HEIGHT : undefined}
          />
        }
      />
      {collapsing ? <CollapsingBar header={headerConfig} scrollY={barScroll} gutter={gutter} /> : null}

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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sectionAction: { flexDirection: 'row', justifyContent: 'flex-end' },
});
