import { describe, it } from 'node:test';
import { expect } from '../../../testing/expect';
import type { CustomField, SavedView } from '../../../api/types';
import { formatDuration, statusesForFilter, taskMessage } from '../taskLogic';
import { documentFilterParams, formFromItem, payloadFromForm, savedViewSummary } from '../taxonomyLogic';

const color = 'palette-color';

describe('payloadFromForm', () => {
  it('requires a name', () => {
    expect(payloadFromForm('tags', formFromItem('tags', null, color), null).ok).toBe(false);
  });

  it('builds a tag', () => {
    const form = { ...formFromItem('tags', null, color), name: ' Uni ', inbox: true };
    expect(payloadFromForm('tags', form, null)).toEqual({
      ok: true,
      body: { name: 'Uni', matching_algorithm: 6, match: '', is_insensitive: true, color, is_inbox_tag: true },
    });
  });

  it('requires match text for new text-matching entries', () => {
    const form = { ...formFromItem('correspondents', null, color), name: 'Bank', algorithm: 3 as const };
    expect(payloadFromForm('correspondents', form, null).ok).toBe(false);
  });

  it('keeps ids of existing select options and sends new ones without', () => {
    const item: CustomField = {
      id: 1,
      name: 'Art',
      data_type: 'select',
      extra_data: { select_options: [{ id: 'abc', label: 'A' }] },
    };
    const form = formFromItem('custom_fields', item, color);
    form.options.push({ key: 'neu-1', label: 'B' });
    expect(payloadFromForm('custom_fields', form, item)).toEqual({
      ok: true,
      body: { name: 'Art', data_type: 'select', extra_data: { select_options: [{ id: 'abc', label: 'A' }, { label: 'B' }] } },
    });
  });

  it('never changes the data type of an existing field', () => {
    const item: CustomField = { id: 2, name: 'Betrag', data_type: 'monetary', extra_data: null };
    const form = { ...formFromItem('custom_fields', item, color), dataType: 'string' as const, currency: 'eur' };
    expect(payloadFromForm('custom_fields', form, item)).toEqual({
      ok: true,
      body: { name: 'Betrag', data_type: 'monetary', extra_data: { default_currency: 'EUR' } },
    });
  });

  it('does not touch the filter rules of an existing saved view', () => {
    const item: SavedView = {
      id: 3,
      name: 'Neu',
      show_on_dashboard: false,
      show_in_sidebar: false,
      sort_field: 'added',
      sort_reverse: false,
      filter_rules: [{ rule_type: 6, value: '4' }],
    };
    expect(payloadFromForm('saved_views', formFromItem('saved_views', item, color), item)).toEqual({
      ok: true,
      body: { name: 'Neu', sort_field: 'added', sort_reverse: false },
    });
  });

  it('sends the icon of a new saved view and only a changed icon of an existing one', () => {
    const created = { ...formFromItem('saved_views', null, color), name: 'Uni', icon: 'journals' };
    expect(payloadFromForm('saved_views', created, null)).toEqual({
      ok: true,
      body: { name: 'Uni', sort_field: 'created', sort_reverse: true, icon: 'journals', filter_rules: [] },
    });

    const item: SavedView = {
      id: 4,
      name: 'Heute',
      icon: 'clock-history',
      show_on_dashboard: true,
      show_in_sidebar: true,
      sort_field: 'added',
      sort_reverse: true,
      filter_rules: [],
    };
    const form = formFromItem('saved_views', item, color);
    expect(form.icon).toBe('clock-history');
    expect(payloadFromForm('saved_views', form, item)).toEqual({
      ok: true,
      body: { name: 'Heute', sort_field: 'added', sort_reverse: true },
    });
    expect(payloadFromForm('saved_views', { ...form, icon: 'calendar' }, item)).toEqual({
      ok: true,
      body: { name: 'Heute', sort_field: 'added', sort_reverse: true, icon: 'calendar' },
    });
  });
});

describe('documentFilterParams', () => {
  it('uses the web query parameters', () => {
    expect(documentFilterParams('tags', 4)).toEqual({ tags__id__all: '4' });
    expect(documentFilterParams('correspondents', 5)).toEqual({ correspondent__id__in: '5' });
    expect(documentFilterParams('document_types', 6)).toEqual({ document_type__id__in: '6' });
    expect(documentFilterParams('storage_paths', 7)).toEqual({ storage_path__id__in: '7' });
    expect(documentFilterParams('custom_fields', 8)).toEqual({ custom_field_query: '["OR",[[8,"exists",true]]]' });
    expect(documentFilterParams('saved_views', 9)).toEqual({ savedViewId: 9 });
  });
});

describe('savedViewSummary', () => {
  const names = {
    tag: (id: number) => (id === 4 ? 'Uni' : undefined),
    correspondent: () => undefined,
    document_type: () => undefined,
    storage_path: () => undefined,
  };

  it('describes sorting and filters', () => {
    expect(savedViewSummary({ sort_field: 'title', sort_reverse: false, filter_rules: [{ rule_type: 6, value: '4' }] }, [], names)).toBe(
      'Titel, aufsteigend · Tag: Uni',
    );
    expect(savedViewSummary({ sort_field: null, sort_reverse: true, filter_rules: [] }, [], names)).toBe(
      'Ausstellungsdatum, absteigend · Keine Filter',
    );
  });
});

describe('task logic', () => {
  it('maps filters to statuses', () => {
    expect(statusesForFilter('all')).toBe(undefined);
    expect(statusesForFilter('active')).toEqual(['pending', 'started']);
  });

  it('formats durations', () => {
    expect(formatDuration(null)).toBe(null);
    expect(formatDuration(0.42)).toBe('0,4 s');
    expect(formatDuration(42)).toBe('42 s');
    expect(formatDuration(185)).toBe('3 Min. 5 s');
    expect(formatDuration(4320)).toBe('1 Std. 12 Min.');
  });

  it('reads the error of a failed task', () => {
    expect(taskMessage({ result_data: { error_type: 'ValueError', error_message: 'kaputt' } })).toBe('ValueError: kaputt');
    expect(taskMessage({ result_data: null, result: null })).toBe(null);
  });
});
