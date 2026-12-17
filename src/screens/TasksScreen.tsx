import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeApiError } from '../api/client';
import type { PaperlessTask } from '../api/types';
import { Banner, Button, Chip, EmptyState, SheetContainer, SheetHeader, ToastProvider, useToast } from '../components';
import { TaskCard } from '../features/ablage/TaskCard';
import { TASK_FILTERS, isTaskActive, statusesForFilter, type TaskFilter } from '../features/ablage/taskLogic';
import { usePagedList } from '../features/ablage/usePagedList';
import { useAppActions, useRevision } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTheme } from '../theme';

const PAGE_SIZE = 25;
const POLL_MS = 5_000;

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function openDocument(id: number) {
  // leave the sheet first, the document is a full page
  if (router.canDismiss()) router.dismiss();
  router.push({ pathname: '/dokument/[id]', params: { id: String(id) } });
}

const keyExtractor = (task: PaperlessTask) => String(task.id);

/** `/aufgaben`: background work of the server with status, result and acknowledgement. */
export function TasksScreen() {
  return (
    <ToastProvider inSheet>
      <TasksSheet />
    </ToastProvider>
  );
}

function TasksSheet() {
  const { paperless } = useApi();
  const { invalidate } = useAppActions();
  const { showToast } = useToast();
  const { space } = useTheme();
  const revision = useRevision('tasks');
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [unacknowledged, setUnacknowledged] = useState(0);
  const [acknowledgingAll, setAcknowledgingAll] = useState(false);

  const countUnacknowledged = useCallback(async () => {
    try {
      const response = await paperless.tasks.list({ acknowledged: false, page_size: 1 });
      setUnacknowledged(response.count);
    } catch {
      // the list below reports connection problems
    }
  }, [paperless]);

  useEffect(() => {
    void Promise.resolve().then(countUnacknowledged);
  }, [countUnacknowledged, revision]);

  const acknowledgeAll = async () => {
    setAcknowledgingAll(true);
    try {
      await paperless.tasks.acknowledgeAll();
      invalidate('tasks');
      showToast('Alle Aufgaben quittiert', { tone: 'success' });
    } catch (error) {
      showToast(describeApiError(error, 'Quittieren fehlgeschlagen.'), { tone: 'error' });
    } finally {
      setAcknowledgingAll(false);
    }
  };

  return (
    <SheetContainer scroll={false} header={<SheetHeader title="Aufgaben" onClose={close} />}>
      <View style={{ gap: space.sm, paddingBottom: space.sm }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
          {TASK_FILTERS.map((option) => (
            <Chip key={option.value} label={option.label} selected={option.value === filter} onPress={() => setFilter(option.value)} />
          ))}
        </ScrollView>
        {unacknowledged > 0 ? (
          <Button label="Alle quittieren" icon="selectAll" variant="soft" size="small" loading={acknowledgingAll} onPress={() => void acknowledgeAll()} />
        ) : null}
      </View>
      <TaskList key={filter} filter={filter} onPoll={countUnacknowledged} />
    </SheetContainer>
  );
}

function TaskList({ filter, onPoll }: { filter: TaskFilter; onPoll: () => Promise<void> }) {
  const { paperless } = useApi();
  const { invalidate } = useAppActions();
  const { showToast } = useToast();
  const { colors, space } = useTheme();
  const insets = useSafeAreaInsets();
  const revision = useRevision('tasks');
  const [acknowledging, setAcknowledging] = useState<number[]>([]);
  const acknowledgingSet = useMemo(() => new Set(acknowledging), [acknowledging]);

  const fetchPage = useCallback(
    (page: number, pageSize: number) => {
      const status = statusesForFilter(filter);
      return paperless.tasks.list({ page, page_size: pageSize, ...(status ? { status } : null) });
    },
    [paperless, filter],
  );
  const cacheOptions = useMemo(
    () => ({ cacheKey: `tasks:list:${filter}`, tags: ['tasks'] as const, staleTimeMs: 10_000 }),
    [filter],
  );
  const list = usePagedList<PaperlessTask>(fetchPage, PAGE_SIZE, revision, 'Aufgaben konnten nicht geladen werden.', cacheOptions);
  const { reload } = list;

  const hasActive = list.items.some(isTaskActive);
  useFocusEffect(
    useCallback(() => {
      if (!hasActive) return;
      const timer = setInterval(() => {
        void reload();
        void onPoll();
      }, POLL_MS);
      return () => clearInterval(timer);
    }, [hasActive, reload, onPoll]),
  );

  const acknowledge = useCallback(
    async (task: PaperlessTask) => {
      setAcknowledging((prev) => [...prev, task.id]);
      try {
        await paperless.tasks.acknowledge([task.id]);
        invalidate('tasks');
        showToast('Aufgabe quittiert', { tone: 'success' });
      } catch (error) {
        showToast(describeApiError(error, 'Quittieren fehlgeschlagen.'), { tone: 'error' });
      } finally {
        setAcknowledging((prev) => prev.filter((id) => id !== task.id));
      }
    },
    [paperless, invalidate, showToast],
  );

  const onAcknowledge = useCallback(
    (task: PaperlessTask) => {
      void acknowledge(task);
    },
    [acknowledge],
  );

  const renderItem = useCallback(
    ({ item }: { item: PaperlessTask }) => (
      <TaskCard
        task={item}
        acknowledging={acknowledgingSet.has(item.id)}
        onAcknowledge={onAcknowledge}
        onOpenDocument={openDocument}
      />
    ),
    [acknowledgingSet, onAcknowledge],
  );

  const handleEndReached = useCallback(() => {
    if (list.hasMore && !list.error) void list.loadMore();
  }, [list]);

  return (
    <FlatList
      data={list.items}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      extraData={acknowledgingSet}
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      windowSize={7}
      updateCellsBatchingPeriod={40}
      contentContainerStyle={{ gap: space.sm, paddingBottom: Math.max(insets.bottom, space.md) }}
      refreshControl={
        <RefreshControl
          refreshing={list.refreshing}
          onRefresh={() => {
            void list.refresh();
            void onPoll();
          }}
          tintColor={colors.accent}
          colors={[colors.accent]}
        />
      }
      ListHeaderComponent={
        list.error ? (
          <Banner tone="danger" title="Laden fehlgeschlagen" message={list.error} actionLabel="Erneut versuchen" onAction={() => void reload()} />
        ) : undefined
      }
      ListEmptyComponent={
        !list.loaded ? (
          <EmptyState loading title="Wird geladen …" />
        ) : list.error ? undefined : (
          <EmptyState
            icon="tasks"
            title={filter === 'active' ? 'Gerade läuft nichts' : filter === 'failure' ? 'Keine Fehlschläge' : 'Keine Aufgaben'}
            message="Verarbeitungen des Servers erscheinen hier."
          />
        )
      }
      ListFooterComponent={list.loadingMore ? <ActivityIndicator color={colors.textSecondary} /> : undefined}
      onEndReachedThreshold={0.4}
      onEndReached={handleEndReached}
    />
  );
}
