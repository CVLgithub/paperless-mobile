import React, { useState } from 'react';
import { Modal, Platform, View } from 'react-native';
import { describeApiError } from '../../api/client';
import type { CustomField, SavedView } from '../../api/types';
import {
  Banner,
  Button,
  GlassCircleButton,
  InsetList,
  Section,
  SheetContainer,
  SheetHeader,
  Text,
  TextField,
} from '../../components';
import { useApi } from '../../state/AuthContext';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { MODULE_COLOR_PALETTE, useTheme } from '../../theme';
import { ColorSwatches, OptionPicker, SavedViewIconPicker, SwitchRow } from './FormControls';
import {
  DATA_TYPE_OPTIONS,
  KIND_META,
  MATCHING_OPTIONS,
  formFromItem,
  payloadFromForm,
  sortFieldOptions,
  usesMatchText,
  type EntryForm,
  type StammdatenItem,
  type StammdatenKind,
} from './taxonomyLogic';

export interface TaxonomyEditorProps {
  visible: boolean;
  kind: StammdatenKind;
  /** `null` creates a new entry */
  item: StammdatenItem | null;
  canSave: boolean;
  canDelete: boolean;
  onClose: () => void;
  /** iOS: the modal has finished dismissing */
  onDismiss: () => void;
  onSaved: (created: boolean) => void;
  onShowDocuments: (item: StammdatenItem) => void;
  onDelete: (item: StammdatenItem) => void;
}

/** Create/edit sheet of one Stammdaten entry. Remount it (`key`) per entry. */
export function TaxonomyEditor(props: TaxonomyEditorProps) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      visible={props.visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : undefined}
      onRequestClose={() => {
        if (!busy) props.onClose();
      }}
      onDismiss={props.onDismiss}
    >
      <View style={{ flex: 1, backgroundColor: colors.canvas }}>
        <EditorContent {...props} busy={busy} setBusy={setBusy} />
      </View>
    </Modal>
  );
}

function EditorContent({
  kind,
  item,
  canSave,
  canDelete,
  onClose,
  onSaved,
  onShowDocuments,
  onDelete,
  busy,
  setBusy,
}: TaxonomyEditorProps & { busy: boolean; setBusy: (busy: boolean) => void }) {
  const { paperless } = useApi();
  const taxonomy = useTaxonomy();
  const { space } = useTheme();
  const meta = KIND_META[kind];
  const [form, setForm] = useState<EntryForm>(() =>
    formFromItem(kind, item, MODULE_COLOR_PALETTE[taxonomy.tags.length % MODULE_COLOR_PALETTE.length]),
  );
  const [error, setError] = useState<string | null>(null);
  const [nextKey, setNextKey] = useState(1);
  const editable = canSave && !busy;
  const patch = (changes: Partial<EntryForm>) => setForm((prev) => ({ ...prev, ...changes }));

  const save = async () => {
    const payload = payloadFromForm(kind, form, item);
    if (!payload.ok) {
      setError(payload.error);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (kind === 'saved_views') {
        const body = payload.body as Partial<SavedView>;
        if (item) await paperless.savedViews.update(item.id, body);
        else await paperless.savedViews.create(body);
      } else if (item) {
        await paperless.taxonomy.update(kind, item.id, payload.body);
      } else {
        await paperless.taxonomy.create(kind, payload.body);
      }
    } catch (failure) {
      setError(describeApiError(failure, 'Speichern fehlgeschlagen.'));
      setBusy(false);
      return;
    }
    setBusy(false);
    onSaved(!item);
  };

  const removedOptions =
    kind === 'custom_fields' && item
      ? ((item as CustomField).extra_data?.select_options ?? []).filter((option) => !form.options.some((draft) => draft.id === option.id))
      : [];

  const matching =
    kind === 'tags' || kind === 'correspondents' || kind === 'document_types' || kind === 'storage_paths';

  return (
    <SheetContainer
      header={<SheetHeader title={item ? `${meta.singular} bearbeiten` : meta.createLabel} onClose={busy ? undefined : onClose} closeLabel="Abbrechen" />}
      footer={
        canSave ? (
          <Button label={item ? 'Sichern' : 'Anlegen'} size="large" fullWidth loading={busy} onPress={() => void save()} />
        ) : undefined
      }
    >
      {error ? <Banner tone="danger" title={error} /> : null}
      {!canSave ? <Banner tone="info" title="Nur Lesezugriff" message="Dir fehlt die Berechtigung, diesen Eintrag zu ändern." /> : null}

      <TextField
        label="Name"
        value={form.name}
        onChangeText={(name) => patch({ name })}
        placeholder={meta.singular}
        editable={editable}
        autoFocus={!item}
        maxLength={128}
      />

      {kind === 'storage_paths' ? (
        <TextField
          label="Pfad"
          value={form.path}
          onChangeText={(path) => patch({ path })}
          placeholder="{{ correspondent }}/{{ created_year }}/{{ title }}"
          editable={editable}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          hint={
            item
              ? 'Beim Sichern benennt der Server die Dateien der zugeordneten Dokumente bei Bedarf um.'
              : 'Variablen z. B. {{ correspondent }}, {{ document_type }}, {{ created_year }}, {{ title }}.'
          }
        />
      ) : null}

      {kind === 'tags' ? (
        <>
          <Section title="Farbe">
            <ColorSwatches value={form.color} onChange={(color) => patch({ color })} disabled={!editable} />
          </Section>
          <InsetList>
            <SwitchRow
              title="Posteingangs-Tag"
              subtitle="Wird neuen Dokumenten automatisch zugewiesen."
              value={form.inbox}
              onChange={(inbox) => patch({ inbox })}
              disabled={!editable}
              isLast
            />
          </InsetList>
        </>
      ) : null}

      {matching ? (
        <Section title="Automatische Zuweisung">
          <OptionPicker
            label="Algorithmus"
            options={MATCHING_OPTIONS}
            value={form.algorithm}
            onChange={(algorithm) => patch({ algorithm })}
            disabled={!editable}
          />
          {usesMatchText(form.algorithm) ? (
            <>
              <TextField
                label="Match-Text"
                value={form.match}
                onChangeText={(match) => patch({ match })}
                editable={editable}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={256}
                style={{ marginTop: space.xs }}
              />
              <InsetList style={{ marginTop: space.xs }}>
                <SwitchRow
                  title="Groß-/Kleinschreibung ignorieren"
                  value={form.insensitive}
                  onChange={(insensitive) => patch({ insensitive })}
                  disabled={!editable}
                  isLast
                />
              </InsetList>
            </>
          ) : null}
        </Section>
      ) : null}

      {kind === 'custom_fields' ? (
        <Section footer={item ? 'Der Datentyp eines bestehenden Felds lässt sich nicht ändern.' : undefined}>
          <OptionPicker
            label="Datentyp"
            options={DATA_TYPE_OPTIONS}
            value={form.dataType}
            onChange={(dataType) => patch({ dataType })}
            disabled={!editable || Boolean(item)}
          />
        </Section>
      ) : null}

      {kind === 'custom_fields' && form.dataType === 'select' ? (
        <Section title="Auswahloptionen">
          <View style={{ gap: space.xs }}>
            {form.options.map((option, index) => (
              <View key={option.key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                <TextField
                  value={option.label}
                  onChangeText={(label) =>
                    patch({ options: form.options.map((entry) => (entry.key === option.key ? { ...entry, label } : entry)) })
                  }
                  placeholder={`Option ${index + 1}`}
                  editable={editable}
                  accessibilityLabel={`Option ${index + 1}`}
                  style={{ flex: 1 }}
                />
                {canSave ? (
                  <GlassCircleButton
                    icon="remove"
                    size={36}
                    iconColor="danger"
                    disabled={busy}
                    accessibilityLabel={`Option ${index + 1} entfernen`}
                    onPress={() => patch({ options: form.options.filter((entry) => entry.key !== option.key) })}
                  />
                ) : null}
              </View>
            ))}
            {canSave ? (
              <Button
                label="Option hinzufügen"
                icon="add"
                variant="soft"
                disabled={busy}
                onPress={() => {
                  setNextKey((key) => key + 1);
                  patch({ options: [...form.options, { key: `neu-${nextKey}`, label: '' }] });
                }}
              />
            ) : null}
          </View>
          {removedOptions.length > 0 ? (
            <Text variant="footnote" color="danger" style={{ paddingHorizontal: space.md }}>
              {`Beim Sichern verlieren Dokumente mit ${removedOptions.map((option) => `„${option.label}“`).join(', ')} ihren Wert in diesem Feld.`}
            </Text>
          ) : null}
        </Section>
      ) : null}

      {kind === 'custom_fields' && form.dataType === 'monetary' ? (
        <TextField
          label="Standardwährung"
          value={form.currency}
          onChangeText={(currency) => patch({ currency })}
          placeholder="EUR"
          editable={editable}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={3}
          hint="Code aus drei Buchstaben. Leer lassen für die Währung der Spracheinstellung."
        />
      ) : null}

      {kind === 'saved_views' ? (
        <Section title="Symbol">
          <SavedViewIconPicker value={form.icon} onChange={(icon) => patch({ icon })} disabled={!editable} />
        </Section>
      ) : null}

      {kind === 'saved_views' ? (
        <Section title="Sortierung" footer={item ? 'Die Filter dieser Ansicht bleiben unverändert.' : 'Die Ansicht wird ohne Filter angelegt und zeigt alle Dokumente.'}>
          <OptionPicker
            label="Sortieren nach"
            options={sortFieldOptions(taxonomy.custom_fields, form.sortField)}
            value={form.sortField}
            onChange={(sortField) => patch({ sortField })}
            disabled={!editable}
          />
          <InsetList style={{ marginTop: space.xs }}>
            <SwitchRow
              title="Absteigend"
              value={form.sortReverse}
              onChange={(sortReverse) => patch({ sortReverse })}
              disabled={!editable}
              isLast
            />
          </InsetList>
        </Section>
      ) : null}

      {item ? (
        <View style={{ gap: space.xs }}>
          <Button label="Dokumente anzeigen" icon="documents" variant="secondary" fullWidth disabled={busy} onPress={() => onShowDocuments(item)} />
          {canDelete ? (
            <Button label="Löschen" icon="delete" variant="destructive" fullWidth disabled={busy} onPress={() => onDelete(item)} />
          ) : null}
        </View>
      ) : null}
    </SheetContainer>
  );
}
