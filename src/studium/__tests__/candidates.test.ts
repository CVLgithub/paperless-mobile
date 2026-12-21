/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
// Ported from paperless-ngx/src-ui (studium-candidates.spec.ts).
import type { StudiumEvent, StudiumSeries } from '../types'
import {
  dateActionLabel,
  dateCandidates,
  dayCandidates,
  dayDistance,
  eventDayKey,
  hasOtherNote,
  hasSeveralNoteEvents,
  isNoteOfSeries,
  shiftDayKey,
} from '../candidates'

function series(id: number, overrides: Partial<StudiumSeries> = {}) {
  return {
    id,
    correspondent: 2,
    assign_by: 'note',
    note_document_types: [3],
    note_tags: [],
    ...overrides,
  } as StudiumSeries
}

function event(
  id: number,
  day: string,
  seriesId = 1,
  overrides: Partial<StudiumEvent> = {}
): StudiumEvent {
  return {
    id,
    series: { id: seriesId },
    label: `E1 · VL ${id}`,
    summary: 'Vorlesung',
    start: `${day}T10:00:00+01:00`,
    cancelled: false,
    documents: [],
    ...overrides,
  } as StudiumEvent
}

const DOC = { id: 7, document_type: 3, tags: [], created: '2026-11-20' }

describe('studium candidates', () => {
  it('takes the day of the server, not of the browser', () => {
    expect(eventDayKey({ start: '2026-11-17T00:00:00+01:00' })).toBe(
      '2026-11-17'
    )
    expect(eventDayKey({ start: '2026-11-17T23:30:00-05:00' })).toBe(
      '2026-11-17'
    )
  })

  it('counts days across months and the clock change', () => {
    expect(shiftDayKey('2026-11-02', -7)).toBe('2026-10-26')
    expect(dayDistance('2026-10-20', '2026-10-27')).toBe(7)
    expect(dayDistance('2027-01-01', '2026-12-31')).toBe(1)
  })

  describe('isNoteOfSeries', () => {
    it('needs a chosen type and, if set, one of the tags', () => {
      expect(isNoteOfSeries(series(1), DOC)).toBe(true)
      expect(isNoteOfSeries(series(1), { ...DOC, document_type: 4 })).toBe(
        false
      )
      expect(isNoteOfSeries(series(1), { ...DOC, document_type: null })).toBe(
        false
      )
      const tagged = series(1, { note_tags: [8, 9] })
      expect(isNoteOfSeries(tagged, DOC)).toBe(false)
      expect(isNoteOfSeries(tagged, { ...DOC, tags: [9] })).toBe(true)
    })

    it('never fits a series assigned by title', () => {
      expect(isNoteOfSeries(series(1, { assign_by: 'title' }), DOC)).toBe(false)
      expect(isNoteOfSeries(undefined, DOC)).toBe(false)
    })
  })

  describe('dateCandidates', () => {
    const ALL = [series(1), series(2, { note_document_types: [4] })]

    it('offers the three nearest events of fitting series', () => {
      const events = [
        event(1, '2026-11-13'),
        event(2, '2026-11-17'),
        event(3, '2026-11-24'),
        event(4, '2026-11-27'),
        // closer, but its series does not take this type
        event(5, '2026-11-19', 2),
      ]
      expect(dateCandidates(events, ALL, DOC).map((e) => e.id)).toEqual([
        2, 3, 1,
      ])
    })

    it('skips cancelled events, the current day and days outside ±7', () => {
      const events = [
        event(1, '2026-11-19', 1, { cancelled: true }),
        event(2, '2026-11-20'),
        event(3, '2026-11-12'),
        event(4, '2026-11-28'),
        event(5, '2026-11-13'),
        event(6, '2026-11-27'),
      ]
      expect(dateCandidates(events, ALL, DOC).map((e) => e.id)).toEqual([5, 6])
    })

    it('offers each day once and knows when the day is not enough', () => {
      const events = [
        event(1, '2026-11-19', 1, { start: '2026-11-19T14:00:00+01:00' }),
        event(2, '2026-11-19'),
        event(3, '2026-11-24'),
        event(4, '2026-11-24', 1, { cancelled: true }),
        // another type: does not make the day ambiguous
        event(5, '2026-11-17'),
        event(6, '2026-11-17', 2),
      ]
      expect(dateCandidates(events, ALL, DOC).map((e) => e.id)).toEqual([
        2, 5, 3,
      ])
      const several = (day: string) =>
        hasSeveralNoteEvents(events, ALL, DOC, day)
      expect(several('2026-11-19')).toBe(true)
      expect(several('2026-11-24')).toBe(true)
      expect(several('2026-11-17')).toBe(false)
    })

    it('is empty without a date', () => {
      expect(
        dateCandidates([event(1, '2026-11-19')], ALL, {
          ...DOC,
          created: null,
        })
      ).toEqual([])
    })
  })

  it('lists the events of the day, fitting series first', () => {
    const events = [
      event(1, '2026-11-20', 2),
      event(2, '2026-11-20', 1, { start: '2026-11-20T14:00:00+01:00' }),
      event(3, '2026-11-19'),
      event(4, '2026-11-20'),
    ]
    expect(
      dayCandidates(
        events,
        [series(1), series(2, { note_document_types: [4] })],
        DOC
      ).map((e) => e.id)
    ).toEqual([4, 2, 1])
  })

  it('knows about another note at the event', () => {
    const noted = event(1, '2026-11-17', 1, {
      documents: [{ id: 7, is_note: true }] as any,
    })
    expect(hasOtherNote(noted, 7)).toBe(false)
    expect(hasOtherNote(noted, 8)).toBe(true)
  })

  it('names day and event on the button', () => {
    expect(dateActionLabel(event(10, '2026-11-17'))).toBe(
      'Datum auf Di 17.11. setzen · E1 · VL 10'
    )
  })
})
