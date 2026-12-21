/**
 * Pure logic of the Stammdaten screens: German labels, form state <-> API
 * payloads, saved view summaries and the document filter of an entry.
 */
import type {
  Correspondent,
  CustomField,
  CustomFieldDataType,
  DocumentType,
  FilterRule,
  MatchingAlgorithm,
  SavedView,
  StoragePath,
  Tag,
} from '../../api/types';
import {
  FILTER_CUSTOM_FIELDS_QUERY,
  FILTER_HAS_CORRESPONDENT_ANY,
  FILTER_HAS_DOCUMENT_TYPE_ANY,
  FILTER_HAS_STORAGE_PATH_ANY,
  FILTER_HAS_TAGS_ALL,
  NEGATIVE_NULL_FILTER_VALUE,
  findFilterRuleType,
  queryParamsFromFilterRules,
  type QueryParams,
} from '../../lib/filterRules';
import type { TaxonomyListKind } from '../../state/TaxonomyContext';
import { DEFAULT_SAVED_VIEW_ICON } from '../../theme/sfSymbols';

export type StammdatenKind = TaxonomyListKind;
export type StammdatenItem = Tag | Correspondent | DocumentType | StoragePath | CustomField | SavedView;

export interface KindMeta {
  title: string;
  singular: string;
  icon: string;
  /** Django model name for `can(action, model)` */
  model: string;
  createLabel: string;
}

export const KIND_META: Record<StammdatenKind, KindMeta> = {
  tags: { title: 'Tags', singular: 'Tag', icon: 'tag', model: 'tag', createLabel: 'Neuer Tag' },
  correspondents: {
    title: 'Korrespondenten',
    singular: 'Korrespondent',
    icon: 'correspondent',
    model: 'correspondent',
    createLabel: 'Neuer Korrespondent',
  },
  document_types: {
    title: 'Dokumenttypen',
    singular: 'Dokumenttyp',
    icon: 'documentType',
    model: 'documenttype',
    createLabel: 'Neuer Dokumenttyp',
  },
  storage_paths: {
    title: 'Speicherpfade',
    singular: 'Speicherpfad',
    icon: 'storagePath',
    model: 'storagepath',
    createLabel: 'Neuer Speicherpfad',
  },
  custom_fields: {
    title: 'Eigene Felder',
    singular: 'Feld',
    icon: 'customField',
    model: 'customfield',
    createLabel: 'Neues Feld',
  },
  saved_views: {
    title: 'Gespeicherte Ansichten',
    singular: 'Ansicht',
    icon: 'savedView',
    model: 'savedview',
    createLabel: 'Neue Ansicht',
  },
};

export function isStammdatenKind(value: unknown): value is StammdatenKind {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(KIND_META, value);
}

export interface Option<T> {
  value: T;
  label: string;
}

export const MATCHING_OPTIONS: readonly Option<MatchingAlgorithm>[] = [
  { value: 0, label: 'Keine' },
  { value: 1, label: 'Ein beliebiges Wort' },
  { value: 2, label: 'Alle Wörter' },
  { value: 3, label: 'Exakte Zeichenfolge' },
  { value: 4, label: 'Regulärer Ausdruck' },
  { value: 5, label: 'Ungenaue Suche' },
  { value: 6, label: 'Automatisch' },
];

export function usesMatchText(algorithm: MatchingAlgorithm): boolean {
  return algorithm !== 0 && algorithm !== 6;
}

export const DATA_TYPE_OPTIONS: readonly Option<CustomFieldDataType>[] = [
  { value: 'string', label: 'Text' },
  { value: 'longtext', label: 'Langer Text' },
  { value: 'url', label: 'URL' },
  { value: 'date', label: 'Datum' },
  { value: 'boolean', label: 'Ja/Nein' },
  { value: 'integer', label: 'Ganzzahl' },
  { value: 'float', label: 'Kommazahl' },
  { value: 'monetary', label: 'Geldbetrag' },
  { value: 'documentlink', label: 'Dokumentverknüpfung' },
  { value: 'select', label: 'Auswahl' },
];

export function dataTypeLabel(type: string): string {
  return DATA_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type;
}

const BASE_SORT_OPTIONS: readonly Option<string>[] = [
  { value: 'created', label: 'Ausstellungsdatum' },
  { value: 'added', label: 'Hinzugefügt' },
  { value: 'modified', label: 'Geändert' },
  { value: 'title', label: 'Titel' },
  { value: 'correspondent__name', label: 'Korrespondent' },
  { value: 'document_type__name', label: 'Dokumenttyp' },
  { value: 'archive_serial_number', label: 'ASN' },
  { value: 'page_count', label: 'Seitenzahl' },
  { value: 'num_notes', label: 'Notizen' },
  { value: 'owner', label: 'Besitzer' },
  { value: 'score', label: 'Relevanz' },
];

/** Sort fields of a saved view; an unknown current value stays selectable. */
export function sortFieldOptions(
  customFields: readonly Pick<CustomField, 'id' | 'name'>[],
  current?: string | null,
): Option<string>[] {
  const options = [
    ...BASE_SORT_OPTIONS,
    ...customFields.map((field) => ({ value: `custom_field_${field.id}`, label: field.name })),
  ];
  if (current && !options.some((option) => option.value === current)) options.push({ value: current, label: current });
  return options;
}

// ---------------------------------------------------------------------------
// Form state
// ---------------------------------------------------------------------------

export interface SelectOptionDraft {
  /** stable React key */
  key: string;
  /** server id, absent for new options */
  id?: string;
  label: string;
}

export interface EntryForm {
  name: string;
  match: string;
  algorithm: MatchingAlgorithm;
  insensitive: boolean;
  color: string;
  inbox: boolean;
  path: string;
  dataType: CustomFieldDataType;
  options: SelectOptionDraft[];
  currency: string;
  sortField: string;
  sortReverse: boolean;
  /** saved view icon id (`SAVED_VIEW_ICONS`) */
  icon: string;
}

export function formFromItem(kind: StammdatenKind, item: StammdatenItem | null, defaultColor: string): EntryForm {
  const form: EntryForm = {
    name: item?.name ?? '',
    match: '',
    algorithm: 6,
    insensitive: true,
    color: defaultColor,
    inbox: false,
    path: '',
    dataType: 'string',
    options: [],
    currency: '',
    sortField: 'created',
    sortReverse: true,
    icon: DEFAULT_SAVED_VIEW_ICON,
  };
  if (!item) return form;
  if (kind === 'saved_views') {
    const view = item as SavedView;
    return {
      ...form,
      sortField: view.sort_field || 'created',
      sortReverse: view.sort_reverse,
      icon: view.icon || DEFAULT_SAVED_VIEW_ICON,
    };
  }
  if (kind === 'custom_fields') {
    const field = item as CustomField;
    return {
      ...form,
      dataType: field.data_type,
      currency: field.extra_data?.default_currency ?? '',
      options: (field.extra_data?.select_options ?? []).map((option) => ({
        key: option.id,
        id: option.id,
        label: option.label,
      })),
    };
  }
  const model = item as Tag & StoragePath;
  return {
    ...form,
    match: model.match ?? '',
    algorithm: model.matching_algorithm ?? 6,
    insensitive: model.is_insensitive ?? true,
    color: model.color || defaultColor,
    inbox: model.is_inbox_tag ?? false,
    path: model.path ?? '',
  };
}

export type PayloadResult = { ok: true; body: Record<string, unknown> } | { ok: false; error: string };

/** Validates the form and builds the body of the POST (no `item`) or PATCH. */
export function payloadFromForm(kind: StammdatenKind, form: EntryForm, item: StammdatenItem | null): PayloadResult {
  const name = form.name.trim();
  if (!name) return { ok: false, error: 'Bitte gib einen Namen ein.' };

  if (kind === 'saved_views') {
    const storedIcon = (item as SavedView | null)?.icon || DEFAULT_SAVED_VIEW_ICON;
    return {
      ok: true,
      body: {
        name,
        sort_field: form.sortField,
        sort_reverse: form.sortReverse,
        // only a changed icon, so an unchanged view never sends a field an older server lacks
        ...(item && form.icon === storedIcon ? null : { icon: form.icon }),
        ...(item ? null : { filter_rules: [] }),
      },
    };
  }

  if (kind === 'custom_fields') {
    const field = item as CustomField | null;
    // the data type of an existing field is fixed
    const dataType = field ? field.data_type : form.dataType;
    const body: Record<string, unknown> = { name, data_type: dataType };
    if (dataType === 'select') {
      const options = form.options.map((option) => ({ ...option, label: option.label.trim() }));
      if (options.length === 0) return { ok: false, error: 'Bitte lege mindestens eine Auswahloption an.' };
      if (options.some((option) => !option.label)) return { ok: false, error: 'Auswahloptionen dürfen nicht leer sein.' };
      if (new Set(options.map((option) => option.label.toLocaleLowerCase('de'))).size !== options.length) {
        return { ok: false, error: 'Jede Auswahloption darf nur einmal vorkommen.' };
      }
      body.extra_data = {
        ...(field?.extra_data ?? null),
        select_options: options.map((option) => (option.id ? { id: option.id, label: option.label } : { label: option.label })),
      };
    } else if (dataType === 'monetary') {
      const currency = form.currency.trim().toUpperCase();
      if (currency && !/^[A-Z]{3}$/.test(currency)) {
        return { ok: false, error: 'Die Währung braucht einen Code aus drei Buchstaben, z. B. EUR.' };
      }
      body.extra_data = { ...(field?.extra_data ?? null), default_currency: currency || null };
    }
    return { ok: true, body };
  }

  const body: Record<string, unknown> = {
    name,
    matching_algorithm: form.algorithm,
    match: form.match,
    is_insensitive: form.insensitive,
  };
  if (usesMatchText(form.algorithm) && !form.match.trim() && !item) {
    return { ok: false, error: 'Bitte gib einen Match-Text ein oder wähle „Automatisch“ bzw. „Keine“.' };
  }
  if (kind === 'tags') {
    body.color = form.color;
    body.is_inbox_tag = form.inbox;
  }
  if (kind === 'storage_paths') {
    const path = form.path.trim();
    if (!path) return { ok: false, error: 'Bitte gib einen Pfad ein.' };
    body.path = path;
  }
  return { ok: true, body };
}

// ---------------------------------------------------------------------------
// Documents of an entry
// ---------------------------------------------------------------------------

/** Route params of the Dokumente tab that show the documents of an entry. */
export function documentFilterParams(kind: StammdatenKind, id: number): QueryParams {
  if (kind === 'saved_views') return { savedViewId: id };
  let rule: FilterRule;
  switch (kind) {
    case 'tags':
      rule = { rule_type: FILTER_HAS_TAGS_ALL, value: String(id) };
      break;
    case 'correspondents':
      rule = { rule_type: FILTER_HAS_CORRESPONDENT_ANY, value: String(id) };
      break;
    case 'document_types':
      rule = { rule_type: FILTER_HAS_DOCUMENT_TYPE_ANY, value: String(id) };
      break;
    case 'storage_paths':
      rule = { rule_type: FILTER_HAS_STORAGE_PATH_ANY, value: String(id) };
      break;
    case 'custom_fields':
      rule = { rule_type: FILTER_CUSTOM_FIELDS_QUERY, value: JSON.stringify(['OR', [[id, 'exists', true]]]) };
      break;
  }
  return queryParamsFromFilterRules([rule]) ?? {};
}

// ---------------------------------------------------------------------------
// Saved view summary
// ---------------------------------------------------------------------------

export interface RuleNames {
  tag: (id: number) => string | undefined;
  correspondent: (id: number) => string | undefined;
  document_type: (id: number) => string | undefined;
  storage_path: (id: number) => string | undefined;
}

const TAXONOMY_RULE_LABELS: Record<keyof RuleNames, string> = {
  tag: 'Tag',
  correspondent: 'Korrespondent',
  document_type: 'Typ',
  storage_path: 'Pfad',
};

function describeRule(rule: FilterRule, names: RuleNames): string | null {
  const type = findFilterRuleType(rule.rule_type);
  if (!type) return null;
  if (Object.prototype.hasOwnProperty.call(TAXONOMY_RULE_LABELS, type.datatype)) {
    const datatype = type.datatype as keyof RuleNames;
    const label = TAXONOMY_RULE_LABELS[datatype];
    if (rule.value === null) return `${label}: keiner`;
    if (rule.value === String(NEGATIVE_NULL_FILTER_VALUE)) return `${label}: beliebig`;
    const name = names[datatype](Number(rule.value)) ?? `#${rule.value}`;
    return type.filtervar.endsWith('__none') ? `${label}: nicht ${name}` : `${label}: ${name}`;
  }
  switch (type.filtervar) {
    case 'title__icontains':
    case 'title_search':
      return `Titel: „${rule.value ?? ''}“`;
    case 'content__icontains':
    case 'title_content':
    case 'text':
    case 'query':
      return `Suche: „${rule.value ?? ''}“`;
    case 'is_in_inbox':
      return rule.value === 'false' || rule.value === '0' ? 'Nicht im Posteingang' : 'Im Posteingang';
    case 'is_tagged':
      return rule.value === 'false' || rule.value === '0' ? 'Ohne Tags' : 'Mit Tags';
    default:
      return null;
  }
}

function filterSummary(rules: readonly FilterRule[], names: RuleNames): string {
  if (rules.length === 0) return 'Keine Filter';
  const described = rules.map((rule) => describeRule(rule, names)).filter((text): text is string => text !== null);
  if (described.length === 0) return rules.length === 1 ? '1 Filter' : `${rules.length} Filter`;
  const shown = described.slice(0, 2);
  const rest = rules.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} +${rest}` : shown.join(', ');
}

export function savedViewSummary(
  view: Pick<SavedView, 'sort_field' | 'sort_reverse' | 'filter_rules'>,
  customFields: readonly Pick<CustomField, 'id' | 'name'>[],
  names: RuleNames,
): string {
  const field = view.sort_field || 'created';
  const label = sortFieldOptions(customFields, field).find((option) => option.value === field)?.label ?? field;
  return `${label}, ${view.sort_reverse ? 'absteigend' : 'aufsteigend'} · ${filterSummary(view.filter_rules ?? [], names)}`;
}
