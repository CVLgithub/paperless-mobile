/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../../testing/expect'
import type { StudiumCalendarResponse, StudiumEvent } from '../../../studium/types'
import { toDateKey } from '../../../studium/utils'
import {
  agendaNow,
  buildWeekCells,
  dayTitle,
  isCompactCalendar,
  relativeDayLabel,
  splitDayEvents,
  stepAnchor,
  stepDay,
} from '../calendarModel'

let nextId = 1

/** Event on 2026-12-16 (a Wednesday), hours as decimals (10.5 = 10:30). */
function makeEvent(from: number, to: number, overrides: Partial<StudiumEvent> = {}): StudiumEvent {
  const at = (hours: number) => new Date(2026, 11, 16, Math.floor(hours), Math.round((hours % 1) * 60)).toISOString()
  const id = nextId++
  return {
    id,
    series: null,
    number: null,
    label: null,
    summary: `Event ${id}`,
    start: at(from),
    end: at(to),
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
    ...overrides,
  }
}

const at = (hours: number) => new Date(2026, 11, 16, Math.floor(hours), Math.round((hours % 1) * 60))

describe('isCompactCalendar', () => {
  it('uses the phone layout when a day column of the grid would be too narrow', () => {
    expect(isCompactCalendar(353)).toBe(true) // iPhone portrait
    expect(isCompactCalendar(567)).toBe(true)
    expect(isCompactCalendar(568)).toBe(false)
    expect(isCompactCalendar(712)).toBe(false) // iPad / landscape
  })
})

describe('stepAnchor', () => {
  const today = new Date(2026, 11, 17)

  it('keeps the weekday when stepping weeks', () => {
    expect(toDateKey(stepAnchor('week', new Date(2026, 11, 16), 1, today))).toBe('2026-12-23')
    expect(toDateKey(stepAnchor('week', new Date(2026, 11, 16), -1, today))).toBe('2026-12-09')
  })

  it('selects the 1st of another month and today in the current month', () => {
    expect(toDateKey(stepAnchor('month', new Date(2026, 11, 17), 1, today))).toBe('2027-01-01')
    expect(toDateKey(stepAnchor('month', new Date(2026, 10, 5), 1, today))).toBe('2026-12-17')
    expect(toDateKey(stepAnchor('month', new Date(2027, 0, 1), -1, today))).toBe('2026-12-17')
  })

  it('steps single days across month borders', () => {
    expect(toDateKey(stepDay(new Date(2026, 11, 31), 1))).toBe('2027-01-01')
    expect(toDateKey(stepDay(new Date(2026, 11, 1), -1))).toBe('2026-11-30')
  })
})

describe('day labels', () => {
  it('formats the day title in German', () => {
    expect(dayTitle(new Date(2026, 11, 17))).toBe('Donnerstag, 17. Dezember')
  })

  it('names today, tomorrow and yesterday only', () => {
    const today = new Date(2026, 11, 17, 15, 30)
    expect(relativeDayLabel(new Date(2026, 11, 17), today)).toBe('heute')
    expect(relativeDayLabel(new Date(2026, 11, 18), today)).toBe('morgen')
    expect(relativeDayLabel(new Date(2026, 11, 16), today)).toBe('gestern')
    expect(relativeDayLabel(new Date(2026, 11, 19), today)).toBe(null)
  })
})

describe('buildWeekCells', () => {
  it('returns Monday to Sunday with the events and documents of each day', () => {
    const event = makeEvent(10, 12)
    const data: StudiumCalendarResponse = {
      events: [event],
      unassigned_documents: [
        {
          id: 7,
          title: 'Scan',
          created: '2026-12-18',
          correspondent: null,
          correspondent_name: null,
          document_type: null,
          problem: null,
        },
      ],
    }
    const cells = buildWeekCells(new Date(2026, 11, 16), data, '2026-12-17')
    expect(cells.map((c) => c.key)).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ])
    expect(cells[2].events.map((e) => e.id)).toEqual([event.id])
    expect(cells[3].isToday).toBe(true)
    expect(cells[4].documents.map((d) => d.id)).toEqual([7])
  })
})

describe('splitDayEvents', () => {
  it('puts all-day entries first and sorts the rest by start', () => {
    const late = makeEvent(14, 16)
    const early = makeEvent(8, 10)
    const sheet = makeEvent(0, 0, { all_day: true })
    const agenda = splitDayEvents([late, sheet, early])
    expect(agenda.allDay.map((e) => e.id)).toEqual([sheet.id])
    expect(agenda.timed.map((e) => e.id)).toEqual([early.id, late.id])
  })
})

describe('agendaNow', () => {
  const first = makeEvent(8, 10)
  const second = makeEvent(10.25, 11.75)
  const third = makeEvent(14, 16)
  const timed = [first, second, third]

  it('puts the line before the first event that has not started', () => {
    expect(agendaNow(timed, at(7))).toEqual({ nowIndex: 0, running: [] })
    expect(agendaNow(timed, at(12))).toEqual({ nowIndex: 2, running: [] })
    expect(agendaNow(timed, at(17))).toEqual({ nowIndex: 3, running: [] })
  })

  it('marks running events, not cancelled ones', () => {
    expect(agendaNow(timed, at(10.5))).toEqual({ nowIndex: 2, running: [second.id] })
    const cancelled = makeEvent(10, 11, { cancelled: true, status: 'cancelled' })
    expect(agendaNow([cancelled], at(10.5)).running).toEqual([])
  })

  it('has no line without timed events', () => {
    expect(agendaNow([], at(10))).toEqual({ nowIndex: null, running: [] })
  })
})
