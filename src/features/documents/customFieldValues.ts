/**
 * Editing values of custom fields (pure). The inspector keeps text input as
 * strings while typing and converts them for `PATCH custom_fields` on save.
 */
import type { CustomFieldDataType } from '../../api/types';

/** Value shown in a text input. */
export function customFieldInputText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

export type CustomFieldValueResult = { ok: true; value: unknown } | { ok: false; message: string };

/** API value of an edited field; text of numbers in German notation is accepted (`3,5`). */
export function normalizeCustomFieldValue(dataType: CustomFieldDataType, value: unknown): CustomFieldValueResult {
  if (value === null || value === undefined || value === '') {
    return { ok: true, value: dataType === 'boolean' ? false : dataType === 'documentlink' ? [] : null };
  }
  switch (dataType) {
    case 'integer': {
      const text = customFieldInputText(value).trim();
      if (!/^-?\d+$/.test(text)) return { ok: false, message: 'Bitte eine ganze Zahl eingeben.' };
      return { ok: true, value: Number.parseInt(text, 10) };
    }
    case 'float': {
      const text = customFieldInputText(value).trim().replace(',', '.');
      const number = Number(text);
      if (!text || !Number.isFinite(number)) return { ok: false, message: 'Bitte eine Zahl eingeben.' };
      return { ok: true, value: number };
    }
    case 'monetary': {
      const text = customFieldInputText(value).trim().replace(/\s/g, '');
      const match = /^([A-Za-z]{3})?(-?\d+(?:[.,]\d{1,2})?)$/.exec(text);
      if (!match) return { ok: false, message: 'Betrag wie „EUR12.50“ oder „12,50“ eingeben.' };
      const amount = Number(match[2].replace(',', '.')).toFixed(2);
      return { ok: true, value: `${(match[1] ?? '').toUpperCase()}${amount}` };
    }
    case 'boolean':
      return { ok: true, value: value === true || value === 'true' };
    case 'date': {
      const text = customFieldInputText(value).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return { ok: false, message: 'Datum als JJJJ-MM-TT eingeben.' };
      return { ok: true, value: text };
    }
    case 'documentlink':
      return { ok: true, value: Array.isArray(value) ? value.filter((x) => typeof x === 'number') : [] };
    case 'url': {
      const text = customFieldInputText(value).trim();
      return { ok: true, value: text };
    }
    default:
      return { ok: true, value };
  }
}

/** Short display of a value (read-only rows). */
export function formatCustomFieldValue(
  dataType: CustomFieldDataType,
  value: unknown,
  selectOptions: readonly { id: string; label: string }[] = [],
): string {
  if (value === null || value === undefined || value === '') return '–';
  switch (dataType) {
    case 'boolean':
      return value === true ? 'Ja' : 'Nein';
    case 'select':
      return selectOptions.find((option) => option.id === value || option.label === value)?.label ?? String(value);
    case 'documentlink':
      return Array.isArray(value) ? `${value.length} verknüpft` : '–';
    default:
      return customFieldInputText(value);
  }
}
