import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Animated, Platform, RefreshControl, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeApiError } from '../api/client';
import type { CustomField, SavedView, StoragePath, Tag } from '../api/types';
import {
  Banner,
  CollapsingBar,
  ConfirmModal,
  EmptyState,
  GlassCircleButton,
  ListRow,
  NAV_BAR_HEIGHT,
  ScreenContainer,
  ScreenHeader,
  StatusBadge,
  TextField,
  useScreenGutter,
  useToast,
} from '../components';
import { BackButton } from '../features/ablage/FormControls';
import { TaxonomyEditor } from '../features/ablage/TaxonomyEditor';
import {
  KIND_META,
  dataTypeLabel,
  documentFilterParams,
  isStammdatenKind,
  savedViewSummary,
  type StammdatenItem,
  type StammdatenKind,
} from '../features/ablage/taxonomyLogic';
import { plural } from '../lib/format';
import { useAppActions } from '../state/AppStateContext';
import { useAuth } from '../state/AuthContext';
import { useTaxonomy, type TaxonomyLookupValue } from '../state/TaxonomyContext';
import { correspondentColor, isHexColor, savedViewIconName, useTheme } from '../theme';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function showDocuments(kind: StammdatenKind, id: number) {
  router.dismissTo({ pathname: '/(tabs)/dokumente', params: documentFilterParams(kind, id) });
}

function deleteMessage(kind: StammdatenKind, item: StammdatenItem): string {
  const count = 'document_count' in item ? (item.document_count ?? 0) : 0;
  const documents = plural(count, 'Dokument', 'Dokumenten');
  switch (kind) {
    case 'tags': {
      const children = (item as Tag).children?.length ?? 0;
      const base = count > 0 ? `Der Tag wird von ${documents} entfernt. Die Dokumente selbst bleiben erhalten.` : 'Der Tag wird gelöscht.';
      return children > 0 ? `${base} Auch alle untergeordneten Tags werden gelöscht.` : base;
    }
    case 'custom_fields':
      return count > 0
        ? `Das Feld und seine Werte in ${documents} werden unwiderruflich gelöscht.`
        : 'Das Feld wird unwiderruflich gelöscht.';
    case 'saved_views':
      return 'Nur die Ansicht wird gelöscht. Deine Dokumente bleiben unverändert.';
    default:
      return count > 0
        ? `Die Zuordnung wird bei ${documents} entfernt. Die Dokumente selbst bleiben erhalten.`
        : 'Der Eintrag wird gelöscht.';
  }
}

interface EditorState {
  open: boolean;
  item: StammdatenItem | null;
  /** remounts the editor for every opening */
  session: number;
}

const keyExtractor = (item: StammdatenItem) => String(item.id);

/** `/stammdaten/[kind]`: virtualized list, create, edit and delete one kind of Stammdaten. */
export function TaxonomyScreen() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  if (!isStammdatenKind(kind)) {
    return (
      <ScreenContainer header={{ title: 'Stammdaten', leading: <BackButton onPress={goBack} /> }}>
        <EmptyState icon="warning" title="Diese Stammdaten-Art gibt es nicht." />
      </ScreenContainer>
    );
  }
  return <KindScreen key={kind} kind={kind} />;
}

function KindScreen({ kind }: { kind: StammdatenKind }) {
  const taxonomy = useTaxonomy();
  const { api, can } = useAuth();
  const { invalidate } = useAppActions();
  const { showToast } = useToast();
  const { colors, space, radius, layout } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useScreenGutter();
  const meta = KIND_META[kind];

  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [editor, setEditor] = useState<EditorState>({ open: false, item: null, session: 0 });
  const [deleting, setDeleting] = useState<StammdatenItem | null>(null);
  const afterDismiss = useRef<(() => void) | null>(null);

  const all: readonly StammdatenItem[] = taxonomy[kind];
  const items = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('de');
    const filtered = term
      ? all.filter(
          (item) =>
            item.name.toLocaleLowerCase('de').includes(term) ||
            (kind === 'storage_paths' && (item as StoragePath).path.toLocaleLowerCase('de').includes(term)),
        )
      : [...all];
    return filtered.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  }, [all, search, kind]);

  const openEditor = useCallback(
    (item: StammdatenItem | null) => setEditor((prev) => ({ open: true, item, session: prev.session + 1 })),
    [],
  );
  const closeEditor = useCallback(() => setEditor((prev) => ({ ...prev, open: false })), []);
  /** iOS can only navigate or present the next modal once the editor is gone. */
  const closeEditorThen = useCallback(
    (action: () => void) => {
      closeEditor();
      if (Platform.OS === 'ios') afterDismiss.current = action;
      else action();
    },
    [closeEditor],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await taxonomy.refresh(kind);
    } finally {
      setRefreshing(false);
    }
  }, [taxonomy, kind]);

  const afterMutation = useCallback(() => {
    void taxonomy.refresh();
    invalidate('documents');
  }, [taxonomy, invalidate]);

  const confirmDelete = async () => {
    const item = deleting;
    if (!item) return;
    try {
      if (kind === 'saved_views') await api.paperless.savedViews.delete(item.id);
      else await api.paperless.taxonomy.delete(kind, item.id);
      setDeleting(null);
      showToast(`„${item.name}“ gelöscht`, { tone: 'success' });
      afterMutation();
    } catch (error) {
      setDeleting(null);
      showToast(describeApiError(error, 'Löschen fehlgeschlagen.'), { tone: 'error' });
    }
  };

  const mayChange = (item: StammdatenItem) => can('change', meta.model) && !('user_can_change' in item && item.user_can_change === false);
  const mayDelete = (item: StammdatenItem) => can('delete', meta.model) && !('user_can_change' in item && item.user_can_change === false);

  const firstLoad = !taxonomy.loaded && taxonomy.loading && all.length === 0;
  const itemCount = items.length;

  const renderItem = useCallback(
    ({ item, index }: { item: StammdatenItem; index: number }) => {
      const first = index === 0;
      const last = index === itemCount - 1;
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
          <EntryRow kind={kind} item={item} taxonomy={taxonomy} isLast={last} onEdit={openEditor} />
        </View>
      );
    },
    [itemCount, colors.surface, colors.borderSubtle, radius.card, kind, taxonomy, openEditor],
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
    title: meta.title,
    subtitle: firstLoad ? undefined : plural(all.length, 'Eintrag', 'Einträge'),
    leading: <BackButton onPress={goBack} />,
    trailing: can('add', meta.model) ? (
      <GlassCircleButton icon="add" accessibilityLabel={meta.createLabel} onPress={() => openEditor(null)} />
    ) : undefined,
  };

  const listHeader = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <ScreenHeader
        title={headerConfig.title}
        subtitle={headerConfig.subtitle}
        trailing={collapsing ? undefined : headerConfig.trailing}
      />
      <TextField
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder={`${meta.title} durchsuchen`}
        accessibilityLabel={`${meta.title} durchsuchen`}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
      />
      {taxonomy.error ? (
        <Banner tone="danger" title="Laden fehlgeschlagen" message={taxonomy.error} actionLabel="Erneut versuchen" onAction={() => void refresh()} />
      ) : null}
    </View>
  );

  const listEmpty = firstLoad ? (
    <EmptyState loading title="Wird geladen …" />
  ) : search.trim() ? (
    <EmptyState icon="search" title="Keine Treffer" message={`Nichts gefunden für „${search.trim()}“.`} />
  ) : (
    <EmptyState
      icon={meta.icon}
      title="Noch keine Einträge"
      actionLabel={can('add', meta.model) ? meta.createLabel : undefined}
      onAction={() => openEditor(null)}
    />
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.canvas }]}>
      <Animated.FlatList
        data={firstLoad ? [] : items}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        onScroll={onScroll}
        scrollEventThrottle={16}
        initialNumToRender={20}
        maxToRenderPerBatch={16}
        windowSize={7}
        updateCellsBatchingPeriod={40}
        contentInsetAdjustmentBehavior={isIos ? 'automatic' : undefined}
        contentContainerStyle={{
          paddingTop,
          paddingBottom: space.xxl,
          paddingHorizontal: gutter,
          width: '100%',
          maxWidth: layout.maxContentWidth + gutter * 2,
          alignSelf: 'center',
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressViewOffset={collapsing && !isIos ? insets.top + NAV_BAR_HEIGHT : undefined}
          />
        }
      />
      {collapsing ? <CollapsingBar header={headerConfig} scrollY={barScroll} gutter={gutter} /> : null}

      {editor.session > 0 ? (
        <TaxonomyEditor
          key={editor.session}
          visible={editor.open}
          kind={kind}
          item={editor.item}
          canSave={editor.item ? mayChange(editor.item) : can('add', meta.model)}
          canDelete={editor.item ? mayDelete(editor.item) : false}
          onClose={closeEditor}
          onDismiss={() => {
            const action = afterDismiss.current;
            afterDismiss.current = null;
            action?.();
          }}
          onSaved={(created) => {
            const message = created ? `${meta.singular} angelegt` : 'Änderungen gesichert';
            closeEditor();
            showToast(message, { tone: 'success' });
            afterMutation();
          }}
          onShowDocuments={(item) => closeEditorThen(() => showDocuments(kind, item.id))}
          onDelete={(item) => closeEditorThen(() => setDeleting(item))}
        />
      ) : null}

      <ConfirmModal
        visible={deleting !== null}
        title={deleting ? `„${deleting.name}“ löschen?` : ''}
        message={deleting ? deleteMessage(kind, deleting) : undefined}
        confirmLabel="Löschen"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </View>
  );
}

const ColorDot = memo(function ColorDot({ color }: { color: string }) {
  const { colors, layout, space, radius } = useTheme();
  return (
    <View style={{ width: layout.listIconBadge, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: space.md, height: space.md, borderRadius: radius.pill, backgroundColor: isHexColor(color) ? color : colors.neutralSeries }} />
    </View>
  );
});

const EntryRow = memo(function EntryRow({
  kind,
  item,
  taxonomy,
  isLast,
  onEdit,
}: {
  kind: StammdatenKind;
  item: StammdatenItem;
  taxonomy: TaxonomyLookupValue;
  isLast: boolean;
  onEdit: (item: StammdatenItem) => void;
}) {
  const { colors } = useTheme();
  const count = 'document_count' in item && item.document_count !== undefined ? String(item.document_count) : undefined;
  const handleEdit = useCallback(() => onEdit(item), [onEdit, item]);
  const common = { title: item.name, isLast, chevron: true, onPress: handleEdit, value: count };

  switch (kind) {
    case 'tags': {
      const tag = item as Tag;
      return (
        <ListRow
          {...common}
          leading={<ColorDot color={tag.color ?? colors.neutralSeries} />}
          accessory={tag.is_inbox_tag ? <StatusBadge label="Posteingang" tone="accent" /> : undefined}
        />
      );
    }
    case 'correspondents':
      return <ListRow {...common} leading={<ColorDot color={correspondentColor(item.id)} />} />;
    case 'document_types':
      return <ListRow {...common} icon={KIND_META.document_types.icon} />;
    case 'storage_paths':
      return <ListRow {...common} icon={KIND_META.storage_paths.icon} subtitle={(item as StoragePath).path} />;
    case 'custom_fields':
      return <ListRow {...common} icon={KIND_META.custom_fields.icon} subtitle={dataTypeLabel((item as CustomField).data_type)} />;
    case 'saved_views':
      return (
        <ListRow
          title={item.name}
          subtitle={savedViewSummary(item as SavedView, taxonomy.custom_fields, {
            tag: (id) => taxonomy.tagById(id)?.name,
            correspondent: (id) => taxonomy.correspondentById(id)?.name,
            document_type: (id) => taxonomy.documentTypeById(id)?.name,
            storage_path: (id) => taxonomy.storagePathById(id)?.name,
          })}
          icon={savedViewIconName((item as SavedView).icon)}
          isLast={isLast}
          onPress={() => showDocuments('saved_views', item.id)}
          accessory={<GlassCircleButton icon="edit" size={36} accessibilityLabel={`${item.name} bearbeiten`} onPress={handleEdit} />}
        />
      );
  }
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
