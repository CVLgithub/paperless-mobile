import React, { memo } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { DocumentThumbnail, Icon, Text, usePressFeedback } from '../../components';
import type { PaperlessDocument } from '../../api/types';
import { formatDate } from '../../lib/format';
import { impactLight } from '../../lib/haptics';
import { useTaxonomyLookup } from '../../state/TaxonomyContext';
import type { StudiumAssignmentBadge } from '../../studium/types';
import { isHexColor, useTheme } from '../../theme';
import { visibleTagIds } from './filterState';
import { StudiumBadge } from './StudiumBadge';

/** Paper aspect of grid cards (web Redesign `1 / 1.32`). */
export const CARD_ASPECT = 1.32;

export interface DocumentCardProps {
  doc: PaperlessDocument;
  width: number;
  badge?: StudiumAssignmentBadge;
  unread?: boolean;
  selectMode?: boolean;
  selected?: boolean;
  onPress: (doc: PaperlessDocument) => void;
  onLongPress?: (doc: PaperlessDocument) => void;
  onToggleSelect?: (doc: PaperlessDocument) => void;
  onPreview?: (doc: PaperlessDocument) => void;
}

/** Grid card: white paper sheet with overlays, title, meta row, badges, tag dots. */
export const DocumentCard = memo(function DocumentCard({
  doc,
  width,
  badge,
  unread = false,
  selectMode = false,
  selected = false,
  onPress,
  onLongPress,
  onToggleSelect,
  onPreview,
}: DocumentCardProps) {
  const { colors, space, radius, shadows } = useTheme();
  const taxonomy = useTaxonomyLookup();
  const press = usePressFeedback();
  const height = Math.round(width * CARD_ASPECT);
  const typeName = doc.document_type ? taxonomy.documentTypeById(doc.document_type)?.name : undefined;
  const correspondent = doc.correspondent ? taxonomy.correspondentById(doc.correspondent)?.name : undefined;
  const versionCount = doc.versions?.length ?? 0;
  const tags = visibleTagIds(doc, taxonomy.inboxTagIds);
  const title = doc.title || 'Ohne Titel';

  return (
    <Animated.View style={[press.animatedStyle, { width }]}>
      <Pressable
        onPress={() => {
          impactLight();
          onPress(doc);
        }}
        onLongPress={onLongPress ? () => onLongPress(doc) : undefined}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={[title, correspondent, formatDate(doc.created), selected ? 'ausgewählt' : ''].filter(Boolean).join(', ')}
        style={{ gap: space.xs }}
      >
        <View
          style={[
            styles.sheet,
            shadows.paper,
            {
              height,
              borderRadius: radius.md,
              backgroundColor: colors.paper,
              borderColor: selected ? colors.accent : colors.paperBorder,
              borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
            },
          ]}
        >
          <DocumentThumbnail
            documentId={doc.id}
            cacheKey={doc.modified}
            width={width - (selected ? 4 : 0)}
            height={height - (selected ? 4 : 0)}
            radius={radius.md - 1}
            style={styles.thumb}
          />
          {selected ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.accentSoft, borderRadius: radius.md }]} /> : null}
          {selected ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ring, { borderRadius: radius.md + 3, borderColor: colors.accentRing }]} />
          ) : null}

          {onPreview && !selectMode ? (
            <Pressable
              onPress={() => onPreview(doc)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Vorschau öffnen"
              style={[styles.overlay, styles.topLeft, styles.round, { backgroundColor: colors.glassStrong }]}
            >
              <Icon name="eye" size={14} color="text" weight="medium" />
            </Pressable>
          ) : null}

          {selectMode || onToggleSelect ? (
            <Pressable
              onPress={() => onToggleSelect?.(doc)}
              hitSlop={8}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={selected ? 'Auswahl aufheben' : 'Auswählen'}
              style={[
                styles.overlay,
                styles.topRight,
                styles.round,
                {
                  backgroundColor: selected ? colors.accent : colors.glassStrong,
                  borderColor: selected ? colors.paper : colors.borderMedium,
                  borderWidth: 1.5,
                  opacity: selectMode || selected ? 1 : 0.55,
                },
              ]}
            >
              {selected ? <Icon name="check" size={12} color="onAccent" weight="bold" /> : null}
            </Pressable>
          ) : null}

          {typeName ? (
            <View style={[styles.overlay, styles.bottomLeft, styles.tag, { backgroundColor: colors.pageBadge, maxWidth: width - 60 }]}>
              <Text variant="caption2" rawColor={colors.pageBadgeText} weight="600" numberOfLines={1}>
                {typeName}
              </Text>
            </View>
          ) : null}
          {doc.page_count ? (
            <View style={[styles.overlay, styles.bottomRight, styles.tag, { backgroundColor: colors.pageBadge }]}>
              <Text variant="caption2" rawColor={colors.pageBadgeText} weight="600" tabular>
                {doc.page_count} S.
              </Text>
            </View>
          ) : null}
        </View>

        <View style={{ gap: 3, paddingHorizontal: 2 }}>
          <Text variant="footnote" weight="600" numberOfLines={2}>
            {title}
          </Text>
          <View style={[styles.meta, { gap: space.xxs }]}>
            <Text variant="caption1" color="textSecondary" tabular numberOfLines={1} style={styles.shrink}>
              {correspondent ? `${correspondent} · ` : ''}
              {formatDate(doc.created)}
            </Text>
          </View>
          <View style={[styles.meta, { gap: space.xxs }]}>
            <StudiumBadge badge={badge} />
            {versionCount > 1 ? (
              <View style={[styles.version, { backgroundColor: unread ? colors.accentSoft : colors.pill }]}>
                {unread ? <View style={[styles.unreadDot, { backgroundColor: colors.accent }]} /> : null}
                <Text variant="caption2" weight="600" color={unread ? 'accent' : 'textSecondary'} tabular>
                  v{versionCount}
                </Text>
              </View>
            ) : null}
            {tags.length ? (
              <View style={[styles.dots, { gap: 3 }]} accessibilityLabel={`${tags.length} Tags`}>
                {tags.map((id) => {
                  const color = taxonomy.tagById(id)?.color;
                  return <View key={id} style={[styles.tagDot, { backgroundColor: isHexColor(color) ? color : colors.borderStrong }]} />;
                })}
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  sheet: { borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  thumb: { borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  ring: { margin: -4, borderWidth: 3 },
  overlay: { position: 'absolute' },
  topLeft: { top: 8, left: 8 },
  topRight: { top: 8, right: 8 },
  bottomLeft: { bottom: 8, left: 8 },
  bottomRight: { bottom: 8, right: 8 },
  round: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  tag: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  version: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 20, borderRadius: 10, paddingHorizontal: 6 },
  unreadDot: { width: 6, height: 6, borderRadius: 3 },
  dots: { flexDirection: 'row', alignItems: 'center', marginLeft: 2 },
  tagDot: { width: 8, height: 8, borderRadius: 4 },
});
