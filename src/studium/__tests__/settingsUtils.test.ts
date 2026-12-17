/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
// Ported from paperless-ngx/src-ui (studium-settings-utils.spec.ts).
import type { StudiumSeries } from '../types'
import {
  describeRuleSlot,
  extractErrorMessage,
  formToPayload,
  parseTitleCodes,
  seriesToForm,
  emptySeries,
  numberPreview,
  seriesFromCalendarName,
} from '../settingsUtils'

const SERIES: StudiumSeries = {
  id: 3,
  correspondent: 2,
  correspondent_name: 'MOD1',
  short_name: 'V',
  code: 'VL',
  title_codes: ['S'],
  name: 'Lecture',
  kind: 'lecture',
  note_document_types: [4, 5],
  note_tags: [8],
  color: '#112233',
  order: 1,
  requires_document: true,
  start_number: 1,
  default_attendance: null,
  note_implies_present: true,
  assign_by: 'note',
  rules: [
    { id: 1, summary: 'Lecture A', weekday: 1, start_time: '10:00:00' },
    { id: 2, summary: 'Lecture A', weekday: null, start_time: null },
  ],
}

describe('studium-settings-utils', () => {
  it('starts with no note tags and sends them in the payload', () => {
    const form = emptySeries()
    expect(form.note_tags).toEqual([])
    form.correspondent = 2
    form.title_codes = 'TUT'
    form.name = 'Tutorium'
    form.note_tags = [8, 9]
    expect(formToPayload(form).note_tags).toEqual([8, 9])
  })

  it('requires a document by default and sends the flag in the payload', () => {
    const form = emptySeries()
    expect(form.requires_document).toBe(true)
    form.correspondent = 2
    form.title_codes = 'TUT'
    form.name = 'Tutorium'
    expect(formToPayload(form).requires_document).toBe(true)
    form.requires_document = false
    expect(formToPayload(form).requires_document).toBe(false)
  })

  it('maps requires_document from a series (missing value = true)', () => {
    expect(seriesToForm(SERIES).requires_document).toBe(true)
    expect(
      seriesToForm({ ...SERIES, requires_document: false }).requires_document
    ).toBe(false)
    const legacy = { ...SERIES } as Partial<StudiumSeries>
    delete legacy.requires_document
    expect(seriesToForm(legacy as StudiumSeries).requires_document).toBe(true)
    expect(
      formToPayload(seriesToForm({ ...SERIES, requires_document: false }))
        .requires_document
    ).toBe(false)
  })

  it('parses title codes', () => {
    expect(parseTitleCodes('S, s ,VL;X')).toEqual(['S', 'VL', 'X'])
    expect(parseTitleCodes('')).toEqual([])
  })

  it('maps a series to the form and back', () => {
    const form = seriesToForm(SERIES)
    expect(form.short_name).toBe('V')
    expect(form.title_codes).toBe('VL, S')
    expect(form.rules[0]).toEqual({
      summary: 'Lecture A',
      weekday: '1',
      start_time: '10:00',
    })
    expect(form.rules[1]).toEqual({
      summary: 'Lecture A',
      weekday: '',
      start_time: '',
    })

    const payload = formToPayload(form)
    expect(payload.correspondent).toBe(2)
    expect(payload.short_name).toBe('V')
    expect(payload.code).toBe('VL')
    expect(payload.title_codes).toEqual(['S'])
    expect(form.note_tags).toEqual([8])
    expect(payload.note_document_types).toEqual([4, 5])
    expect(payload.note_tags).toEqual([8])
    expect(payload.rules).toEqual([
      { summary: 'Lecture A', weekday: 1, start_time: '10:00' },
      { summary: 'Lecture A', weekday: null, start_time: null },
    ])
  })

  it('drops empty rules and splits the title codes into main and further', () => {
    const form = seriesToForm(SERIES)
    form.title_codes = 'B, sb, b'
    form.rules.push({ summary: '  ', weekday: '', start_time: '' })
    const payload = formToPayload(form)
    expect(payload.code).toBe('B')
    expect(payload.title_codes).toEqual(['sb'])
    expect(payload.rules.length).toBe(2)
  })

  it('allows a series without title codes', () => {
    const form = seriesToForm({ ...SERIES, code: '', title_codes: [] })
    expect(form.title_codes).toBe('')
    const payload = formToPayload(form)
    expect(payload.code).toBe('')
    expect(payload.title_codes).toEqual([])
  })

  it('describes the rule slot', () => {
    expect(describeRuleSlot({ weekday: 1, start_time: '10:00:00' })).toBe(
      'Dienstag, 10:00 Uhr'
    )
    expect(describeRuleSlot({ weekday: null, start_time: null })).toBe(
      'jeder Termin'
    )
  })

  it('extracts API error messages', () => {
    expect(extractErrorMessage({ error: { code: ['Already exists.'] } })).toBe(
      'code: Already exists.'
    )
    expect(extractErrorMessage({ error: { detail: 'Forbidden' } })).toBe(
      'Forbidden'
    )
    expect(extractErrorMessage({})).toBe('Speichern fehlgeschlagen.')
  })
})

describe('numbering and defaults helpers', () => {
  it('previews the first numbers', () => {
    expect(numberPreview('VL', 0)).toBe('VL 00, VL 01, …')
    expect(numberPreview(' T ', 1)).toBe('T 01, T 02, …')
  })

  it('turns the document requirement on for new series, without a kind', () => {
    for (const form of [
      emptySeries(),
      seriesFromCalendarName(
        { summary: 'Abgabe', count: 1, slots: [], allDay: true },
        []
      ),
    ]) {
      expect(form.requires_document).toBe(true)
      expect(formToPayload(form)).not.toHaveProperty('kind')
    }
    // an existing series keeps its kind: the UI never sends it
    expect(formToPayload(seriesToForm(SERIES))).not.toHaveProperty('kind')
  })

  it('sends start number and attendance defaults', () => {
    const form = {
      ...emptySeries(),
      correspondent: 1,
      title_codes: 'VL',
      name: 'Vorlesung',
      start_number: 0 as const,
      default_attendance: '' as const,
      note_implies_present: false,
    }
    expect(formToPayload(form)).toEqual(
      expect.objectContaining({
        start_number: 0,
        default_attendance: null,
        note_implies_present: false,
      })
    )
    expect(
      formToPayload({ ...form, default_attendance: 'absent' })
        .default_attendance
    ).toBe('absent')
  })
})
