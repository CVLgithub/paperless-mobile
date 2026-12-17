import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { MatchingModel } from '../../api/types';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { correspondentColor, useTheme } from '../../theme';
import { FilterPill } from './FilterPill';
import {
  activeFilterCount,
  excludeQuickFilter,
  quickFilterState,
  toggleQuickFilter,
  type DocumentFilterState,
  type IdFilter,
} from './filterState';

export interface QuickFilterBarProps {
  filters: DocumentFilterState;
  onChange: (next: DocumentFilterState) => void;
  onOpenFilter: () => void;
  /** horizontal inset matching the screen gutter */
  inset: number;
}

/** Active ones first, then by document count, then by name. */
function rank<T extends MatchingModel>(items: readonly T[], filter: IdFilter): T[] {
  const active = (id: number) => (filter.include.includes(id) || filter.exclude.includes(id) ? 1 : 0);
  return [...items].sort(
    (a, b) =>
      active(b.id) - active(a.id) || (b.document_count ?? 0) - (a.document_count ?? 0) || a.name.localeCompare(b.name, 'de'),
  );
}

/**
 * Horizontal quick filters (document types, correspondents) with the web
 * Redesign include/exclude semantics: tap includes, tapping the only include
 * excludes, tapping an exclude clears; long press excludes directly.
 */
export function QuickFilterBar({ filters, onChange, onOpenFilter, inset }: QuickFilterBarProps) {
  const { space } = useTheme();
  const { document_types, correspondents } = useTaxonomy();
  const types = useMemo(() => rank(document_types, filters.documentTypes), [document_types, filters.documentTypes]);
  const modules = useMemo(() => rank(correspondents, filters.correspondents), [correspondents, filters.correspondents]);
  const count = activeFilterCount(filters);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, { gap: space.xs, paddingHorizontal: inset }]}
      style={{ marginHorizontal: -inset }}
      keyboardShouldPersistTaps="handled"
    >
      <FilterPill label="Filter" icon="filter" state="none" count={count || undefined} onPress={onOpenFilter} />
      {types.map((type) => (
        <FilterPill
          key={`t${type.id}`}
          label={type.name}
          state={quickFilterState(filters.documentTypes, type.id)}
          onPress={() => onChange({ ...filters, documentTypes: toggleQuickFilter(filters.documentTypes, type.id) })}
          onLongPress={() => onChange({ ...filters, documentTypes: excludeQuickFilter(filters.documentTypes, type.id) })}
        />
      ))}
      {types.length && modules.length ? <View style={styles.divider} /> : null}
      {modules.map((module) => (
        <FilterPill
          key={`c${module.id}`}
          label={module.name}
          dotColor={correspondentColor(module.id)}
          state={quickFilterState(filters.correspondents, module.id)}
          onPress={() => onChange({ ...filters, correspondents: toggleQuickFilter(filters.correspondents, module.id) })}
          onLongPress={() => onChange({ ...filters, correspondents: excludeQuickFilter(filters.correspondents, module.id) })}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center' },
  divider: { width: 6 },
});
