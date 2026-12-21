import type {
  StudiumAttendance,
  StudiumEvent,
  StudiumEventStatus,
  StudiumSeriesRef,
  StudiumUnassignedDocument,
  StudiumHint,
  StudiumHinted,
} from './types'
import { colors, MODULE_COLOR_PALETTE } from '../theme/tokens'

/*
 * Port of paperless-ngx/src-ui/src/app/components/studium/studium-utils.ts.
 * Changes: palette and neutral colour come from src/theme (no colour
 * literals outside the theme), strict null checks.
 */

export { MODULE_COLOR_PALETTE }

// ---------------------------------------------------------------------------
// Calendar grid math
// ---------------------------------------------------------------------------

export type StudiumCalendarView = 'week' | 'month'

/** First visible hour of the week grid */
export const GRID_START_HOUR = 7
/** End of the week grid (exclusive) */
export const GRID_END_HOUR = 20
/** Events are drawn at least this tall (minutes) */
export const GRID_MIN_EVENT_MINUTES = 30

const GRID_START_MIN = GRID_START_HOUR * 60
const GRID_END_MIN = GRID_END_HOUR * 60

export const WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

export const MONTH_NAMES = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]

export function pad2(value: number): string {
  return value < 10 ? `0${value}` : `${value}`
}

/** Local date as `YYYY-MM-DD`. */
export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** Parses `YYYY-MM-DD` into a local midnight date, `null` if invalid. */
export function parseDateKey(key: string | null | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '')
  if (!match) return null
  const date = new Date(+match[1], +match[2] - 1, +match[3])
  return toDateKey(date) === key ? date : null
}

/**
 * The (local) day an event is shown on. All-day entries use the calendar date
 * the server sent (its local time), so a browser in another time zone does not
 * move them to the previous or next day.
 */
export function eventDate(
  event: Pick<StudiumEvent, 'start' | 'all_day'>
): Date {
  if (event.all_day) {
    const day = parseDateKey(event.start.slice(0, 10))
    if (day) return day
  }
  return new Date(event.start)
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/** 0 = Monday ... 6 = Sunday */
export function weekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7
}

export function startOfWeek(date: Date): Date {
  return addDays(date, -weekdayIndex(date))
}

export function weekDays(date: Date): Date[] {
  const monday = startOfWeek(date)
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/**
 * Weeks (Monday first) covering the month of `date`, including the leading
 * and trailing days of the neighbouring months.
 */
export function monthGrid(date: Date): Date[][] {
  const first = new Date(date.getFullYear(), date.getMonth(), 1)
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0)
  const weeks: Date[][] = []
  let cursor = startOfWeek(first)
  while (cursor <= last) {
    weeks.push(weekDays(cursor))
    cursor = addDays(cursor, 7)
  }
  return weeks
}

/** First and last visible day (both inclusive) of a view. */
export function visibleRange(
  view: StudiumCalendarView,
  date: Date
): { start: Date; end: Date } {
  if (view === 'week') {
    const days = weekDays(date)
    return { start: days[0], end: days[6] }
  }
  const weeks = monthGrid(date)
  return { start: weeks[0][0], end: weeks[weeks.length - 1][6] }
}

/** Date after stepping the view one period back (-1) or forward (+1). */
export function shiftDate(
  view: StudiumCalendarView,
  date: Date,
  direction: -1 | 1
): Date {
  if (view === 'week') return addDays(date, direction * 7)
  return new Date(date.getFullYear(), date.getMonth() + direction, 1)
}

export interface PositionedEvent {
  event: StudiumEvent
  /** minutes from the start of the grid */
  top: number
  /** minutes */
  height: number
  /** 0-based column inside the overlap cluster */
  column: number
  /** number of columns of the overlap cluster */
  columns: number
}

/** Length of the grid in minutes. */
export const GRID_MINUTES = GRID_END_MIN - GRID_START_MIN

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Vertical position of an event in the grid, clamped to the visible hours.
 * Events completely outside the visible range stick to the nearest edge.
 */
export function clampEventToGrid(event: StudiumEvent): {
  startMin: number
  endMin: number
} {
  const start = new Date(event.start)
  const end = new Date(event.end)
  const startMinutes = start.getHours() * 60 + start.getMinutes()
  const sameDay = toDateKey(start) === toDateKey(end)
  const endMinutes = sameDay ? end.getHours() * 60 + end.getMinutes() : 24 * 60
  let startMin = clamp(startMinutes, GRID_START_MIN, GRID_END_MIN)
  let endMin = clamp(endMinutes, GRID_START_MIN, GRID_END_MIN)
  if (endMin - startMin < GRID_MIN_EVENT_MINUTES) {
    if (startMin + GRID_MIN_EVENT_MINUTES <= GRID_END_MIN) {
      endMin = startMin + GRID_MIN_EVENT_MINUTES
    } else {
      endMin = GRID_END_MIN
      startMin = GRID_END_MIN - GRID_MIN_EVENT_MINUTES
    }
  }
  return { startMin, endMin }
}

/**
 * Lays out the events of ONE day: clamps them to the grid and places
 * overlapping events side by side.
 */
export function layoutDayEvents(events: StudiumEvent[]): PositionedEvent[] {
  const items = events
    .map((event) => ({ event, ...clampEventToGrid(event) }))
    .sort(
      (a, b) =>
        a.startMin - b.startMin ||
        b.endMin - a.endMin ||
        a.event.id - b.event.id
    )

  const result: PositionedEvent[] = []
  let cluster: PositionedEvent[] = []
  let columnEnds: number[] = []
  let clusterEnd = -1

  const flush = () => {
    for (const positioned of cluster) positioned.columns = columnEnds.length
    result.push(...cluster)
    cluster = []
    columnEnds = []
    clusterEnd = -1
  }

  for (const item of items) {
    if (cluster.length && item.startMin >= clusterEnd) flush()
    let column = columnEnds.findIndex((end) => end <= item.startMin)
    if (column === -1) {
      column = columnEnds.length
      columnEnds.push(item.endMin)
    } else {
      columnEnds[column] = item.endMin
    }
    clusterEnd = Math.max(clusterEnd, item.endMin)
    cluster.push({
      event: item.event,
      top: item.startMin - GRID_START_MIN,
      height: item.endMin - item.startMin,
      column,
      columns: 1,
    })
  }
  flush()
  return result
}

/** Groups events by local start day, each day sorted by start time. */
export function groupEventsByDay(
  events: StudiumEvent[]
): Map<string, StudiumEvent[]> {
  const map = new Map<string, StudiumEvent[]>()
  for (const event of events) {
    const key = toDateKey(eventDate(event))
    const list = map.get(key)
    if (list) list.push(event)
    else map.set(key, [event])
  }
  for (const list of map.values()) {
    list.sort(
      (a, b) =>
        new Date(a.start).getTime() - new Date(b.start).getTime() || a.id - b.id
    )
  }
  return map
}

/** Groups documents without an event by their (date only) `created`. */
export function groupDocumentsByDay(
  documents: StudiumUnassignedDocument[]
): Map<string, StudiumUnassignedDocument[]> {
  const map = new Map<string, StudiumUnassignedDocument[]>()
  for (const doc of documents) {
    const key = (doc.created ?? '').slice(0, 10)
    const list = map.get(key)
    if (list) list.push(doc)
    else map.set(key, [doc])
  }
  return map
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export function formatTime(iso: string): string {
  const date = new Date(iso)
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function formatTimeRange(event: StudiumEvent): string {
  if (event.all_day) return 'ganztägig'
  return `${formatTime(event.start)}–${formatTime(event.end)}`
}

/** `17.11.2026` */
export function formatDate(date: Date): string {
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()}`
}

/** `Di 17.11.2026` */
export function formatWeekdayDate(date: Date): string {
  return `${WEEKDAYS_SHORT[weekdayIndex(date)]} ${formatDate(date)}`
}

/** `Di 17.11.` */
export function formatWeekdayDayMonth(date: Date): string {
  return `${WEEKDAYS_SHORT[weekdayIndex(date)]} ${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.`
}

/**
 * Display text of an event: the label (`E1 · VL 11`), for events without a
 * series (`label: null`) the iCal summary. Never `null`.
 */
export function eventTitle(
  event: Pick<StudiumEvent, 'label' | 'summary'>
): string {
  return event.label || event.summary?.trim() || 'Termin'
}

/** `E1 · VL 11 · Di 17.11.2026` */
export function eventLongLabel(event: StudiumEvent): string {
  return `${eventTitle(event)} · ${formatWeekdayDate(eventDate(event))}`
}

/** Title of the visible range, e.g. `16.–22. November 2026`. */
export function rangeTitle(
  view: StudiumCalendarView,
  date: Date,
  range: { start: Date; end: Date }
): string {
  if (view === 'month') {
    return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`
  }
  const { start, end } = range
  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()}.–${end.getDate()}. ${MONTH_NAMES[end.getMonth()]} ${end.getFullYear()}`
  }
  return `${start.getDate()}. ${MONTH_NAMES[start.getMonth()]} – ${end.getDate()}. ${MONTH_NAMES[end.getMonth()]} ${end.getFullYear()}`
}

/** ISO 8601 calendar week (KW) of `date`. */
export function isoWeek(date: Date): number {
  const thursday = addDays(startOfWeek(date), 3)
  const firstJan = new Date(thursday.getFullYear(), 0, 1)
  const days = Math.round((thursday.getTime() - firstJan.getTime()) / 86400000)
  return Math.floor(days / 7) + 1
}

export interface CalendarHeading {
  /** big heading: the month(s) shown, e.g. "November / Dezember 2026" */
  main: string
  /** week only: "KW 49" */
  week: string
  /** week only: "30. Nov. – 6. Dez." */
  days: string
  /** position relative to today: "diese Woche", "vor 2 Monaten" ... */
  relative: string
  isCurrent: boolean
}

export function shortMonth(month: number): string {
  const name = MONTH_NAMES[month]
  return name.length <= 4 ? name : `${name.slice(0, 3)}.`
}

function relativeLabel(
  diff: number,
  [current, next, last, plural]: [string, string, string, string]
): string {
  if (diff === 0) return current
  if (diff === 1) return next
  if (diff === -1) return last
  return diff > 0 ? `in ${diff} ${plural}` : `vor ${-diff} ${plural}`
}

export function calendarHeading(
  view: StudiumCalendarView,
  date: Date,
  today: Date = new Date()
): CalendarHeading {
  if (view === 'month') {
    const diff =
      (date.getFullYear() - today.getFullYear()) * 12 +
      date.getMonth() -
      today.getMonth()
    return {
      main: `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`,
      week: '',
      days: '',
      relative: relativeLabel(diff, [
        'dieser Monat',
        'nächster Monat',
        'letzter Monat',
        'Monaten',
      ]),
      isCurrent: diff === 0,
    }
  }
  const start = startOfWeek(date)
  const end = addDays(start, 6)
  let main: string
  if (start.getMonth() === end.getMonth()) {
    main = `${MONTH_NAMES[start.getMonth()]} ${start.getFullYear()}`
  } else if (start.getFullYear() === end.getFullYear()) {
    main = `${MONTH_NAMES[start.getMonth()]} / ${MONTH_NAMES[end.getMonth()]} ${end.getFullYear()}`
  } else {
    main = `${MONTH_NAMES[start.getMonth()]} ${start.getFullYear()} / ${MONTH_NAMES[end.getMonth()]} ${end.getFullYear()}`
  }
  const days =
    start.getMonth() === end.getMonth()
      ? `${start.getDate()}.–${end.getDate()}. ${shortMonth(end.getMonth())}`
      : `${start.getDate()}. ${shortMonth(start.getMonth())} – ${end.getDate()}. ${shortMonth(end.getMonth())}`
  const diff = Math.round(
    (start.getTime() - startOfWeek(today).getTime()) / (7 * 86400000)
  )
  return {
    main,
    week: `KW ${isoWeek(date)}`,
    days,
    relative: relativeLabel(diff, [
      'diese Woche',
      'nächste Woche',
      'letzte Woche',
      'Wochen',
    ]),
    isCurrent: diff === 0,
  }
}

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

export function moduleColor(correspondentId: number): string {
  return MODULE_COLOR_PALETTE[
    Math.abs(correspondentId) % MODULE_COLOR_PALETTE.length
  ]
}

/** What labels show for a series: abbreviation, else title code, else name. */
export function seriesShort(series: {
  short_name?: string | null
  code?: string | null
  name?: string | null
}): string {
  return series.short_name || series.code || series.name || ''
}

/** `series.color` or a stable colour derived from the module. */
export function seriesColor(
  series: Pick<StudiumSeriesRef, 'color' | 'correspondent'> | null
): string {
  if (!series) return colors.light.neutralSeries
  return series.color || moduleColor(series.correspondent)
}

// ---------------------------------------------------------------------------
// Attendance / statistics
// ---------------------------------------------------------------------------

export interface StudiumSeriesSummary {
  seriesId: number
  series: StudiumSeriesRef
  label: string
  total: number
  /** past events that were not cancelled */
  held: number
  /** held events with a note */
  documented: number
  /** held events without a note that are neither done nor optional */
  gaps: number
  /** held events with effective attendance present or made up */
  attended: number
  /** held events with effective attendance absent */
  absent: number
  /** held events with effective attendance excused */
  excused: number
  /** held events without an attendance yet */
  open: number
  /** held events without a note that count as done or optional */
  settled: number
  /** events marked as cancelled */
  cancelled: number
  /** events still ahead */
  upcoming: number
  /** attended / (attended + absent), `null` while neither is known */
  quota: number | null
}

/**
 * Past events that took place (not cancelled, not upcoming, not one-off).
 * `done` and `optional` took place as well, they only need no document.
 */
export function isHeld(event: Pick<StudiumEvent, 'status'>): boolean {
  return (
    event.status === 'documented' ||
    event.status === 'gap' ||
    event.status === 'done' ||
    event.status === 'optional' ||
    event.status === 'pending'
  )
}

export function isAttended(attendance: StudiumAttendance | null): boolean {
  return attendance === 'present' || attendance === 'made_up'
}

/** Effective attendance of the past events that were not cancelled. */
export function attendanceCounts(events: StudiumEvent[]): {
  attended: number
  absent: number
  excused: number
  open: number
} {
  const counts = { attended: 0, absent: 0, excused: 0, open: 0 }
  for (const event of events) {
    // all-day entries (sheets, tests) have no attendance
    if (!isHeld(event) || event.all_day) continue
    const attendance = event.effective_attendance
    if (isAttended(attendance)) counts.attended++
    else if (attendance === 'absent') counts.absent++
    else if (attendance === 'excused') counts.excused++
    else counts.open++
  }
  return counts
}

/**
 * Attendance quota: present or made up, divided by present, made up or absent.
 * Open and excused events do not count. `null` while nothing is known.
 */
export function attendanceQuota(events: StudiumEvent[]): number | null {
  const { attended, absent } = attendanceCounts(events)
  const known = attended + absent
  return known ? attended / known : null
}

/** Summary per series, ordered by module name and series code. */
export function summarizeSeries(
  events: StudiumEvent[]
): StudiumSeriesSummary[] {
  const groups = new Map<number, StudiumEvent[]>()
  for (const event of events) {
    if (!event.series) continue
    const list = groups.get(event.series.id)
    if (list) list.push(event)
    else groups.set(event.series.id, [event])
  }
  const summaries: StudiumSeriesSummary[] = []
  for (const list of groups.values()) {
    const series = list[0].series!
    const held = list.filter(isHeld)
    const documented = held.filter((e) => e.status === 'documented').length
    const gaps = held.filter((e) => e.status === 'gap').length
    const cancelled = list.filter((e) => e.status === 'cancelled').length
    summaries.push({
      seriesId: series.id,
      series,
      label: `${series.correspondent_name} · ${seriesShort(series)}`,
      total: list.length,
      held: held.length,
      documented,
      gaps,
      ...attendanceCounts(list),
      settled: held.length - documented - gaps,
      cancelled,
      upcoming: list.length - held.length - cancelled,
      quota: attendanceQuota(list),
    })
  }
  return summaries.sort((a, b) => a.label.localeCompare(b.label, 'de'))
}

export function formatQuota(quota: number | null): string {
  return quota === null ? '–' : `${Math.round(quota * 100)} %`
}

/** Past without a note, and that is fine: shown muted in the calendar. */
export function isSettled(status: StudiumEventStatus): boolean {
  return status === 'done' || status === 'optional'
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

/**
 * Symbol of a status. `upcoming`, `done` and `optional` get none: nothing to
 * point out.
 */
export function statusIcon(status: StudiumEventStatus): string | null {
  switch (status) {
    case 'documented':
      return 'check-circle-fill'
    case 'gap':
      return 'exclamation-triangle-fill'
    case 'cancelled':
      return 'slash-circle'
    case 'neutral':
      return 'calendar-event'
    case 'pending':
      return 'question-circle'
    default:
      return null
  }
}

export function attendanceIcon(attendance: StudiumAttendance): string {
  switch (attendance) {
    case 'present':
      return 'person-check'
    case 'absent':
      return 'person-x'
    case 'excused':
      return 'info-circle'
    default:
      return 'arrow-counterclockwise'
  }
}

/** The hints to report: all but the dismissed ones. */
export function activeHints(item: StudiumHinted): StudiumHint[] {
  const dismissed = item.dismissed_hints ?? []
  return (item.hints ?? []).filter((hint) => !dismissed.includes(hint))
}
