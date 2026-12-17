import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Button, Chip, Icon, Text, TextField } from '../../components';
import type { CustomField, CustomFieldInstance } from '../../api/types';
import { useApi } from '../../state/AuthContext';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { useTheme } from '../../theme';
import { customFieldInputText } from './customFieldValues';
import { DateField } from './DateField';
import { DocumentSearchPicker } from './DocumentSearchPicker';
import { PickerSheet } from './PickerSheet';

export interface CustomFieldsEditorProps {
  documentId: number;
  instances: CustomFieldInstance[];
  onChange: (instances: CustomFieldInstance[]) => void;
}

const DATA_TYPE_LABELS: Record<CustomField['data_type'], string> = {
  string: 'Text',
  longtext: 'Langer Text',
  url: 'URL',
  date: 'Datum',
  boolean: 'Ja/Nein',
  integer: 'Ganzzahl',
  float: 'Zahl',
  monetary: 'Betrag',
  select: 'Auswahl',
  documentlink: 'Dokumentverknüpfung',
};

/** Editor for the custom fields of a document (all data types), add and remove. */
export function CustomFieldsEditor({ documentId, instances, onChange }: CustomFieldsEditorProps) {
  const { space } = useTheme();
  const { custom_fields, customFieldById } = useTaxonomy();
  const [adding, setAdding] = useState(false);
  const used = instances.map((instance) => instance.field);
  const available = custom_fields.filter((field) => !used.includes(field.id));

  const setValue = (fieldId: number, value: unknown) =>
    onChange(instances.map((instance) => (instance.field === fieldId ? { ...instance, value } : instance)));
  const remove = (fieldId: number) => onChange(instances.filter((instance) => instance.field !== fieldId));

  return (
    <View style={{ gap: space.md }}>
      {instances.length === 0 ? (
        <Text variant="footnote" color="textTertiary">
          Keine eigenen Felder.
        </Text>
      ) : null}
      {instances.map((instance) => {
        const field = customFieldById(instance.field);
        return (
          <CustomFieldRow
            key={instance.field}
            documentId={documentId}
            field={field}
            fieldId={instance.field}
            value={instance.value}
            onChange={(value) => setValue(instance.field, value)}
            onRemove={() => remove(instance.field)}
          />
        );
      })}
      <Button label="Feld hinzufügen" icon="add" variant="secondary" size="small" disabled={!available.length} onPress={() => setAdding(true)} />
      <PickerSheet
        visible={adding}
        title="Feld hinzufügen"
        items={available.map((field) => ({ id: field.id, label: field.name, subtitle: DATA_TYPE_LABELS[field.data_type] }))}
        selected={[]}
        allowNone={false}
        onChange={([id]) => {
          if (id === undefined) return;
          const field = customFieldById(id);
          onChange([...instances, { field: id, value: field?.data_type === 'boolean' ? false : field?.data_type === 'documentlink' ? [] : null }]);
        }}
        onClose={() => setAdding(false)}
      />
    </View>
  );
}

interface CustomFieldRowProps {
  documentId: number;
  field: CustomField | undefined;
  fieldId: number;
  value: unknown;
  onChange: (value: unknown) => void;
  onRemove: () => void;
}

function CustomFieldRow({ documentId, field, fieldId, value, onChange, onRemove }: CustomFieldRowProps) {
  const { space } = useTheme();
  const name = field?.name ?? `Feld #${fieldId}`;
  const type = field?.data_type ?? 'string';

  return (
    <View style={{ gap: space.xxs + 2 }}>
      <View style={[styles.labelRow, { gap: space.xs }]}>
        <Text variant="footnote" color="textSecondary" weight="600" style={styles.flex} numberOfLines={1}>
          {name}
        </Text>
        <Text variant="caption2" color="textTertiary">
          {DATA_TYPE_LABELS[type]}
        </Text>
        <Pressable onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${name} entfernen`}>
          <Icon name="close" size={12} color="textTertiary" weight="semibold" />
        </Pressable>
      </View>
      <CustomFieldInput documentId={documentId} field={field} type={type} value={value} onChange={onChange} />
    </View>
  );
}

function CustomFieldInput({
  documentId,
  field,
  type,
  value,
  onChange,
}: {
  documentId: number;
  field: CustomField | undefined;
  type: CustomField['data_type'];
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const { space } = useTheme();
  const [selectOpen, setSelectOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);

  switch (type) {
    case 'boolean':
      return (
        <View style={styles.labelRow}>
          <Text variant="body" style={styles.flex}>
            {value === true ? 'Ja' : 'Nein'}
          </Text>
          <Switch value={value === true} onValueChange={onChange} />
        </View>
      );
    case 'date':
      return <DateField value={customFieldInputText(value)} onChange={(text) => onChange(text || null)} />;
    case 'longtext':
      return (
        <TextField
          value={customFieldInputText(value)}
          onChangeText={onChange}
          multiline
          style={styles.multiline}
          placeholder="Text"
        />
      );
    case 'integer':
    case 'float':
      return (
        <TextField
          value={customFieldInputText(value)}
          onChangeText={onChange}
          keyboardType={type === 'integer' ? 'number-pad' : 'decimal-pad'}
          placeholder={type === 'integer' ? '0' : '0,0'}
        />
      );
    case 'monetary':
      return (
        <TextField
          value={customFieldInputText(value)}
          onChangeText={onChange}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder={`${field?.extra_data?.default_currency ?? 'EUR'}0.00`}
        />
      );
    case 'url':
      return (
        <TextField
          value={customFieldInputText(value)}
          onChangeText={onChange}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://"
        />
      );
    case 'select': {
      const options = field?.extra_data?.select_options ?? [];
      const selected = options.findIndex((option) => option.id === value || option.label === value);
      return (
        <>
          <Button
            label={selected >= 0 ? options[selected].label : 'Auswählen …'}
            variant="secondary"
            size="small"
            icon="chevronDown"
            onPress={() => setSelectOpen(true)}
            style={styles.start}
          />
          <PickerSheet
            visible={selectOpen}
            title={field?.name ?? 'Auswahl'}
            items={options.map((option, index) => ({ id: index, label: option.label }))}
            selected={selected >= 0 ? [selected] : []}
            onChange={([index]) => onChange(index === undefined ? null : (options[index]?.id ?? null))}
            onClose={() => setSelectOpen(false)}
          />
        </>
      );
    }
    case 'documentlink': {
      const ids = Array.isArray(value) ? value.filter((x): x is number => typeof x === 'number') : [];
      return (
        <View style={{ gap: space.xs }}>
          <LinkedDocuments ids={ids} onRemove={(id) => onChange(ids.filter((x) => x !== id))} />
          <Button label="Dokument verknüpfen" icon="link" variant="secondary" size="small" onPress={() => setLinkOpen(true)} style={styles.start} />
          <DocumentSearchPicker
            visible={linkOpen}
            title="Dokument verknüpfen"
            excludeIds={[documentId, ...ids]}
            onPick={(doc) => onChange([...ids, doc.id])}
            onClose={() => setLinkOpen(false)}
          />
        </View>
      );
    }
    default:
      return <TextField value={customFieldInputText(value)} onChangeText={onChange} placeholder="Text" />;
  }
}

function LinkedDocuments({ ids, onRemove }: { ids: number[]; onRemove: (id: number) => void }) {
  const { space } = useTheme();
  const { paperless } = useApi();
  const key = ids.join(',');
  const [titles, setTitles] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!key) return;
    let alive = true;
    paperless.documents
      .list({ id__in: key, page_size: 100, fields: 'id,title' })
      .then((response) => {
        if (!alive) return;
        const next: Record<number, string> = {};
        for (const doc of response.results ?? []) next[doc.id] = doc.title ?? '';
        setTitles(next);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [paperless, key]);

  const chips = useMemo(() => ids.map((id) => ({ id, label: titles[id] || `Dokument #${id}` })), [ids, titles]);
  if (!chips.length) return null;
  return (
    <View style={[styles.wrap, { gap: space.xs }]}>
      {chips.map((chip) => (
        <Chip key={chip.id} label={chip.label} icon="document" onRemove={() => onRemove(chip.id)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  multiline: { minHeight: 96 },
  start: { alignSelf: 'flex-start' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
});
