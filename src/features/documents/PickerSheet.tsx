import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, EmptyState, Icon, InsetList, ListRow, Section, TextField } from '../../components';
import { selection as hapticSelection } from '../../lib/haptics';
import { useTheme } from '../../theme';
import { ModalSheet } from './ModalSheet';

export interface PickerItem {
  id: number;
  label: string;
  subtitle?: string;
  /** tag colour */
  color?: string | null;
  /** coloured dot (correspondent) */
  dotColor?: string | null;
}

export interface PickerSheetProps {
  visible: boolean;
  title: string;
  items: readonly PickerItem[];
  selected: readonly number[];
  /** several items (tags) or one */
  multi?: boolean;
  /** single mode: offer "Keine Auswahl" */
  allowNone?: boolean;
  noneLabel?: string;
  /** ids shown first as "Vorschläge" */
  suggestions?: readonly number[];
  onChange: (ids: number[]) => void;
  onClose: () => void;
}

/** Searchable list of taxonomy items in a page sheet (single or multi select). */
export function PickerSheet(props: PickerSheetProps) {
  // fresh search text and draft every time the sheet opens
  if (!props.visible) return null;
  return <PickerSheetContent {...props} />;
}

function PickerSheetContent({
  visible,
  title,
  items,
  selected,
  multi = false,
  allowNone = true,
  noneLabel = 'Keine Auswahl',
  suggestions,
  onChange,
  onClose,
}: PickerSheetProps) {
  const { colors, space } = useTheme();
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<number[]>(() => [...selected]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle ? items.filter((item) => item.label.toLowerCase().includes(needle)) : [...items];
    // selected first in multi mode, then by name
    return list.sort((a, b) => a.label.localeCompare(b.label, 'de'));
  }, [items, query]);

  const suggested = useMemo(
    () => (suggestions ?? []).map((id) => items.find((item) => item.id === id)).filter((item): item is PickerItem => Boolean(item)),
    [items, suggestions],
  );

  const toggle = (id: number) => {
    hapticSelection();
    if (multi) {
      setDraft((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    } else {
      onChange([id]);
      onClose();
    }
  };

  const done = () => {
    onChange(draft);
    onClose();
  };

  const current = multi ? draft : [...selected];

  return (
    <ModalSheet
      visible={visible}
      title={title}
      subtitle={multi ? (draft.length ? `${draft.length} ausgewählt` : undefined) : undefined}
      onClose={multi ? done : onClose}
      footer={multi ? <Button label="Fertig" onPress={done} size="large" fullWidth /> : undefined}
    >
      <TextField
        icon="search"
        placeholder="Suchen"
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
      />

      {suggested.length && !query ? (
        <Section title="Vorschläge">
          <View style={[styles.chips, { gap: space.xs }]}>
            {suggested.map((item) => (
              <Chip
                key={item.id}
                label={item.label}
                color={item.color}
                dotColor={item.dotColor}
                icon={current.includes(item.id) ? 'check' : 'add'}
                selected={current.includes(item.id)}
                onPress={() => toggle(item.id)}
              />
            ))}
          </View>
        </Section>
      ) : null}

      <InsetList>
        {!multi && allowNone && !query ? (
          <ListRow
            title={noneLabel}
            onPress={() => {
              onChange([]);
              onClose();
            }}
            accessory={current.length === 0 ? <Icon name="check" size={16} color="accent" weight="semibold" /> : undefined}
            isLast={filtered.length === 0}
          />
        ) : null}
        {filtered.map((item, index) => {
          const active = current.includes(item.id);
          return (
            <ListRow
              key={item.id}
              title={item.label}
              subtitle={item.subtitle}
              numberOfLines={1}
              leading={
                item.color || item.dotColor ? (
                  <View style={[styles.leadingDot, { width: 30 }]}>
                    <View style={[styles.dot, { backgroundColor: item.color ?? item.dotColor ?? colors.pill }]} />
                  </View>
                ) : undefined
              }
              selected={active}
              accessory={active ? <Icon name="check" size={16} color="accent" weight="semibold" /> : undefined}
              onPress={() => toggle(item.id)}
              isLast={index === filtered.length - 1}
            />
          );
        })}
      </InsetList>
      {filtered.length === 0 ? <EmptyState icon="search" title="Keine Treffer" message={query ? `Nichts passt zu „${query}“.` : undefined} /> : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  leadingDot: { alignItems: 'center', justifyContent: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
