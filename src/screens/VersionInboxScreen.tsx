import React, { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  Banner,
  EmptyState,
  GlassCircleButton,
  GlassPill,
  InsetList,
  ScreenContainer,
  Section,
  StatusBadge,
  Text,
  useToast,
} from '../components';
import { formatRelative } from '../lib/format';
import { impactLight } from '../lib/haptics';
import type { VersionInboxItem } from '../lib/versionInbox';
import { useAppActions, useVersionInbox } from '../state/AppStateContext';
import { useTheme } from '../theme';
import { mixHex } from '../theme/colorUtils';

/** Page „Versions-Posteingang“: Dokumente mit mehr als einer Version, neueste zuerst. */
export function VersionInboxScreen() {
  const { colors, space, radius } = useTheme();
  const { showToast } = useToast();
  const { versionInbox, versionInboxUnread, versionInboxLoading, versionInboxError } = useVersionInbox();
  const { refreshVersionInbox, markVersionRead, markAllVersionsRead } = useAppActions();

  const handleOpen = useCallback(
    (item: VersionInboxItem) => {
      if (item.unread) markVersionRead(item.documentId, item.latestVersionId);
      router.push({
        pathname: '/dokument/[id]',
        params: { id: String(item.documentId), tab: 'versions' },
      });
    },
    [markVersionRead],
  );

  const handleMarkRead = useCallback(
    (item: VersionInboxItem) => {
      impactLight();
      markVersionRead(item.documentId, item.latestVersionId);
    },
    [markVersionRead],
  );

  const handleMarkAllRead = useCallback(() => {
    impactLight();
    markAllVersionsRead();
    showToast('Alle Versionen als gelesen markiert.', { tone: 'success' });
  }, [markAllVersionsRead, showToast]);

  const unreadBg = mixHex(colors.surface, colors.accent, 0.07);
  const subtitle =
    versionInboxUnread > 0
      ? `${versionInboxUnread} ungelesen`
      : versionInbox.length > 0
        ? `${versionInbox.length} Dokumente mit Versionen`
        : undefined;

  return (
    <ScreenContainer
      header={{
        title: 'Neue Versionen',
        subtitle,
        leading: (
          <GlassCircleButton
            icon="back"
            onPress={() => router.back()}
            accessibilityLabel="Zurück"
          />
        ),
        trailing:
          versionInboxUnread > 0 ? (
            <GlassPill
              icon="check"
              label="Alle gelesen"
              onPress={handleMarkAllRead}
              accessibilityLabel="Alle Versionen als gelesen markieren"
            />
          ) : undefined,
      }}
      refreshing={versionInboxLoading}
      onRefresh={() => void refreshVersionInbox()}
    >
      {versionInboxError ? (
        <Banner
          tone="danger"
          icon="error"
          title="Laden fehlgeschlagen"
          message={versionInboxError}
          actionLabel="Erneut versuchen"
          onAction={() => void refreshVersionInbox()}
        />
      ) : null}

      {!versionInboxLoading && versionInbox.length === 0 ? (
        <EmptyState
          icon="versionInbox"
          title="Keine neuen Versionen"
          message="Dokumente mit mehreren Versionen erscheinen hier, sobald neue Stände hochgeladen oder zusammengeführt wurden."
        />
      ) : (
        <Section title={versionInboxUnread > 0 ? 'Versionsverlauf' : 'Alle versionierten Dokumente'}>
          <InsetList>
            {versionInbox.map((item, index) => {
              const isLast = index === versionInbox.length - 1;
              return (
                <View key={item.documentId}>
                  <Pressable
                    onPress={() => handleOpen(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title || `Dokument ${item.documentId}`}, Version ${item.versionCount}${item.unread ? ', ungelesen' : ''}`}
                    style={({ pressed }) => [
                      styles.row,
                      {
                        paddingHorizontal: space.md,
                        paddingVertical: space.sm,
                        gap: space.sm,
                        backgroundColor: pressed
                          ? colors.surfaceHover
                          : item.unread
                            ? unreadBg
                            : colors.transparent,
                      },
                    ]}
                  >
                    <View style={styles.dotSlot}>
                      {item.unread ? (
                        <View
                          style={[
                            styles.unreadHalo,
                            { backgroundColor: colors.accentSoft, borderRadius: radius.pill },
                          ]}
                        >
                          <View
                            style={[
                              styles.unreadDot,
                              { backgroundColor: colors.accent, borderRadius: radius.pill },
                            ]}
                          />
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.body}>
                      <Text
                        variant="subheadline"
                        weight={item.unread ? '600' : '400'}
                        color="text"
                        numberOfLines={2}
                      >
                        {item.title || `Dokument #${item.documentId}`}
                      </Text>

                      <View style={[styles.metaRow, { gap: space.xs }]}>
                        <StatusBadge
                          label={`v${item.versionCount}`}
                          tone={item.unread ? 'accent' : 'neutral'}
                        />
                        {item.latestVersionLabel ? (
                          <Text variant="footnote" color="textSecondary" numberOfLines={1} style={styles.labelFlex}>
                            {item.latestVersionLabel}
                          </Text>
                        ) : null}
                        <Text variant="caption1" color="textTertiary" tabular>
                          {formatRelative(item.latestAdded ?? item.modified)}
                        </Text>
                      </View>
                    </View>

                    {item.unread ? (
                      <GlassCircleButton
                        icon="check"
                        size={36}
                        iconSize={15}
                        iconColor="accent"
                        onPress={() => handleMarkRead(item)}
                        accessibilityLabel="Als gelesen markieren"
                      />
                    ) : null}
                  </Pressable>

                  {!isLast ? (
                    <View
                      style={[
                        styles.separator,
                        { backgroundColor: colors.borderSubtle, marginLeft: space.md + 16 + space.sm },
                      ]}
                    />
                  ) : null}
                </View>
              );
            })}
          </InsetList>
        </Section>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
  },
  dotSlot: {
    width: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadHalo: {
    width: 13,
    height: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    width: 7,
    height: 7,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  labelFlex: {
    flexShrink: 1,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
});
