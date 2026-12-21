import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StudiumConfigPath } from '../../api/studium';
import { Button, Icon, Text } from '../../components';
import type { StudiumPreview } from '../../studium/types';
import { useApi } from '../../state/AuthContext';
import { useTheme } from '../../theme';
import { isEmptyPreview, previewDate, previewSections, titleOutdatedText } from './logic';
import { PageModal } from './ui';

/** "Das ändert sich": what a configuration change does to numbers and titles. */
export function DryRunPreviewModal({
  preview,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  preview: StudiumPreview | null;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { colors, space } = useTheme();
  const sections = preview ? previewSections(preview) : [];
  return (
    <PageModal
      visible={preview !== null}
      title="Das ändert sich"
      onClose={onCancel}
      closeLabel="Abbrechen"
      footer={
        <View style={[styles.row, { gap: space.xs }]}>
          <Button label="Abbrechen" variant="secondary" onPress={onCancel} style={styles.flex} />
          <Button label={confirmLabel} variant={confirmLabel === 'Löschen' ? 'destructive' : 'primary'} onPress={onConfirm} style={styles.flex} />
        </View>
      }
    >
      {sections.map((section) => (
        <View key={section.key} style={{ gap: space.xs }}>
          <Text variant="subheadline" weight="700">
            {section.heading}
          </Text>
          <View style={{ backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden' }}>
            {section.entries.map((entry, index) => (
              <View
                key={entry.event}
                style={[
                  styles.entry,
                  { padding: space.sm, gap: space.xs },
                  index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator } : null,
                ]}
              >
                <Text variant="footnote" color="textSecondary" tabular style={styles.date}>
                  {previewDate(entry.start)}
                </Text>
                <View style={[styles.row, styles.flex, styles.wrap, { gap: space.xxs }]}>
                  {entry.old_label ? (
                    <>
                      <Text variant="footnote" color="textSecondary">
                        {entry.old_label}
                      </Text>
                      <Icon name="chevronRight" size={10} color="textTertiary" accessibilityLabel="wird zu" />
                    </>
                  ) : null}
                  <Text variant="footnote" weight="700">
                    {entry.new_label ?? 'ohne Nummer'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
          {section.more > 0 ? (
            <Text variant="footnote" color="textSecondary">{`… und ${section.more} weitere`}</Text>
          ) : null}
        </View>
      ))}
      {preview && preview.title_outdated > 0 ? (
        <Text variant="subheadline" color="warn" weight="600">
          {titleOutdatedText(preview.title_outdated)}
        </Text>
      ) : null}
    </PageModal>
  );
}

interface PendingQuestion {
  preview: StudiumPreview;
  label: string;
  resolve: (confirmed: boolean) => void;
}

/**
 * Dry run before a configuration write (level 2 servers only, see
 * `previewConfigChange`): resolves `true` when the change may be sent
 * (nothing to report, no preview possible, or confirmed) and `false` when the
 * user cancels. A missing preview throws (the API re-checks the level and
 * never resends).
 */
export function useConfirmChange() {
  const api = useApi();
  const [question, setQuestion] = useState<PendingQuestion | null>(null);

  const confirm = useCallback(
    async (method: 'POST' | 'PATCH' | 'DELETE', path: StudiumConfigPath, body: unknown, label: string): Promise<boolean> => {
      const preview = await api.studium.previewConfigChange(method, path, body);
      if (!preview || isEmptyPreview(preview)) return true;
      return new Promise<boolean>((resolve) => setQuestion({ preview, label, resolve }));
    },
    [api],
  );

  const answer = (confirmed: boolean) => {
    question?.resolve(confirmed);
    setQuestion(null);
  };

  const modal = (
    <DryRunPreviewModal
      preview={question?.preview ?? null}
      confirmLabel={question?.label ?? 'Speichern'}
      onConfirm={() => answer(true)}
      onCancel={() => answer(false)}
    />
  );

  return { confirm, modal };
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexWrap: 'wrap' },
  entry: { flexDirection: 'row', alignItems: 'center' },
  date: { width: 140 },
});
