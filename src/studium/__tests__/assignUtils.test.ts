/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
// Ported from paperless-ngx/src-ui (studium-assign-utils.spec.ts).
import type { StudiumEvent, StudiumSeriesRef } from '../types'
import {
  canConfirmAssignment,
  closestEvent,
  filterEvents,
  groupEventsBySeries,
  ONE_OFF_GROUP_KEY,
  ONE_OFF_GROUP_TITLE,
  isCurrentlyUnassigned,
} from '../assignUtils'

function series(id: number, code: string, module = 'MOD1'): StudiumSeriesRef {
  return {
    id,
    short_name: code,
    code,
    name: code === 'VL' ? 'Lecture' : 'Tutorial',
    kind: code === 'VL' ? 'lecture' : 'tutorial',
    color: '',
    correspondent: 2,
    correspondent_name: module,
  }
}

function event(
  id: number,
  s: StudiumSeriesRef,
  day: string,
  number = id
): StudiumEvent {
  const start = new Date(`${day}T10:00:00`)
  return {
    id,
    series: s,
    number,
    label: `${s.correspondent_name} · ${s.code} ${String(number).padStart(2, '0')}`,
    summary: 'Lecture A',
    start: start.toISOString(),
    end: new Date(start.getTime() + 3600_000).toISOString(),
    location: '',
    frozen: false,
    cancelled: false,
    lecture_free: false,
    status: 'upcoming',
    done: false,
    attendance: null,
    effective_attendance: null,
    attendance_source: null,
    documents: [],
  }
}

const VL = series(1, 'VL')
const T = series(2, 'T')

describe('studium-assign-utils', () => {
  const events = [
    event(3, VL, '2026-11-10', 3),
    event(1, VL, '2026-10-20', 1),
    event(2, VL, '2026-11-03', 2),
    event(4, T, '2026-11-05', 1),
  ]

  it('groups by series, lectures first, events chronologically', () => {
    const groups = groupEventsBySeries(events)
    expect(groups.map((g) => g.title)).toEqual([
      'MOD1 · VL – Lecture',
      'MOD1 · T – Tutorial',
    ])
    expect(groups[0].events.map((e) => e.id)).toEqual([1, 2, 3])
  })

  it('groups events without a series as one-off events', () => {
    const groups = groupEventsBySeries([
      { ...event(9, VL, '2026-11-10'), series: null },
    ])
    expect(groups.map((g) => g.title)).toEqual(['Einmalige Termine'])
  })

  it('filters by label and by date', () => {
    expect(filterEvents(events, '').length).toBe(4)
    expect(filterEvents(events, 'vl 02').map((e) => e.id)).toEqual([2])
    expect(filterEvents(events, '10.11.').map((e) => e.id)).toEqual([3])
    expect(filterEvents(events, 'nothing')).toEqual([])
  })

  it('finds the event closest to the document date', () => {
    expect(closestEvent(events, '2026-11-02')?.id).toBe(2)
    expect(closestEvent(events, '2026-11-09')?.id).toBe(3)
    expect(closestEvent(events, '2026-01-01')?.id).toBe(1)
    expect(closestEvent(events, null)).toBeNull()
    expect(closestEvent([], '2026-11-09')).toBeNull()
  })
})

describe('canConfirmAssignment', () => {
  it('needs a choice', () => {
    expect(canConfirmAssignment(undefined, 5, 'title')).toBe(false)
    expect(canConfirmAssignment(undefined, null, null)).toBe(false)
  })

  it('allows "Ohne Termin lassen" for a problem item (no event, no source)', () => {
    expect(canConfirmAssignment(null, null, null)).toBe(true)
    expect(canConfirmAssignment(null, null, 'title')).toBe(true)
    expect(canConfirmAssignment(null, undefined, undefined)).toBe(true)
  })

  it('allows "Ohne Termin lassen" for a document with an event', () => {
    expect(canConfirmAssignment(null, 41, 'title')).toBe(true)
    expect(canConfirmAssignment(null, 41, 'manual')).toBe(true)
  })

  it('does not allow "Ohne Termin lassen" if it is already the manual state', () => {
    expect(canConfirmAssignment(null, null, 'manual')).toBe(false)
    expect(isCurrentlyUnassigned(null, 'manual')).toBe(true)
    expect(isCurrentlyUnassigned(null, 'title')).toBe(false)
    expect(isCurrentlyUnassigned(7, 'manual')).toBe(false)
  })

  it('only allows another event than the current one', () => {
    expect(canConfirmAssignment(41, 41, 'title')).toBe(false)
    expect(canConfirmAssignment(42, 41, 'title')).toBe(true)
    expect(canConfirmAssignment(42, null, null)).toBe(true)
  })
})

describe('filterEvents for events without a series', () => {
  it('searches in the summary and does not match "null"', () => {
    const unmapped = {
      ...event(9, series(1, 'VL'), '2026-11-17'),
      series: null,
      label: null,
      summary: 'Gastvortrag',
    } as StudiumEvent
    expect(filterEvents([unmapped], 'gast')).toHaveLength(1)
    expect(filterEvents([unmapped], 'null')).toHaveLength(0)
  })
})

describe('groupEventsBySeries with one-off events', () => {
  const oneOff = (id: number, day: string, summary: string) =>
    ({
      ...event(id, series(1, 'VL'), day),
      series: null,
      number: null,
      label: null,
      summary,
      status: 'neutral',
    }) as StudiumEvent

  it('puts events without a series into a last group "Einmalige Termine"', () => {
    const vl = series(1, 'VL')
    const groups = groupEventsBySeries([
      oneOff(50, '2026-12-03', 'Lernen M1'),
      event(1, vl, '2026-11-17'),
      oneOff(51, '2026-11-20', 'Miniklausur M1'),
    ])
    expect(groups.map((g) => g.key)).toEqual(['1', ONE_OFF_GROUP_KEY])
    const last = groups[groups.length - 1]
    expect(last.title).toBe(ONE_OFF_GROUP_TITLE)
    expect(last.title).toBe('Einmalige Termine')
    expect(last.events.map((e) => e.id)).toEqual([51, 50])
  })

  it('has no one-off group without such events', () => {
    const groups = groupEventsBySeries([
      event(1, series(1, 'VL'), '2026-11-17'),
    ])
    expect(groups.map((g) => g.key)).toEqual(['1'])
  })

  it('can show only the one-off group', () => {
    const groups = groupEventsBySeries([oneOff(50, '2026-12-03', 'Lernen M1')])
    expect(groups).toHaveLength(1)
    expect(groups[0].key).toBe(ONE_OFF_GROUP_KEY)
  })
})
