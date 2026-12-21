/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
// Ported from paperless-ngx/src-ui (studium-utils.spec.ts).
import type {
  StudiumAttendance,
  StudiumEvent,
  StudiumEventStatus,
  StudiumSeriesRef,
} from '../types'
import {
  attendanceQuota,
  eventLongLabel,
  eventTitle,
  clampEventToGrid,
  formatQuota,
  formatTimeRange,
  eventDate,
  seriesShort,
  formatWeekdayDate,
  groupEventsByDay,
  GRID_MINUTES,
  layoutDayEvents,
  monthGrid,
  parseDateKey as parseDateKeyOrNull,
  rangeTitle,
  calendarHeading,
  isoWeek,
  seriesColor,
  shiftDate,
  isHeld,
  isSettled,
  statusIcon,
  startOfWeek,
  summarizeSeries,
  toDateKey,
  visibleRange,
  weekDays,
} from '../utils'

/** Test shorthand: the keys used here are valid (runtime value unchanged). */
const parseDateKey = (key: string | null | undefined): Date => parseDateKeyOrNull(key)!

const SERIES: StudiumSeriesRef = {
  id: 1,
  short_name: 'VL',
  code: 'VL',
  name: 'Lecture',
  kind: 'lecture',
  color: '',
  correspondent: 2,
  correspondent_name: 'MOD1',
}

let nextId = 1

/** Event on a local date, hours given as decimals (10.5 = 10:30). */
function makeEvent(
  day: string,
  from: number,
  to: number,
  overrides: Partial<StudiumEvent> = {}
): StudiumEvent {
  const base = parseDateKey(day)
  const at = (hours: number) =>
    new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      Math.floor(hours),
      Math.round((hours % 1) * 60)
    ).toISOString()
  const id = nextId++
  return {
    id,
    series: SERIES,
    number: id,
    label: `MOD1 · VL ${id}`,
    summary: 'Lecture A',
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

function past(
  status: StudiumEventStatus,
  attendance: StudiumAttendance | null,
  seriesOverride: Partial<StudiumSeriesRef> = {}
): StudiumEvent {
  return makeEvent('2026-11-10', 10, 11, {
    status,
    effective_attendance: attendance,
    series: { ...SERIES, ...seriesOverride },
  })
}

describe('studium-utils date math', () => {
  it('parses and formats local date keys', () => {
    const date = parseDateKey('2026-11-16')
    expect(date.getFullYear()).toBe(2026)
    expect(date.getMonth()).toBe(10)
    expect(toDateKey(date)).toBe('2026-11-16')
    expect(parseDateKey('2026-02-30')).toBeNull()
    expect(parseDateKey('garbage')).toBeNull()
    expect(parseDateKey(null)).toBeNull()
  })

  it('starts the week on Monday', () => {
    // 2026-11-17 is a Tuesday, 2026-11-22 a Sunday
    expect(toDateKey(startOfWeek(parseDateKey('2026-11-17')))).toBe(
      '2026-11-16'
    )
    expect(toDateKey(startOfWeek(parseDateKey('2026-11-22')))).toBe(
      '2026-11-16'
    )
    expect(toDateKey(startOfWeek(parseDateKey('2026-11-16')))).toBe(
      '2026-11-16'
    )
  })

  it('returns seven days Monday to Sunday', () => {
    const days = weekDays(parseDateKey('2026-11-19')).map(toDateKey)
    expect(days).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
    ])
  })

  it('builds the month grid with leading and trailing days', () => {
    // November 2026 starts on a Sunday and ends on a Monday -> 6 weeks
    const weeks = monthGrid(parseDateKey('2026-11-15'))
    expect(weeks.length).toBe(6)
    expect(weeks.every((w) => w.length === 7)).toBe(true)
    expect(toDateKey(weeks[0][0])).toBe('2026-10-26')
    expect(toDateKey(weeks[0][6])).toBe('2026-11-01')
    expect(toDateKey(weeks[5][0])).toBe('2026-11-30')
    expect(toDateKey(weeks[5][6])).toBe('2026-12-06')
  })

  it('builds a 4 week grid for a February starting on Monday', () => {
    // February 2027 starts on a Monday and has 28 days
    const weeks = monthGrid(parseDateKey('2027-02-10'))
    expect(weeks.length).toBe(4)
    expect(toDateKey(weeks[0][0])).toBe('2027-02-01')
    expect(toDateKey(weeks[3][6])).toBe('2027-02-28')
  })

  it('computes the visible range of both views', () => {
    const week = visibleRange('week', parseDateKey('2026-11-18'))
    expect(toDateKey(week.start)).toBe('2026-11-16')
    expect(toDateKey(week.end)).toBe('2026-11-22')
    const month = visibleRange('month', parseDateKey('2026-11-18'))
    expect(toDateKey(month.start)).toBe('2026-10-26')
    expect(toDateKey(month.end)).toBe('2026-12-06')
  })

  it('steps weeks by 7 days and months to the first of the month', () => {
    expect(toDateKey(shiftDate('week', parseDateKey('2026-11-18'), 1))).toBe(
      '2026-11-25'
    )
    expect(toDateKey(shiftDate('week', parseDateKey('2026-11-18'), -1))).toBe(
      '2026-11-11'
    )
    expect(toDateKey(shiftDate('month', parseDateKey('2026-11-18'), 1))).toBe(
      '2026-12-01'
    )
    expect(toDateKey(shiftDate('month', parseDateKey('2026-01-31'), -1))).toBe(
      '2025-12-01'
    )
  })

  it('formats titles and dates in German', () => {
    expect(formatWeekdayDate(parseDateKey('2026-11-17'))).toBe('Di 17.11.2026')
    const date = parseDateKey('2026-11-18')
    expect(rangeTitle('week', date, visibleRange('week', date))).toBe(
      '16.–22. November 2026'
    )
    const cross = parseDateKey('2026-11-30')
    expect(rangeTitle('week', cross, visibleRange('week', cross))).toBe(
      '30. November – 6. Dezember 2026'
    )
    expect(rangeTitle('month', date, visibleRange('month', date))).toBe(
      'November 2026'
    )
  })
})

describe('studium-utils calendar heading', () => {
  const today = parseDateKey('2026-12-08')

  it('computes ISO calendar weeks', () => {
    expect(isoWeek(parseDateKey('2026-12-08'))).toBe(50)
    expect(isoWeek(parseDateKey('2027-01-01'))).toBe(53)
    expect(isoWeek(parseDateKey('2027-01-04'))).toBe(1)
    expect(isoWeek(parseDateKey('2026-01-01'))).toBe(1)
  })

  it('names month, week and position of a week', () => {
    expect(calendarHeading('week', parseDateKey('2026-12-10'), today)).toEqual({
      main: 'Dezember 2026',
      week: 'KW 50',
      days: '7.–13. Dez.',
      relative: 'diese Woche',
      isCurrent: true,
    })
    const cross = calendarHeading('week', parseDateKey('2026-11-30'), today)
    expect(cross.main).toBe('November / Dezember 2026')
    expect(cross.days).toBe('30. Nov. – 6. Dez.')
    expect(cross.relative).toBe('letzte Woche')
    expect(
      calendarHeading('week', parseDateKey('2026-12-30'), today).main
    ).toBe('Dezember 2026 / Januar 2027')
    expect(
      calendarHeading('week', parseDateKey('2026-12-22'), today).relative
    ).toBe('in 2 Wochen')
  })

  it('names month and position of a month', () => {
    const heading = calendarHeading('month', parseDateKey('2026-10-01'), today)
    expect(heading.main).toBe('Oktober 2026')
    expect(heading.week).toBe('')
    expect(heading.relative).toBe('vor 2 Monaten')
    expect(
      calendarHeading('month', parseDateKey('2027-01-01'), today).relative
    ).toBe('nächster Monat')
  })
})

describe('studium-utils grid layout', () => {
  it('positions an event inside the grid', () => {
    const [positioned] = layoutDayEvents([makeEvent('2026-11-17', 10, 11.5)])
    expect(positioned.top).toBe((10 - 7) * 60)
    expect(positioned.height).toBe(90)
    expect(positioned.column).toBe(0)
    expect(positioned.columns).toBe(1)
  })

  it('clamps events starting before 07:00 and ending after 20:00', () => {
    expect(clampEventToGrid(makeEvent('2026-11-17', 6, 9))).toEqual({
      startMin: 7 * 60,
      endMin: 9 * 60,
    })
    expect(clampEventToGrid(makeEvent('2026-11-17', 19, 22))).toEqual({
      startMin: 19 * 60,
      endMin: 20 * 60,
    })
  })

  it('sticks events completely outside the grid to the edge', () => {
    // 05:00-06:00 -> top edge with minimal height
    expect(clampEventToGrid(makeEvent('2026-11-17', 5, 6))).toEqual({
      startMin: 7 * 60,
      endMin: 7 * 60 + 30,
    })
    // 21:00-22:00 -> bottom edge
    expect(clampEventToGrid(makeEvent('2026-11-17', 21, 22))).toEqual({
      startMin: 19 * 60 + 30,
      endMin: 20 * 60,
    })
  })

  it('draws very short events with a minimal height', () => {
    const [positioned] = layoutDayEvents([makeEvent('2026-11-17', 10, 10.25)])
    expect(positioned.height).toBe(30)
  })

  it('clamps events that end on a later day at the end of the grid', () => {
    const event = makeEvent('2026-11-17', 18, 20)
    event.end = new Date(2026, 10, 18, 2, 0).toISOString()
    expect(clampEventToGrid(event).endMin).toBe(20 * 60)
  })

  it('places overlapping events side by side', () => {
    const a = makeEvent('2026-11-17', 10, 12)
    const b = makeEvent('2026-11-17', 11, 13)
    const c = makeEvent('2026-11-17', 12, 13)
    const result = layoutDayEvents([a, b, c])
    const byId = new Map(result.map((r) => [r.event.id, r]))
    expect(byId.get(a.id)!.column).toBe(0)
    expect(byId.get(b.id)!.column).toBe(1)
    // c starts when a ends, it reuses the first column
    expect(byId.get(c.id)!.column).toBe(0)
    expect(result.every((r) => r.columns === 2)).toBe(true)
  })

  it('does not widen unrelated events of the same day', () => {
    const morning1 = makeEvent('2026-11-17', 8, 10)
    const morning2 = makeEvent('2026-11-17', 9, 10)
    const afternoon = makeEvent('2026-11-17', 14, 15)
    const result = layoutDayEvents([afternoon, morning2, morning1])
    const byId = new Map(result.map((r) => [r.event.id, r]))
    expect(byId.get(morning1.id)!.columns).toBe(2)
    expect(byId.get(morning2.id)!.columns).toBe(2)
    expect(byId.get(afternoon.id)!.columns).toBe(1)
    expect(byId.get(afternoon.id)!.column).toBe(0)
  })

  it('treats back to back events as non overlapping', () => {
    const result = layoutDayEvents([
      makeEvent('2026-11-17', 10, 11),
      makeEvent('2026-11-17', 11, 12),
    ])
    expect(result.every((r) => r.columns === 1 && r.column === 0)).toBe(true)
  })

  it('uses a grid of 13 hours', () => {
    expect(GRID_MINUTES).toBe(13 * 60)
  })

  it('groups events by local day sorted by start', () => {
    const late = makeEvent('2026-11-17', 14, 15)
    const early = makeEvent('2026-11-17', 9, 10)
    const other = makeEvent('2026-11-18', 9, 10)
    const map = groupEventsByDay([late, other, early])
    expect(map.get('2026-11-17')!.map((e) => e.id)).toEqual([early.id, late.id])
    expect(map.get('2026-11-18')!.map((e) => e.id)).toEqual([other.id])
  })
})

describe('studium-utils attendance quota', () => {
  it('divides present + made up by present + made up + absent', () => {
    const events = [
      past('documented', 'present'),
      past('documented', 'present'),
      past('gap', 'made_up'),
      past('gap', 'absent'),
      past('gap', null),
      past('gap', 'excused'),
      past('cancelled', 'absent'),
      makeEvent('2026-12-01', 10, 11, { status: 'upcoming' }),
    ]
    // 3 of the 4 events with a known attendance
    expect(attendanceQuota(events)).toBe(0.75)
  })

  it('shows "–" while every event is open', () => {
    const events = [past('documented', null), past('gap', null)]
    expect(attendanceQuota(events)).toBeNull()
    expect(formatQuota(attendanceQuota(events))).toBe('–')
    const [summary] = summarizeSeries(events)
    expect(summary).toMatchObject({
      attended: 0,
      absent: 0,
      excused: 0,
      open: 2,
      quota: null,
    })
  })

  it('leaves excused events out of the quota', () => {
    expect(attendanceQuota([past('gap', 'excused')])).toBeNull()
    const events = [
      past('documented', 'present'),
      past('gap', 'excused'),
      past('gap', 'excused'),
    ]
    expect(attendanceQuota(events)).toBe(1)
    expect(summarizeSeries(events)[0]).toMatchObject({
      attended: 1,
      absent: 0,
      excused: 2,
      open: 0,
    })
  })

  it('counts made up events as attended', () => {
    const events = [past('gap', 'made_up'), past('gap', 'absent')]
    expect(attendanceQuota(events)).toBe(0.5)
    expect(summarizeSeries(events)[0]).toMatchObject({
      attended: 1,
      absent: 1,
    })
  })

  it('returns null while no event took place', () => {
    expect(attendanceQuota([])).toBeNull()
    expect(
      attendanceQuota([
        past('cancelled', null),
        makeEvent('2026-12-01', 10, 11, { status: 'upcoming' }),
      ])
    ).toBeNull()
    expect(formatQuota(null)).toBe('–')
    expect(formatQuota(2 / 3)).toBe('67 %')
  })

  it('summarizes per series', () => {
    const tutorial = {
      id: 9,
      short_name: '',
      code: 'T',
      correspondent_name: 'MOD1',
    }
    const events = [
      past('documented', 'present'),
      past('gap', null),
      past('gap', 'absent'),
      past('cancelled', null),
      makeEvent('2026-12-01', 10, 11, { status: 'upcoming' }),
      past('documented', 'present', tutorial),
    ]
    const summaries = summarizeSeries(events)
    expect(summaries.map((s) => s.label)).toEqual(['MOD1 · T', 'MOD1 · VL'])
    const lecture = summaries.find((s) => s.series.code === 'VL')!
    expect(lecture.total).toBe(5)
    expect(lecture.held).toBe(3)
    expect(lecture.documented).toBe(1)
    expect(lecture.gaps).toBe(2)
    expect(lecture.attended).toBe(1)
    expect(lecture.absent).toBe(1)
    expect(lecture.open).toBe(1)
    expect(lecture.quota).toBe(0.5)
    const tut = summaries.find((s) => s.series.code === 'T')!
    expect(tut.quota).toBe(1)
  })

  it('skips events without a series in the summary', () => {
    expect(
      summarizeSeries([makeEvent('2026-11-10', 10, 11, { series: null })])
    ).toEqual([])
  })
})

describe('studium-utils colours', () => {
  it('prefers the configured series colour', () => {
    expect(seriesColor({ ...SERIES, color: '#123456' })).toBe('#123456')
  })

  it('derives a stable colour from the module', () => {
    const a = seriesColor({ ...SERIES, correspondent: 2 })
    expect(a).toBe(seriesColor({ ...SERIES, color: '', correspondent: 2 }))
    expect(a).not.toBe(seriesColor({ ...SERIES, correspondent: 3 }))
    expect(seriesColor(null)).toBe('#6b7280')
  })
})

describe('eventTitle / eventLongLabel', () => {
  it('uses the label of events with a series', () => {
    const ev = makeEvent('2026-11-17', 10, 11.5, { label: 'E1 · VL 11' })
    expect(eventTitle(ev)).toBe('E1 · VL 11')
    expect(eventLongLabel(ev)).toBe('E1 · VL 11 · Di 17.11.2026')
  })

  it('falls back to the summary for events without a series, never "null"', () => {
    const ev = makeEvent('2026-11-17', 10, 11.5, {
      series: null,
      label: null,
      number: null,
      summary: 'Gastvortrag',
    })
    expect(eventTitle(ev)).toBe('Gastvortrag')
    expect(eventLongLabel(ev)).toBe('Gastvortrag · Di 17.11.2026')
    expect(eventLongLabel(ev)).not.toContain('null')
  })

  it('has a last resort text if label and summary are empty', () => {
    expect(eventTitle({ label: null, summary: '  ' })).toBe('Termin')
  })
})

describe('studium-utils neutral events', () => {
  const neutral = (): StudiumEvent => ({
    ...makeEvent('2026-11-10', 9, 10, { status: 'neutral' }),
    series: null,
    number: null,
    label: null,
    summary: 'Miniklausur M1',
  })

  it('has a neutral icon', () => {
    expect(statusIcon('neutral')).toBe('calendar-event')
    expect(statusIcon('gap')).toBe('exclamation-triangle-fill')
  })

  it('titles a neutral event by its summary', () => {
    expect(eventTitle(neutral())).toBe('Miniklausur M1')
  })

  it('ignores neutral events in quota and summaries', () => {
    const events = [past('documented', 'present'), past('gap', null), neutral()]
    const withNeutral = {
      ...neutral(),
      effective_attendance: 'present' as const,
    }
    expect(attendanceQuota([...events, withNeutral])).toBe(1)
    const summaries = summarizeSeries([...events, withNeutral])
    expect(summaries).toHaveLength(1)
    expect(summaries[0].held).toBe(2)
    expect(summaries[0].gaps).toBe(1)
    expect(attendanceQuota([neutral()])).toBeNull()
  })
})

describe('studium-utils done / optional events', () => {
  it('has a symbol only where something is to point out', () => {
    expect(statusIcon('documented')).toBe('check-circle-fill')
    expect(statusIcon('gap')).toBe('exclamation-triangle-fill')
    expect(statusIcon('cancelled')).toBe('slash-circle')
    expect(statusIcon('pending')).toBe('question-circle')
    expect(statusIcon('neutral')).toBe('calendar-event')
    expect(statusIcon('upcoming')).toBeNull()
    expect(statusIcon('done')).toBeNull()
    expect(statusIcon('optional')).toBeNull()
  })

  it('treats done and optional as settled', () => {
    expect(isSettled('done')).toBe(true)
    expect(isSettled('optional')).toBe(true)
    expect(isSettled('gap')).toBe(false)
    expect(isSettled('upcoming')).toBe(false)
    expect(isSettled('documented')).toBe(false)
  })

  it('counts done and optional as held, but never as gap', () => {
    const events = [
      past('documented', 'present'),
      past('gap', null),
      past('done', 'present'),
      past('optional', 'absent'),
    ]
    const [summary] = summarizeSeries(events)
    expect(summary.total).toBe(4)
    expect(summary.held).toBe(4)
    expect(summary.documented).toBe(1)
    expect(summary.gaps).toBe(1)
    expect(summary.attended).toBe(2)
    expect(summary.absent).toBe(1)
    expect(summary.open).toBe(1)
    expect(summary.settled).toBe(2)
    expect(summary.cancelled).toBe(0)
    expect(summary.upcoming).toBe(0)
    expect(summary.quota).toBeCloseTo(2 / 3)
    expect(attendanceQuota(events)).toBeCloseTo(2 / 3)
  })

  it('has no gaps if only done / optional events lack a note', () => {
    const events = [past('done', 'present'), past('optional', null)]
    expect(summarizeSeries(events)[0].gaps).toBe(0)
    expect(attendanceQuota(events)).toBe(1)
  })

  it('knows which statuses took place', () => {
    expect(isHeld({ status: 'done' })).toBe(true)
    expect(isHeld({ status: 'optional' })).toBe(true)
    expect(isHeld({ status: 'upcoming' })).toBe(false)
    expect(isHeld({ status: 'cancelled' })).toBe(false)
    expect(isHeld({ status: 'neutral' })).toBe(false)
  })
})

describe('all-day events', () => {
  const sheet = () =>
    makeEvent('2026-11-10', 0, 24, {
      all_day: true,
      status: 'documented',
      effective_attendance: null,
    })

  it('shows no time', () => {
    expect(formatTimeRange(sheet())).toBe('ganztägig')
  })

  it('does not count for the attendance quota', () => {
    const lecture = makeEvent('2026-11-10', 10, 12, {
      status: 'documented',
      effective_attendance: 'present',
    })
    expect(attendanceQuota([lecture, sheet()])).toBe(1)
    expect(attendanceQuota([sheet()])).toBeNull()
    expect(summarizeSeries([lecture, sheet()])[0]).toMatchObject({
      attended: 1,
      open: 0,
    })
  })
})

describe('eventDate', () => {
  it('keeps the calendar date of all-day entries in any time zone', () => {
    const event = makeEvent('2026-10-22', 0, 24, {
      all_day: true,
      start: '2026-10-22T00:00:00+02:00',
    })
    expect(toDateKey(eventDate(event))).toBe('2026-10-22')
    expect(groupEventsByDay([event]).has('2026-10-22')).toBe(true)
  })
})

describe('studium-utils series abbreviation', () => {
  it('prefers the abbreviation, then the title code, then the name', () => {
    expect(seriesShort({ short_name: 'ZÜ', code: 'Z', name: 'Zentral' })).toBe(
      'ZÜ'
    )
    expect(seriesShort({ short_name: '', code: 'Z', name: 'Zentral' })).toBe(
      'Z'
    )
    expect(seriesShort({ short_name: '', code: '', name: 'Klausur' })).toBe(
      'Klausur'
    )
  })
})
