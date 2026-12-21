import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Banner, Button, ConfirmModal, Icon, SegmentedControl, Text, TextField, useToast } from '../../components';
import {
  describeFormRule,
  extraRules,
  firstLabel,
  formToPayload,
  hasSlot,
  parseTitleCodes,
  slotLabel,
  toggleSlot,
  toggleWholeName,
  usesName,
  extractErrorMessage,
  type CalendarName,
  type CalendarSlot,
  type SeriesFormValue,
} from '../../studium/settingsUtils';
import type { StudiumSeries } from '../../studium/types';
import { seriesColor, seriesShort } from '../../studium/utils';
import { useAppActions } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { MODULE_COLOR_PALETTE, useTheme } from '../../theme';
import { useConfirmChange } from './DryRunPreviewModal';
import { Card, ColorDot, FieldLabel, OptionSheet, PageModal, Row, SelectField, TogglePill, type PickerOption } from './ui';

export type EditorMode = { kind: 'new' } | { kind: 'series'; id: number };

export interface EditorState {
  mode: EditorMode;
  form: SeriesFormValue;
  /** the saved state the form is compared with (dirty check) */
  baseline: SeriesFormValue;
}

const START_OPTIONS = [
  { value: '0' as const, label: '00' },
  { value: '1' as const, label: '01' },
];
const ASSIGN_OPTIONS = [
  { value: 'note' as const, label: 'Datum' },
  { value: 'title' as const, label: 'Nummer im Titel' },
];
const REQUIRES_OPTIONS = [
  { value: 'yes' as const, label: 'als Lücke melden' },
  { value: 'no' as const, label: 'nicht melden' },
];
const IMPLIES_OPTIONS = [
  { value: 'yes' as const, label: 'ja' },
  { value: 'no' as const, label: 'nein' },
];
const DEFAULT_ATTENDANCE_OPTIONS = [
  { value: 'open' as const, label: 'offen' },
  { value: 'present' as const, label: 'anwesend' },
  { value: 'absent' as const, label: 'abwesend' },
];

type Picker = 'module' | 'tag' | null;

/**
 * Editor of one series ("Veranstaltung") as a page sheet: colour, module,
 * names, iCal names/slots, documents and attendance. Saving runs the dry run
 * first (level 2) and asks when numbers or titles change.
 */
export function SeriesEditorSheet({
  state,
  names,
  series,
  canEdit,
  onClose,
  onSaved,
}: {
  state: EditorState | null;
  names: CalendarName[];
  series: StudiumSeries[];
  canEdit: boolean;
  onClose: () => void;
  /** after save or delete; `null` = deleted */
  onSaved: (saved: StudiumSeries | null) => void;
}) {
  return state ? (
    <Editor
      key={state.mode.kind === 'series' ? `s${state.mode.id}` : 'new'}
      state={state}
      names={names}
      series={series}
      canEdit={canEdit}
      onClose={onClose}
      onSaved={onSaved}
    />
  ) : null;
}

function Editor({
  state,
  names,
  series,
  canEdit,
  onClose,
  onSaved,
}: {
  state: EditorState;
  names: CalendarName[];
  series: StudiumSeries[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: (saved: StudiumSeries | null) => void;
}) {
  const api = useApi();
  const toast = useToast();
  const { invalidate } = useAppActions();
  const { correspondents, document_types, tags, correspondentById, tagById, documentTypeById } = useTaxonomy();
  const { colors, space, radius } = useTheme();
  const { confirm, modal: previewModal } = useConfirmChange();
  const [draft, setDraft] = useState<SeriesFormValue>(state.form);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [picker, setPicker] = useState<Picker>(null);
  const [showOtherNames, setShowOtherNames] = useState(false);
  const [askDiscard, setAskDiscard] = useState(false);
  const [askDelete, setAskDelete] = useState(false);

  const ownId = state.mode.kind === 'series' ? state.mode.id : null;
  const baseline = useMemo(() => JSON.stringify(state.baseline), [state.baseline]);
  const dirty = JSON.stringify(draft) !== baseline;
  const missing = [draft.correspondent === null ? 'Modul' : null, !draft.name.trim() ? 'Name' : null].filter(Boolean);
  const canSave = canEdit && dirty && missing.length === 0 && !saving;
  const current = ownId !== null ? series.find((s) => s.id === ownId) : undefined;

  const patch = <K extends keyof SeriesFormValue>(field: K, value: SeriesFormValue[K]) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setError('');
  };

  const color = draft.color || (draft.correspondent === null ? colors.neutralSeries : seriesColor({ color: '', correspondent: draft.correspondent }));
  const moduleName = draft.correspondent !== null ? (correspondentById(draft.correspondent)?.name ?? `#${draft.correspondent}`) : '';

  // --- calendar names -------------------------------------------------------------------
  const slotOwners = (slot: CalendarSlot) => slot.seriesIds.filter((id) => id !== ownId);
  const seriesLabel = (id: number) => {
    const s = series.find((x) => x.id === id);
    return s ? `${s.correspondent_name ?? ''} · ${seriesShort(s)}` : '?';
  };
  const nameRank = (n: CalendarName) => {
    if (usesName(draft.rules, n.summary)) return 0;
    return n.slots.some((s) => slotOwners(s).length === 0) ? 1 : 2;
  };
  const ranked = names.map((n) => ({ n, rank: nameRank(n) }));
  const pickerNames = ranked
    .filter((x) => x.rank < 2 || showOtherNames)
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.n);
  const otherNameCount = ranked.filter((x) => x.rank === 2).length;
  const extras = extraRules(draft.rules, names);
  const usedNames = names.filter((n) => usesName(draft.rules, n.summary));
  const onlyAllDay = usedNames.length > 0 && usedNames.every((n) => n.allDay);

  // --- pickers ----------------------------------------------------------------------------
  const moduleOptions: PickerOption<number>[] = [...correspondents]
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map((c) => ({ value: c.id, label: c.name, dotColor: seriesColor({ color: '', correspondent: c.id }) }));
  // topic tags starting with "." are left out
  const tagOptions: PickerOption<number>[] = tags
    .filter((tag) => !tag.name?.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map((tag) => ({ value: tag.id, label: tag.name }));
  const typeName = (id: number) => documentTypeById(id)?.name ?? `#${id}`;
  const exampleLabel = firstLabel(moduleName, parseTitleCodes(draft.title_codes)[0] ?? '', draft.start_number + 2);

  const save = async () => {
    if (!canSave) return;
    const payload = formToPayload(draft);
    setSaving(true);
    setError('');
    try {
      const ok = await confirm(
        ownId === null ? 'POST' : 'PATCH',
        ownId === null ? 'series/' : `series/${ownId}/`,
        payload,
        'Speichern',
      );
      if (!ok) return;
      const saved = ownId === null ? await api.studium.series.create(payload) : await api.studium.series.update(ownId, payload);
      toast.showToast('Veranstaltung gespeichert.', { tone: 'success' });
      invalidate('studium');
      onSaved(saved);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (ownId === null) return;
    try {
      await api.studium.series.delete(ownId);
      setAskDelete(false);
      toast.showToast('Veranstaltung gelöscht.', { tone: 'success' });
      invalidate('studium');
      onSaved(null);
    } catch (err) {
      setAskDelete(false);
      toast.showToast(extractErrorMessage(err), { tone: 'error' });
    }
  };

  const requestClose = () => {
    if (dirty && canEdit) setAskDiscard(true);
    else onClose();
  };

  const footer = canEdit ? (
    <View style={{ gap: space.xs }}>
      <Text variant="footnote" color={error ? 'danger' : 'textSecondary'} accessibilityRole={error ? 'alert' : undefined}>
        {error || (dirty ? (missing.length ? `Fehlt: ${missing.join(', ')}` : 'Ungespeicherte Änderungen') : 'Alles gespeichert')}
      </Text>
      <View style={[styles.row, { gap: space.xs }]}>
        {dirty ? <Button label="Verwerfen" variant="secondary" onPress={() => setDraft(state.baseline)} style={styles.flex} /> : null}
        <Button label="Speichern" onPress={() => void save()} disabled={!canSave} loading={saving} style={styles.flex} />
      </View>
    </View>
  ) : undefined;

  return (
    <PageModal
      visible
      title={draft.name.trim() || 'Neue Veranstaltung'}
      subtitle={moduleName || undefined}
      onClose={requestClose}
      closeLabel="Schließen"
      footer={footer}
      dismissible={!saving}
    >
      {!canEdit ? <Banner tone="info" title="Nur lesen" message="Nur Administratoren können Veranstaltungen ändern." /> : null}

      {/* name & colour */}
      <Card accent={color}>
        <View style={[styles.row, { gap: space.sm }]}>
          <ColorDot color={color} size={22} />
          <Text variant="headline" style={styles.flex} numberOfLines={2}>
            {draft.name.trim() || 'Neue Veranstaltung'}
          </Text>
          {draft.color && canEdit ? (
            <Button label="Modulfarbe" variant="plain" size="small" onPress={() => patch('color', '')} accessibilityLabel="Farbe wieder vom Modul ableiten" />
          ) : null}
        </View>
        {canEdit ? (
          <Row gap={space.sm}>
            {MODULE_COLOR_PALETTE.map((swatch) => {
              const active = draft.color.toLowerCase() === swatch.toLowerCase();
              return (
                <Pressable
                  key={swatch}
                  onPress={() => patch('color', swatch)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Farbe ${MODULE_COLOR_PALETTE.indexOf(swatch) + 1}`}
                  hitSlop={4}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: swatch,
                      borderRadius: radius.pill,
                      borderWidth: active ? 3 : 0,
                      borderColor: colors.surface,
                      outlineColor: colors.accent,
                      outlineWidth: active ? 2 : 0,
                      outlineStyle: 'solid',
                    },
                  ]}
                />
              );
            })}
          </Row>
        ) : null}
        <SelectField
          label="Modul"
          value={moduleName || null}
          placeholder="Modul wählen"
          dotColor={draft.correspondent !== null ? seriesColor({ color: '', correspondent: draft.correspondent }) : undefined}
          onPress={() => setPicker('module')}
          disabled={!canEdit}
        />
        <View style={[styles.row, { gap: space.sm, alignItems: 'flex-start' }]}>
          <TextField
            label="Abkürzung"
            value={draft.short_name}
            onChangeText={(v) => patch('short_name', v)}
            placeholder="z. B. VL"
            maxLength={8}
            editable={canEdit}
            autoCorrect={false}
            style={{ width: 110 }}
          />
          <TextField
            label="Name"
            value={draft.name}
            onChangeText={(v) => patch('name', v)}
            placeholder="Vorlesung"
            maxLength={128}
            editable={canEdit}
            style={styles.flex}
          />
        </View>
        <View style={{ gap: space.xxs }}>
          <FieldLabel>Erste Nummer</FieldLabel>
          <SegmentedControl
            options={START_OPTIONS}
            value={draft.start_number === 0 ? '0' : '1'}
            onChange={(v) => canEdit && patch('start_number', v === '0' ? 0 : 1)}
          />
        </View>
      </Card>

      {/* calendar entries */}
      <Card>
        <Text variant="headline">Termine aus dem Kalender</Text>
        {pickerNames.length === 0 && extras.length === 0 ? (
          <Text variant="subheadline" color="textSecondary">
            Noch keine Termine aus dem Kalender geladen.
          </Text>
        ) : null}
        {pickerNames.map((name) => {
          const on = usesName(draft.rules, name.summary);
          return (
            <View key={name.summary} style={{ gap: space.xs, paddingVertical: space.xxs }}>
              <Pressable
                onPress={() => canEdit && patch('rules', toggleWholeName(draft.rules, name.summary))}
                disabled={!canEdit}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: !canEdit }}
                accessibilityLabel={name.summary}
                style={[styles.row, { gap: space.xs }]}
              >
                <Icon name={on ? 'select' : 'unselected'} filled={on} size={20} color={on ? 'accent' : 'textTertiary'} />
                <Text variant="subheadline" weight={on ? '600' : '400'} style={styles.flex}>
                  {name.summary}
                </Text>
              </Pressable>
              <Row style={{ paddingLeft: space.xl + 4 }}>
                {name.slots.map((slot, index) => {
                  const owners = slotOwners(slot);
                  return (
                    <TogglePill
                      key={`${slot.weekday}-${slot.time ?? ''}-${index}`}
                      label={`${slotLabel(slot)} ${slot.count}×${owners.length ? ` · ${owners.map(seriesLabel).join(', ')}` : ''}`}
                      selected={hasSlot(draft.rules, name.summary, slot)}
                      disabled={!canEdit}
                      onPress={() => patch('rules', toggleSlot(draft.rules, name, slot))}
                    />
                  );
                })}
              </Row>
            </View>
          );
        })}
        {extras.map((rule, index) => (
          <View key={`extra-${rule.summary}-${index}`} style={[styles.row, { gap: space.xs }]}>
            <Icon name="pending" size={16} color="textTertiary" accessibilityLabel="Nicht (mehr) im Kalender" />
            <Text variant="subheadline" style={styles.flex}>{`${rule.summary} · ${describeFormRule(rule)}`}</Text>
            {canEdit ? (
              <Pressable
                onPress={() => patch('rules', draft.rules.filter((r) => r !== rule))}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Entfernen: ${rule.summary}`}
              >
                <Icon name="close" size={14} color="textSecondary" />
              </Pressable>
            ) : null}
          </View>
        ))}
        {otherNameCount > 0 ? (
          <Button
            label={showOtherNames ? 'Namen anderer Veranstaltungen ausblenden' : `${otherNameCount} Namen anderer Veranstaltungen zeigen`}
            variant="plain"
            size="small"
            onPress={() => setShowOtherNames((v) => !v)}
            style={styles.start}
          />
        ) : null}
      </Card>

      {/* documents */}
      <Card>
        <Text variant="headline">Dokumente</Text>
        <View style={{ gap: space.xxs }}>
          <FieldLabel>Wie kommt ein Dokument an den Termin?</FieldLabel>
          <SegmentedControl options={ASSIGN_OPTIONS} value={draft.assign_by} onChange={(v) => canEdit && patch('assign_by', v)} />
          <Text variant="footnote" color="textSecondary">
            {draft.assign_by === 'note'
              ? `${draft.note_document_types.length ? typeName(draft.note_document_types[0]) : 'Mitschrift'} · 26.10. → Termin am 26.10.`
              : `„${exampleLabel}“ → 3. Termin`}
          </Text>
        </View>
        <View style={{ gap: space.xxs }}>
          <FieldLabel>{draft.assign_by === 'title' ? 'Dokumenttyp' : 'Zählt als Mitschrift'}</FieldLabel>
          <Row>
            {draft.assign_by === 'title' ? (
              <TogglePill
                label="jedes Dokument"
                selected={draft.note_document_types.length === 0}
                disabled={!canEdit}
                onPress={() => patch('note_document_types', [])}
              />
            ) : null}
            {document_types.map((type) => {
              const on = draft.note_document_types.includes(type.id);
              return (
                <TogglePill
                  key={type.id}
                  label={type.name}
                  selected={on}
                  disabled={!canEdit}
                  onPress={() =>
                    patch(
                      'note_document_types',
                      on ? draft.note_document_types.filter((t) => t !== type.id) : [...draft.note_document_types, type.id],
                    )
                  }
                />
              );
            })}
          </Row>
          {draft.assign_by === 'title' ? (
            <Text variant="footnote" color="textSecondary">
              Welche Dokumente zu dieser Veranstaltung gehören.
            </Text>
          ) : null}
        </View>
        <TextField
          label="Titel-Kürzel"
          value={draft.title_codes}
          onChangeText={(v) => patch('title_codes', v)}
          placeholder="z. B. VL, S"
          editable={canEdit}
          autoCapitalize="characters"
          autoCorrect={false}
          hint="Optional. Nur für Titelvorschläge und wenn mehrere Veranstaltungen zu einem Dokument passen. Das erste Kürzel ist das Hauptkürzel."
        />
        <View style={{ gap: space.xxs }}>
          <FieldLabel>Tag</FieldLabel>
          <Row>
            {draft.note_tags.length === 0 ? (
              <TogglePill label="beliebig" selected disabled={!canEdit} />
            ) : (
              draft.note_tags.map((tagId) => (
                <TogglePill
                  key={tagId}
                  label={tagById(tagId)?.name ?? `#${tagId}`}
                  selected
                  disabled={!canEdit}
                  onPress={() => patch('note_tags', draft.note_tags.filter((t) => t !== tagId))}
                  trailing={canEdit ? <Icon name="close" size={10} color="accent" weight="bold" /> : undefined}
                />
              ))
            )}
            {canEdit ? (
              <TogglePill label={draft.note_tags.length ? 'oder …' : 'Tag wählen …'} selected={false} onPress={() => setPicker('tag')} />
            ) : null}
          </Row>
        </View>
        <View style={{ gap: space.xxs }}>
          <FieldLabel>Kein Dokument</FieldLabel>
          <SegmentedControl
            options={REQUIRES_OPTIONS}
            value={draft.requires_document ? 'yes' : 'no'}
            onChange={(v) => canEdit && patch('requires_document', v === 'yes')}
          />
        </View>
      </Card>

      {/* attendance */}
      {!onlyAllDay ? (
        <Card>
          <Text variant="headline">Anwesenheit</Text>
          <View style={{ gap: space.xxs }}>
            <FieldLabel>Mitschrift heißt anwesend</FieldLabel>
            <SegmentedControl
              options={IMPLIES_OPTIONS}
              value={draft.note_implies_present ? 'yes' : 'no'}
              onChange={(v) => canEdit && patch('note_implies_present', v === 'yes')}
            />
          </View>
          <View style={{ gap: space.xxs }}>
            <FieldLabel>Ohne Mitschrift</FieldLabel>
            <SegmentedControl
              options={DEFAULT_ATTENDANCE_OPTIONS}
              value={draft.default_attendance || 'open'}
              onChange={(v) => canEdit && patch('default_attendance', v === 'open' ? '' : v)}
            />
          </View>
        </Card>
      ) : null}

      {canEdit && current ? (
        <Button label="Veranstaltung löschen" icon="trash" variant="destructive" onPress={() => setAskDelete(true)} />
      ) : null}

      <OptionSheet
        visible={picker === 'module'}
        title="Modul"
        options={moduleOptions}
        selected={draft.correspondent}
        onSelect={(id) => patch('correspondent', id)}
        onClose={() => setPicker(null)}
        emptyText="Keine Korrespondenten vorhanden."
      />
      <OptionSheet
        visible={picker === 'tag'}
        title="Tag"
        multiple
        options={tagOptions}
        selected={draft.note_tags}
        onSelect={(id) =>
          patch('note_tags', draft.note_tags.includes(id) ? draft.note_tags.filter((t) => t !== id) : [...draft.note_tags, id])
        }
        onClose={() => setPicker(null)}
        emptyText="Keine Tags vorhanden."
      />
      <ConfirmModal
        visible={askDiscard}
        title="Änderungen verwerfen?"
        message="Die Veranstaltung hat ungespeicherte Änderungen."
        confirmLabel="Verwerfen"
        cancelLabel="Weiter bearbeiten"
        destructive
        onConfirm={() => {
          setAskDiscard(false);
          onClose();
        }}
        onCancel={() => setAskDiscard(false)}
      />
      <ConfirmModal
        visible={askDelete}
        title="Veranstaltung löschen?"
        message={`${current ? `${current.correspondent_name ?? ''} · ${seriesShort(current)} ${current.name}\n\n` : ''}Die Termine bleiben im Kalender, verlieren aber Veranstaltung und Nummer.`}
        confirmLabel="Löschen"
        destructive
        onConfirm={remove}
        onCancel={() => setAskDelete(false)}
      />
      {previewModal}
    </PageModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  start: { alignSelf: 'flex-start' },
  swatch: { width: 30, height: 30 },
});
