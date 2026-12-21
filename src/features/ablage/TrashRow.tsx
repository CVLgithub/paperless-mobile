import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PaperlessDocument } from '../../api/types';
import { Button, DocumentThumbnail, Icon, StatusBadge, Text } from '../../components';
import { formatDateTime } from '../../lib/format';
import { selection } from '../../lib/haptics';
import { useTheme } from '../../theme';

export interface TrashRowProps {
  document: PaperlessDocument;
  /** correspondent and document type, already resolved */
  meta: string;
  selecting: boolean;
  selected: boolean;
  disabled: boolean;
  isLast: boolean;
  onToggle: (id: number) => void;
  onRestore: (id: number) => void;
  onDelete: (id: number) => void;
}

export const TrashRow = memo(function TrashRow({
  document,
  meta,
  selecting,
  selected,
  disabled,
  isLast,
  onToggle,
  onRestore,
  onDelete,
}: TrashRowProps) {
  const { colors, space, layout } = useTheme();
  const title = document.title || document.original_file_name || `Dokument #${document.id}`;
  const content = (
    <View
      style={[
        styles.row,
        { padding: space.sm, gap: space.sm, backgroundColor: selected ? colors.accentSoft : colors.transparent },
        isLast ? null : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
      ]}
    >
      {selecting ? (
        <View style={styles.check}>
          <Icon name={selected ? 'checkCircle' : 'unselected'} size={24} color={selected ? 'accent' : 'textTertiary'} />
        </View>
      ) : null}
      <DocumentThumbnail documentId={document.id} cacheKey={document.modified} width={56} />
      <View style={[styles.body, { gap: layout.textStackGap }]}>
        <Text variant="subheadline" weight="600" numberOfLines={2}>
          {title}
        </Text>
        {document.deleted_at ? (
          <Text variant="footnote" color="textSecondary" tabular>
            {`Gelöscht am ${formatDateTime(document.deleted_at)}`}
          </Text>
        ) : null}
        {meta ? (
          <Text variant="footnote" color="textSecondary" numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
        {document.root_document ? <StatusBadge label="Version" /> : null}
        {!selecting ? (
          <View style={[styles.actions, { gap: space.xs, marginTop: space.xxs }]}>
            <Button label="Wiederherstellen" icon="restore" variant="soft" size="small" disabled={disabled} onPress={() => onRestore(document.id)} />
            <Button label="Endgültig löschen" variant="destructive" size="small" disabled={disabled} onPress={() => onDelete(document.id)} />
          </View>
        ) : null}
      </View>
    </View>
  );

  if (!selecting) return content;
  return (
    <Pressable
      onPress={() => {
        selection();
        onToggle(document.id);
      }}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={title}
    >
      {content}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  check: { alignSelf: 'center' },
  body: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
