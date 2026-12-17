import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { impactLight } from '../lib/haptics';
import { useAppActions, useJobs, useSelection, type BackgroundJob } from '../state/AppStateContext';
import { useTheme, type ColorTokenKey } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

/** Whether the accessory has something to show (the tab layout mounts it only then). */
export function useHasBottomAccessory(): boolean {
  const { selection } = useSelection();
  const { currentJob } = useJobs();
  return selection.active || currentJob !== null;
}

function jobIcon(job: BackgroundJob): string {
  if (job.status === 'error') return 'error';
  if (job.status === 'done') return 'checkCircle';
  return job.kind === 'merge' ? 'merge' : job.kind === 'versionUpload' ? 'versions' : 'upload';
}

function jobTint(job: BackgroundJob): ColorTokenKey {
  return job.status === 'error' ? 'danger' : job.status === 'done' ? 'success' : 'accent';
}

/**
 * Content of `NativeTabs.BottomAccessory` (iOS 26) and the floating bar on
 * other platforms: multi-select count with the quick action button, or the
 * newest background job (upload / merge) with its progress.
 * Rendered twice by iOS (regular + inline placement); all state lives in
 * AppStateContext.
 */
export function BottomAccessoryBar() {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const inline = placement === 'inline';
  const { colors, space, radius } = useTheme();
  const { selection, hasSelectionActions } = useSelection();
  const { currentJob } = useJobs();
  const { clearSelection, openSelectionActions, dismissJob } = useAppActions();

  if (selection.active) {
    const count = selection.ids.length;
    return (
      <View style={[styles.row, { paddingHorizontal: space.md, gap: space.sm }]}>
        <Pressable
          onPress={clearSelection}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Auswahl beenden"
          style={styles.iconButton}
        >
          <Icon name="close" size={15} weight="semibold" color="textSecondary" />
        </Pressable>
        <Text variant={inline ? 'footnote' : 'subheadline'} weight="600" style={styles.flex} numberOfLines={1}>
          {count === 0 ? 'Dokumente auswählen' : count === 1 ? '1 ausgewählt' : `${count} ausgewählt`}
        </Text>
        <Pressable
          onPress={() => {
            impactLight();
            openSelectionActions();
          }}
          disabled={count === 0 || !hasSelectionActions}
          accessibilityRole="button"
          accessibilityLabel="Aktionen für die Auswahl"
          style={[
            styles.action,
            {
              backgroundColor: count === 0 ? colors.pill : colors.accent,
              borderRadius: radius.pill,
              paddingHorizontal: inline ? space.xs : space.sm,
              gap: 4,
              opacity: hasSelectionActions ? 1 : 0.5,
            },
          ]}
        >
          <Icon name="moreCircle" size={14} weight="semibold" color={count === 0 ? 'textSecondary' : 'onAccent'} />
          {!inline ? (
            <Text variant="footnote" weight="600" color={count === 0 ? 'textSecondary' : 'onAccent'}>
              Aktionen
            </Text>
          ) : null}
        </Pressable>
      </View>
    );
  }

  if (!currentJob) return null;
  const job = currentJob;
  const running = job.status === 'running';
  const onPress = () => {
    impactLight();
    if (job.status === 'done' && job.documentId) {
      router.push(`/dokument/${job.documentId}`);
      dismissJob(job.id);
    } else {
      router.push('/aufgaben');
    }
  };

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${job.title}: ${job.phaseLabel}${job.error ? `. ${job.error}` : ''}`}
      style={[styles.row, { paddingHorizontal: space.md, gap: space.sm }]}
    >
      {running && job.progress === null ? (
        <ActivityIndicator size="small" color={colors.accent} />
      ) : (
        <Icon name={jobIcon(job)} size={inline ? 15 : 18} weight="semibold" color={jobTint(job)} />
      )}
      <View style={styles.flex}>
        <Text variant={inline ? 'caption1' : 'footnote'} weight="600" numberOfLines={1}>
          {inline ? job.phaseLabel : job.title}
        </Text>
        {!inline ? (
          <Text variant="caption1" color={job.status === 'error' ? 'danger' : 'textSecondary'} numberOfLines={1}>
            {job.error ?? job.phaseLabel}
          </Text>
        ) : null}
        {running && job.progress !== null ? (
          <View style={[styles.track, { backgroundColor: colors.subtle, marginTop: inline ? 2 : 4 }]}>
            <View
              style={[
                styles.fill,
                { backgroundColor: colors.accent, width: `${Math.round(Math.max(0.04, Math.min(1, job.progress)) * 100)}%` },
              ]}
            />
          </View>
        ) : null}
      </View>
      {!running ? (
        <Pressable
          onPress={() => dismissJob(job.id)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Hinweis schließen"
          style={styles.iconButton}
        >
          <Icon name="close" size={13} weight="semibold" color="textSecondary" />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  flex: { flex: 1, minWidth: 0 },
  iconButton: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  action: { flexDirection: 'row', alignItems: 'center', height: 30 },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2 },
});
