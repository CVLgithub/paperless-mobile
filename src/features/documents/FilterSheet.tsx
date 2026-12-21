import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, InsetList, ListRow, Section, Text } from '../../components';
import type { SavedView } from '../../api/types';
import { parseDateKey } from '../../lib/format';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { savedViewIconName, useTheme } from '../../theme';
import { DateField } from './DateField';
import { FilterPill } from './FilterPill';
import {
  activeFilterCount,
  emptyFilterState,
  excludeQuickFilter,
  quickFilterState,
  toggleQuickFilter,
  type DocumentFilterState,
  type FilterKind,
} from './filterState';
import { ModalSheet } from './ModalSheet';

export interface FilterSheetProps {
  visible: boolean;
  filters: DocumentFilterState;
  savedViews: readonly SavedView[];
  activeSavedViewId: number | null;
  onApply: (next: DocumentFilterState) => void;
  onSelectSavedView: (id: number | null) => void;
  onClose: () => void;
}

/** Full filter: tags, storage paths, created date range, saved views, reset. */
export function FilterSheet(props: FilterSheetProps) {
  if (!props.visible) return null;
  return <FilterSheetContent {...props} />;
}

function FilterSheetContent({ visible, filters, savedViews, activeSavedViewId, onApply, onSelectSavedView, onClose }: FilterSheetProps) {
  const { space } = useTheme();
  const { tags, storage_paths, inboxTagIds } = useTaxonomy();
  const [draft, setDraft] = useState<DocumentFilterState>(filters);
  const [from, setFrom] = useState(filters.createdFrom ?? '');
  const [to, setTo] = useState(filters.createdTo ?? '');
  const datesValid = (!from || parseDateKey(from)) && (!to || parseDateKey(to));

  const toggle = (kind: FilterKind, id: number, exclude = false) =>
    setDraft((prev) => ({ ...prev, [kind]: exclude ? excludeQuickFilter(prev[kind], id) : toggleQuickFilter(prev[kind], id) }));

  const apply = () => {
    onApply({ ...draft, createdFrom: from && parseDateKey(from) ? from : null, createdTo: to && parseDateKey(to) ? to : null });
    onClose();
  };

  const reset = () => {
    setDraft(emptyFilterState());
    setFrom('');
    setTo('');
  };

  const count = activeFilterCount({ ...draft, createdFrom: from || null, createdTo: to || null });
  const sortedTags = [...tags].sort((a, b) => {
    const inbox = Number(inboxTagIds.includes(b.id)) - Number(inboxTagIds.includes(a.id));
    return inbox || a.name.localeCompare(b.name, 'de');
  });

  return (
    <ModalSheet
      visible={visible}
      title="Filter"
      subtitle={count ? `${count} aktiv` : undefined}
      onClose={onClose}
      leading={<Button label="Zurücksetzen" variant="plain" size="small" onPress={reset} disabled={count === 0} />}
      footer={<Button label="Anwenden" onPress={apply} size="large" fullWidth disabled={!datesValid} />}
    >
      <Text variant="footnote" color="textSecondary">
        Tippen schließt ein, erneutes Tippen auf den einzigen Filter schließt aus. Lange drücken schließt direkt aus.
      </Text>

      {savedViews.length ? (
        <Section title="Gespeicherte Ansichten">
          <InsetList>
            {savedViews.map((view, index) => (
              <ListRow
                key={view.id}
                title={view.name}
                icon={savedViewIconName(view.icon)}
                selected={view.id === activeSavedViewId}
                value={view.id === activeSavedViewId ? 'Aktiv' : undefined}
                valueColor="accent"
                onPress={() => {
                  onSelectSavedView(view.id === activeSavedViewId ? null : view.id);
                  onClose();
                }}
                isLast={index === savedViews.length - 1}
              />
            ))}
          </InsetList>
        </Section>
      ) : null}

      <Section title="Tags">
        <View style={[styles.wrap, { gap: space.xs }]}>
          {sortedTags.map((tag) => (
            <FilterPill
              key={tag.id}
              label={tag.name}
              dotColor={tag.color}
              state={quickFilterState(draft.tags, tag.id)}
              onPress={() => toggle('tags', tag.id)}
              onLongPress={() => toggle('tags', tag.id, true)}
            />
          ))}
          {sortedTags.length === 0 ? (
            <Text variant="footnote" color="textTertiary">
              Keine Tags vorhanden.
            </Text>
          ) : null}
        </View>
      </Section>

      {storage_paths.length ? (
        <Section title="Speicherpfad">
          <View style={[styles.wrap, { gap: space.xs }]}>
            {storage_paths.map((path) => (
              <FilterPill
                key={path.id}
                label={path.name}
                icon="storagePath"
                state={quickFilterState(draft.storagePaths, path.id)}
                onPress={() => toggle('storagePaths', path.id)}
                onLongPress={() => toggle('storagePaths', path.id, true)}
              />
            ))}
          </View>
        </Section>
      ) : null}

      <Section title="Ausgestellt">
        <View style={{ gap: space.sm }}>
          <DateField label="Von" value={from} onChange={setFrom} />
          <DateField label="Bis" value={to} onChange={setTo} />
        </View>
      </Section>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
});
