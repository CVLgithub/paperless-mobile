import React, { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { MatchingModel } from '../../api/types';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { correspondentColor, useTheme } from '../../theme';
import { FilterPill } from './FilterPill';
import {
  excludeQuickFilter,
  quickFilterState,
  toggleQuickFilter,
  type DocumentFilterState,
  type IdFilter,
} from './filterState';

export interface QuickFilterBarProps {
  filters: DocumentFilterState;
  onChange: (next: DocumentFilterState) => void;
  /** horizontal inset matching the screen gutter */
  inset: number;
  /** chips before the document types (active saved view, custom field query) */
  leading?: ReactNode;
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
 * Quick filters in two horizontal rows, like the web Redesign: document types,
 * then correspondents. The Filter button sits next to the list switcher
 * (`FilterButton`). Same include/exclude
 * semantics as the web: tap includes, tapping the only include
 * excludes, tapping an exclude clears; long press excludes directly.
 *
 * Active filters are ranked first, but only for filters set from outside (Filter
 * sheet, links): a pill tapped here stays where it is instead of jumping to the
 * front under the finger.
 */
export function QuickFilterBar({ filters, onChange, inset, leading }: QuickFilterBarProps) {
  const { space } = useTheme();
  const { document_types, correspondents } = useTaxonomy();
  // last state emitted by the bar itself, and the state the order is based on
  const [emitted, setEmitted] = useState<DocumentFilterState | null>(null);
  const [orderBasis, setOrderBasis] = useState(filters);
  if (filters !== emitted && filters !== orderBasis) setOrderBasis(filters);
  const basis = filters === emitted ? orderBasis : filters;
  const types = useMemo(() => rank(document_types, basis.documentTypes), [document_types, basis.documentTypes]);
  const modules = useMemo(() => rank(correspondents, basis.correspondents), [correspondents, basis.correspondents]);
  const emit = (next: DocumentFilterState) => {
    setEmitted(next);
    onChange(next);
  };

  // each row scrolls on its own, bleeding into the screen gutter
  const rowStyle = { marginHorizontal: -inset };
  const rowContent = [styles.row, { gap: space.xs, paddingHorizontal: inset }];

  return (
    <View style={{ gap: space.xs }}>
      {leading || types.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={rowContent}
          style={rowStyle}
          keyboardShouldPersistTaps="handled"
          accessibilityLabel="Dokumenttypen"
        >
          {leading}
          {types.map((type) => (
            <FilterPill
              key={`t${type.id}`}
              label={type.name}
              state={quickFilterState(filters.documentTypes, type.id)}
              onPress={() => emit({ ...filters, documentTypes: toggleQuickFilter(filters.documentTypes, type.id) })}
              onLongPress={() => emit({ ...filters, documentTypes: excludeQuickFilter(filters.documentTypes, type.id) })}
            />
          ))}
        </ScrollView>
      ) : null}
      {modules.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={rowContent}
          style={rowStyle}
          keyboardShouldPersistTaps="handled"
          accessibilityLabel="Korrespondenten"
        >
          {modules.map((module) => (
            <FilterPill
              key={`c${module.id}`}
              label={module.name}
              dotColor={correspondentColor(module.id)}
              state={quickFilterState(filters.correspondents, module.id)}
              onPress={() => emit({ ...filters, correspondents: toggleQuickFilter(filters.correspondents, module.id) })}
              onLongPress={() => emit({ ...filters, correspondents: excludeQuickFilter(filters.correspondents, module.id) })}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center' },
});
