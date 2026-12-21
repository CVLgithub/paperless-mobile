import React, { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PaperlessTask } from '../../api/types';
import { Button, Icon, InsetList, StatusBadge, Text } from '../../components';
import { formatDateTime } from '../../lib/format';
import { extractRelatedDocumentId } from '../../lib/taskTracking';
import { useTheme } from '../../theme';
import { formatDuration, taskFilename, taskMessage, taskStatusMeta, taskTypeLabel } from './taskLogic';

export interface TaskCardProps {
  task: PaperlessTask;
  acknowledging: boolean;
  onAcknowledge: (task: PaperlessTask) => void;
  onOpenDocument: (id: number) => void;
}

export const TaskCard = memo(function TaskCard({ task, acknowledging, onAcknowledge, onOpenDocument }: TaskCardProps) {
  const { space, layout } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const status = taskStatusMeta(task);
  const type = taskTypeLabel(task);
  const filename = taskFilename(task);
  const duration = formatDuration(task.duration_seconds);
  const message = taskMessage(task);
  const documentId = extractRelatedDocumentId(task);
  const failed = task.status === 'failure';

  return (
    <InsetList>
      <View style={{ padding: space.md, gap: space.xs }}>
        <View style={[styles.header, { gap: space.xs }]}>
          <StatusBadge label={status.label} tone={status.tone} />
          <Text variant="caption1" color="textSecondary" tabular numberOfLines={1} style={styles.time}>
            {[formatDateTime(task.date_created), duration].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={{ gap: layout.textStackGap }}>
          <Text variant="subheadline" weight="600" numberOfLines={3}>
            {filename ?? type}
          </Text>
          {filename ? (
            <Text variant="footnote" color="textSecondary">
              {type}
            </Text>
          ) : null}
        </View>

        {message ? (
          <View style={{ gap: space.xxs }}>
            <Pressable
              onPress={() => setExpanded((value) => !value)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              style={[styles.toggle, { gap: space.xxs }]}
            >
              <Text variant="footnote" color={failed ? 'danger' : 'accent'} weight="600">
                {failed ? 'Fehlermeldung' : 'Ergebnis'}
              </Text>
              <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={11} color={failed ? 'danger' : 'accent'} weight="semibold" />
            </Pressable>
            {expanded ? (
              <Text variant="footnote" color="textSecondary" selectable>
                {message}
              </Text>
            ) : null}
          </View>
        ) : null}

        {documentId !== null || !task.acknowledged ? (
          <View style={[styles.actions, { gap: space.xs }]}>
            {documentId !== null ? (
              <Button label="Dokument öffnen" icon="document" variant="soft" size="small" onPress={() => onOpenDocument(documentId)} />
            ) : null}
            {!task.acknowledged ? (
              <Button label="Quittieren" icon="check" variant="secondary" size="small" loading={acknowledging} onPress={() => onAcknowledge(task)} />
            ) : null}
          </View>
        ) : null}
      </View>
    </InsetList>
  );
});

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  time: { flexShrink: 1 },
  toggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});
