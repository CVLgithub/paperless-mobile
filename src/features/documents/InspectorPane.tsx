import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  Chip,
  GlassSurface,
  Icon,
  InsetList,
  ListRow,
  Section,
  Text,
  TextField,
  useToast,
} from '../../components';
import { PaperlessApiError, describeApiError } from '../../api/client';
import type {
  AuditLogEntry,
  CustomFieldInstance,
  DocumentMetadata,
  DocumentPatch,
  DocumentSuggestions,
  PaperlessDocument,
} from '../../api/types';
import { formatBytes, formatDateTime, parseDateKey } from '../../lib/format';
import { notifySuccess } from '../../lib/haptics';
import { useAppActions } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { useTheme } from '../../theme';
import { CustomFieldsEditor } from './CustomFieldsEditor';
import { normalizeCustomFieldValue } from './customFieldValues';
import { DateField } from './DateField';
import { PickerSheet } from './PickerSheet';
import { StudiumEventBlock } from './StudiumEventBlock';
import { usePickerItems } from './usePickerItems';

interface InspectorForm {
  title: string;
  correspondent: number | null;
  document_type: number | null;
  storage_path: number | null;
  created: string;
  asn: string;
  tags: number[];
  custom_fields: CustomFieldInstance[];
  remove_inbox_tags: boolean;
}

function formFromDoc(doc: PaperlessDocument): InspectorForm {
  return {
    title: doc.title ?? '',
    correspondent: doc.correspondent ?? null,
    document_type: doc.document_type ?? null,
    storage_path: doc.storage_path ?? null,
    created: (doc.created ?? doc.created_date ?? '').slice(0, 10),
    asn: doc.archive_serial_number === null || doc.archive_serial_number === undefined ? '' : String(doc.archive_serial_number),
    tags: [...(doc.tags ?? [])],
    custom_fields: (doc.custom_fields ?? []).map((instance) => ({ field: instance.field, value: instance.value })),
    remove_inbox_tags: false,
  };
}

export interface InspectorPaneProps {
  doc: PaperlessDocument;
  /** the saved (or reloaded) document */
  onSaved: (doc: PaperlessDocument) => void;
  /** the server changed the document (title from Studium): reload */
  onReload: () => void;
  readOnly?: boolean;
}

type Picker = 'correspondent' | 'documentType' | 'storagePath' | 'tags' | null;

/** Metadata editor with dirty tracking and a floating save bar. */
export function InspectorPane({ doc, onSaved, onReload, readOnly = false }: InspectorPaneProps) {
  const { colors, space, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const { paperless } = useApi();
  const { invalidate } = useAppActions();
  const { showToast } = useToast();
  const taxonomy = useTaxonomy();
  const items = usePickerItems();
  const initial = useMemo(() => formFromDoc(doc), [doc]);
  const [form, setForm] = useState<InspectorForm>(initial);
  const [picker, setPicker] = useState<Picker>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asnLoading, setAsnLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<DocumentSuggestions | null>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const update = <K extends keyof InspectorForm>(key: K, value: InspectorForm[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    if (readOnly) return;
    let alive = true;
    paperless.documents
      .suggestions(doc.id)
      .then((value) => {
        if (alive) setSuggestions(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [paperless, doc.id, readOnly]);

  const hasInboxTag = (doc.tags ?? []).some((id) => taxonomy.inboxTagIds.includes(id));
  const suggestedTags = (suggestions?.tags ?? []).filter((id) => !form.tags.includes(id));

  const nextAsn = async () => {
    setAsnLoading(true);
    try {
      update('asn', String(await paperless.documents.nextAsn()));
    } catch (e) {
      showToast(describeApiError(e, 'Die nächste ASN konnte nicht ermittelt werden.'), { tone: 'error' });
    } finally {
      setAsnLoading(false);
    }
  };

  const save = async () => {
    setError(null);
    const patch: DocumentPatch = {};
    if (form.title !== initial.title) {
      if (!form.title.trim()) {
        setError('Der Titel darf nicht leer sein.');
        return;
      }
      patch.title = form.title.trim();
    }
    if (form.correspondent !== initial.correspondent) patch.correspondent = form.correspondent;
    if (form.document_type !== initial.document_type) patch.document_type = form.document_type;
    if (form.storage_path !== initial.storage_path) patch.storage_path = form.storage_path;
    if (form.created !== initial.created) {
      if (!parseDateKey(form.created)) {
        setError('Das Ausstellungsdatum bitte als JJJJ-MM-TT eingeben.');
        return;
      }
      patch.created = form.created;
    }
    if (form.asn !== initial.asn) {
      const text = form.asn.trim();
      if (text && !/^\d+$/.test(text)) {
        setError('Die Archivnummer muss eine positive ganze Zahl sein.');
        return;
      }
      patch.archive_serial_number = text ? Number.parseInt(text, 10) : null;
    }
    if (JSON.stringify(form.tags) !== JSON.stringify(initial.tags)) patch.tags = form.tags;
    if (JSON.stringify(form.custom_fields) !== JSON.stringify(initial.custom_fields)) {
      const fields: CustomFieldInstance[] = [];
      for (const instance of form.custom_fields) {
        const field = taxonomy.customFieldById(instance.field);
        const normalized = normalizeCustomFieldValue(field?.data_type ?? 'string', instance.value);
        if (!normalized.ok) {
          setError(`${field?.name ?? 'Feld'}: ${normalized.message}`);
          return;
        }
        fields.push({ field: instance.field, value: normalized.value });
      }
      patch.custom_fields = fields;
    }
    if (form.remove_inbox_tags) patch.remove_inbox_tags = true;

    setSaving(true);
    try {
      const saved = await paperless.documents.patch(doc.id, patch);
      notifySuccess();
      invalidate('documents', 'studium');
      showToast('Gespeichert', { tone: 'success' });
      onSaved(saved);
    } catch (e) {
      setError(describeApiError(e, 'Speichern fehlgeschlagen.'));
    } finally {
      setSaving(false);
    }
  };

  const correspondentName = taxonomy.correspondentById(form.correspondent)?.name;
  const typeName = taxonomy.documentTypeById(form.document_type)?.name;
  const pathName = taxonomy.storagePathById(form.storage_path)?.name;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ padding: space.md, gap: space.lg, paddingBottom: (dirty ? 96 : space.xxl) + insets.bottom }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {error ? (
          <Text variant="footnote" color="danger">
            {error}
          </Text>
        ) : null}

        <TextField label="Titel" value={form.title} onChangeText={(text) => update('title', text)} editable={!readOnly} multiline />

        <StudiumEventBlock doc={doc} dirty={dirty} onTitleChanged={onReload} />

        <Section title="Informationen">
          <InsetList>
            <ListRow
              title="Korrespondent"
              icon="correspondent"
              value={correspondentName ?? 'Keiner'}
              valueColor={correspondentName ? 'text' : 'textTertiary'}
              chevron={!readOnly}
              onPress={readOnly ? undefined : () => setPicker('correspondent')}
            />
            <ListRow
              title="Dokumenttyp"
              icon="documentType"
              value={typeName ?? 'Keiner'}
              valueColor={typeName ? 'text' : 'textTertiary'}
              chevron={!readOnly}
              onPress={readOnly ? undefined : () => setPicker('documentType')}
            />
            <ListRow
              title="Speicherpfad"
              icon="storagePath"
              value={pathName ?? 'Standard'}
              valueColor={pathName ? 'text' : 'textTertiary'}
              chevron={!readOnly}
              onPress={readOnly ? undefined : () => setPicker('storagePath')}
            />
            <ListRow title="Hinzugefügt" icon="clock" value={formatDateTime(doc.added)} />
            <ListRow title="Geändert" icon="history" value={formatDateTime(doc.modified)} isLast={!hasInboxTag} />
            {hasInboxTag ? (
              <ListRow
                title="Posteingangs-Tag entfernen"
                subtitle="Beim Speichern als erledigt markieren"
                icon="inbox"
                accessory={<Switch value={form.remove_inbox_tags} onValueChange={(value) => update('remove_inbox_tags', value)} disabled={readOnly} />}
                isLast
              />
            ) : null}
          </InsetList>
        </Section>

        <View style={{ gap: space.sm }}>
          <DateField label="Ausgestellt" value={form.created} onChange={(value) => update('created', value)} editable={!readOnly} />
          <View style={[styles.row, { gap: space.xs }]}>
            <TextField
              label="Archivnummer (ASN)"
              value={form.asn}
              onChangeText={(text) => update('asn', text.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              placeholder="Keine"
              editable={!readOnly}
              style={styles.flex}
            />
            {!readOnly ? (
              <Button label="Nächste ASN" variant="secondary" size="small" loading={asnLoading} onPress={() => void nextAsn()} style={{ marginTop: 26 }} />
            ) : null}
          </View>
        </View>

        <Section title="Tags" actionLabel={readOnly ? undefined : 'Bearbeiten'} onActionPress={() => setPicker('tags')}>
          <View style={[styles.wrap, { gap: space.xs }]}>
            {form.tags.map((id) => {
              const tag = taxonomy.tagById(id);
              return (
                <Chip
                  key={id}
                  label={tag?.name ?? `#${id}`}
                  color={tag?.color}
                  onRemove={readOnly ? undefined : () => update('tags', form.tags.filter((x) => x !== id))}
                />
              );
            })}
            {form.tags.length === 0 ? (
              <Text variant="footnote" color="textTertiary">
                Keine Tags
              </Text>
            ) : null}
          </View>
          {suggestedTags.length && !readOnly ? (
            <View style={[styles.wrap, { gap: space.xs }]}>
              <Text variant="caption1" color="textSecondary" style={styles.suggestLabel}>
                Vorschläge:
              </Text>
              {suggestedTags.map((id) => {
                const tag = taxonomy.tagById(id);
                return tag ? (
                  <Chip key={id} label={tag.name} icon="add" size="small" onPress={() => update('tags', [...form.tags, id])} />
                ) : null;
              })}
            </View>
          ) : null}
        </Section>

        <Section title="Eigene Felder">
          <CustomFieldsEditor documentId={doc.id} instances={form.custom_fields} onChange={(value) => update('custom_fields', value)} />
        </Section>

        <Expandable title="Dateimetadaten" icon="metadata">
          <MetadataList documentId={doc.id} />
        </Expandable>
        <Expandable title="Verlauf" icon="history">
          <HistoryList documentId={doc.id} />
        </Expandable>
      </ScrollView>

      {dirty ? (
        <View pointerEvents="box-none" style={[styles.saveBarWrap, { bottom: Math.max(insets.bottom, space.sm), paddingHorizontal: space.md }]}>
          <GlassSurface radius={radius.pill} style={[styles.saveBar, { padding: space.xxs + 2, gap: space.xs, borderColor: colors.borderSubtle }]}>
            <Button label="Verwerfen" variant="secondary" onPress={() => setForm(initial)} disabled={saving} style={styles.flex} />
            <Button label="Speichern" variant="primary" icon="check" onPress={() => void save()} loading={saving} style={styles.flex} />
          </GlassSurface>
        </View>
      ) : null}

      <PickerSheet
        visible={picker === 'correspondent'}
        title="Korrespondent"
        items={items.correspondents}
        selected={form.correspondent ? [form.correspondent] : []}
        suggestions={suggestions?.correspondents}
        onChange={([id]) => update('correspondent', id ?? null)}
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'documentType'}
        title="Dokumenttyp"
        items={items.documentTypes}
        selected={form.document_type ? [form.document_type] : []}
        suggestions={suggestions?.document_types}
        onChange={([id]) => update('document_type', id ?? null)}
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'storagePath'}
        title="Speicherpfad"
        items={items.storagePaths}
        selected={form.storage_path ? [form.storage_path] : []}
        suggestions={suggestions?.storage_paths}
        noneLabel="Standard"
        onChange={([id]) => update('storage_path', id ?? null)}
        onClose={() => setPicker(null)}
      />
      <PickerSheet
        visible={picker === 'tags'}
        title="Tags"
        items={items.tags}
        selected={form.tags}
        suggestions={suggestions?.tags}
        multi
        onChange={(ids) => update('tags', ids)}
        onClose={() => setPicker(null)}
      />
    </KeyboardAvoidingView>
  );
}

function Expandable({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  const { space } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      <Pressable
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={[styles.row, { gap: space.xs, paddingVertical: space.xs }]}
      >
        <Icon name={icon} size={16} color="textSecondary" />
        <Text variant="subheadline" weight="600" style={styles.flex}>
          {title}
        </Text>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={13} color="textTertiary" weight="semibold" />
      </Pressable>
      {open ? children : null}
    </View>
  );
}

function MetadataList({ documentId }: { documentId: number }) {
  const { paperless } = useApi();
  const [state, setState] = useState<{ data: DocumentMetadata | null; error: string | null } | null>(null);

  useEffect(() => {
    let alive = true;
    paperless.documents
      .metadata(documentId)
      .then((data) => {
        if (alive) setState({ data, error: null });
      })
      .catch((error) => {
        if (alive) setState({ data: null, error: describeApiError(error, 'Metadaten konnten nicht geladen werden.') });
      });
    return () => {
      alive = false;
    };
  }, [paperless, documentId]);

  if (!state) return <ActivityIndicator />;
  if (!state.data) {
    return (
      <Text variant="footnote" color="danger">
        {state.error}
      </Text>
    );
  }
  const data = state.data;
  const rows: [string, string][] = [
    ['Originaldatei', data.original_filename ?? '–'],
    ['Dateityp', data.original_mime_type ?? '–'],
    ['Größe (Original)', formatBytes(data.original_size)],
    ['Archivversion', data.has_archive_version ? formatBytes(data.archive_size) : 'Keine'],
    ['Sprache', data.lang ?? '–'],
    ['Prüfsumme (Original)', data.original_checksum ?? '–'],
    ...(data.archived_checksum ? ([['Prüfsumme (Archiv)', data.archived_checksum]] as [string, string][]) : []),
    ...(data.barcodes?.length ? ([['Barcodes', data.barcodes.map((b) => `S. ${b.page}: ${b.value}`).join(', ')]] as [string, string][]) : []),
  ];
  return (
    <InsetList>
      {rows.map(([title, value], index) => (
        <ListRow key={title} title={title} subtitle={value} numberOfLines={3} isLast={index === rows.length - 1} />
      ))}
    </InsetList>
  );
}

const ACTION_LABELS: Record<string, string> = { create: 'Erstellt', update: 'Geändert', delete: 'Gelöscht' };

function HistoryList({ documentId }: { documentId: number }) {
  const { paperless } = useApi();
  const [state, setState] = useState<{ entries: AuditLogEntry[]; message: string | null } | null>(null);

  useEffect(() => {
    let alive = true;
    paperless.documents
      .history(documentId)
      .then((entries) => {
        if (alive) setState({ entries: Array.isArray(entries) ? entries : [], message: null });
      })
      .catch((error) => {
        if (!alive) return;
        const disabled = error instanceof PaperlessApiError && (error.status === 400 || error.status === 404);
        setState({
          entries: [],
          message: disabled ? 'Der Verlauf ist auf diesem Server deaktiviert (Audit-Log aus).' : describeApiError(error, 'Verlauf konnte nicht geladen werden.'),
        });
      });
    return () => {
      alive = false;
    };
  }, [paperless, documentId]);

  if (!state) return <ActivityIndicator />;
  if (state.message || !state.entries.length) {
    return (
      <Text variant="footnote" color="textSecondary">
        {state.message ?? 'Kein Verlauf vorhanden.'}
      </Text>
    );
  }
  return (
    <InsetList>
      {state.entries.map((entry, index) => {
        const fields = Object.keys(entry.changes ?? {});
        return (
          <ListRow
            key={entry.id}
            title={`${ACTION_LABELS[entry.action] ?? entry.action}${entry.actor ? ` · ${entry.actor.username}` : ''}`}
            subtitle={[formatDateTime(entry.timestamp), fields.length ? fields.join(', ') : null].filter(Boolean).join('\n')}
            numberOfLines={3}
            isLast={index === state.entries.length - 1}
          />
        );
      })}
    </InsetList>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  suggestLabel: { marginRight: 2 },
  saveBarWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  saveBar: { flexDirection: 'row', width: '100%', maxWidth: 480, borderWidth: StyleSheet.hairlineWidth },
});

