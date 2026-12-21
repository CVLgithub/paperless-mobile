import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { DocumentThumbnail, Icon, Text } from '../../components';
import type { PaperlessDocument } from '../../api/types';
import { formatDate } from '../../lib/format';
import { impactLight } from '../../lib/haptics';
import { useTaxonomyLookup } from '../../state/TaxonomyContext';
import type { StudiumAssignmentBadge } from '../../studium/types';
import { correspondentColor, isHexColor, useTheme } from '../../theme';
import { visibleTagIds } from './filterState';
import { StudiumBadge } from './StudiumBadge';

export interface DocumentListRowProps {
  doc: PaperlessDocument;
  badge?: StudiumAssignmentBadge;
  unread?: boolean;
  selectMode?: boolean;
  selected?: boolean;
  isLast?: boolean;
  onPress: (doc: PaperlessDocument) => void;
  onLongPress?: (doc: PaperlessDocument) => void;
  onToggleSelect?: (doc: PaperlessDocument) => void;
}

/** Compact list row: select circle, 34×44 thumbnail, title, one meta line, badges + tag dots. */
export const DocumentListRow = memo(function DocumentListRow({
  doc,
  badge,
  unread = false,
  selectMode = false,
  selected = false,
  isLast = false,
  onPress,
  onLongPress,
  onToggleSelect,
}: DocumentListRowProps) {
  const { colors, space } = useTheme();
  const taxonomy = useTaxonomyLookup();
  const correspondent = doc.correspondent ? taxonomy.correspondentById(doc.correspondent)?.name : undefined;
  const typeName = doc.document_type ? taxonomy.documentTypeById(doc.document_type)?.name : undefined;
  const versionCount = doc.versions?.length ?? 0;
  const tags = visibleTagIds(doc, taxonomy.inboxTagIds, 5);
  const title = doc.title || 'Ohne Titel';

  return (
    <Pressable
      onPress={() => {
        impactLight();
        onPress(doc);
      }}
      onLongPress={onLongPress ? () => onLongPress(doc) : undefined}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={[title, correspondent, typeName, formatDate(doc.created), selected ? 'ausgewählt' : ''].filter(Boolean).join(', ')}
      style={({ pressed }) => ({ backgroundColor: pressed ? colors.surfaceHover : selected ? colors.accentSoft : colors.transparent })}
    >
      <View style={[styles.row, { paddingHorizontal: space.md, paddingVertical: space.xs + 2, gap: space.sm }]}>
        {selectMode ? (
          <Pressable
            onPress={() => onToggleSelect?.(doc)}
            hitSlop={10}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={selected ? 'Auswahl aufheben' : 'Auswählen'}
          >
            <Icon name={selected ? 'checkCircle' : 'unselected'} size={22} color={selected ? 'accent' : 'textTertiary'} />
          </Pressable>
        ) : null}
        <DocumentThumbnail documentId={doc.id} cacheKey={doc.modified} width={34} height={44} radius={5} unread={unread} />
        <View style={[styles.body, { gap: 3 }]}>
          <Text variant="subheadline" weight="600" numberOfLines={1}>
            {title}
          </Text>
          {correspondent || typeName ? (
            // one quiet line instead of a dot, a name and a type pill side by side
            <View style={[styles.line, { gap: 4 }]}>
              {correspondent ? <View style={[styles.dot, { backgroundColor: correspondentColor(doc.correspondent) }]} /> : null}
              <Text variant="caption1" color="textSecondary" numberOfLines={1} style={styles.shrink}>
                {[correspondent, typeName].filter(Boolean).join(' · ')}
              </Text>
            </View>
          ) : null}
          {badge?.event || badge?.problem || versionCount > 1 || tags.length ? (
            <View style={[styles.line, { gap: space.xxs }]}>
              <StudiumBadge badge={badge} />
              {versionCount > 1 ? (
                <View style={[styles.type, { backgroundColor: unread ? colors.accentSoft : colors.pill }]}>
                  <Text variant="caption2" weight="600" color={unread ? 'accent' : 'textSecondary'} tabular>
                    v{versionCount}
                  </Text>
                </View>
              ) : null}
              {tags.length ? (
                // tag colours as dots (like the cards); the names are in the inspector and the filter
                <View
                  style={[styles.line, { gap: 3, marginLeft: 2 }]}
                  accessible
                  accessibilityLabel={`Tags: ${tags.map((id) => taxonomy.tagById(id)?.name).filter(Boolean).join(', ')}`}
                >
                  {tags.map((id) => {
                    const color = taxonomy.tagById(id)?.color;
                    return <View key={id} style={[styles.tagDot, { backgroundColor: isHexColor(color) ? color : colors.borderStrong }]} />;
                  })}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
        <View style={styles.trailing}>
          <Text variant="caption1" color="textSecondary" tabular>
            {formatDate(doc.created)}
          </Text>
          {doc.page_count ? (
            <Text variant="caption2" color="textTertiary" tabular>
              {doc.page_count} S.
            </Text>
          ) : null}
        </View>
      </View>
      {!isLast ? <View style={[styles.separator, { marginLeft: space.md + (selectMode ? 34 : 0) + 34 + space.sm, backgroundColor: colors.separator }]} /> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  body: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  shrink: { flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  tagDot: { width: 8, height: 8, borderRadius: 4 },
  type: { height: 18, borderRadius: 9, paddingHorizontal: 6, justifyContent: 'center' },
  trailing: { alignItems: 'flex-end', gap: 2 },
  separator: { height: StyleSheet.hairlineWidth },
});
