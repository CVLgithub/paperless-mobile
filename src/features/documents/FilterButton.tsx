import React from 'react';
import { FilterPill } from './FilterPill';
import { activeFilterCount, type DocumentFilterState } from './filterState';

export interface FilterButtonProps {
  filters: DocumentFilterState;
  /** opens the Filter sheet */
  onOpen: () => void;
  /** long press while filters are active */
  onReset: () => void;
}

/** Round Filter icon next to the list switcher; a badge counts the active filters. */
export function FilterButton({ filters, onOpen, onReset }: FilterButtonProps) {
  const count = activeFilterCount(filters);
  return (
    <FilterPill
      label="Filter"
      icon="filter"
      iconOnly
      state="none"
      count={count || undefined}
      onPress={onOpen}
      onLongPress={count ? onReset : undefined}
      accessibilityHint={count ? 'Lange drücken setzt alle Filter zurück.' : undefined}
    />
  );
}
