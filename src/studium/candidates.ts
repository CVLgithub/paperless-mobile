// Port of paperless-ngx/src-ui/src/app/components/studium/studium-candidates.ts (Angular-free).
/**
 * Which events (or documents) can solve an assignment gap: the same rules the
 * server uses for the automatic assignment by date.
 */
import type { StudiumEvent, StudiumSeries } from './types'
import {
  eventTitle,
  formatWeekdayDayMonth,
  parseDateKey,
  toDateKey,
  addDays,
} from './utils'

/** Days around the created date searched for events (`no_event`). */
export const DATE_CANDIDATE_WINDOW_DAYS = 7
/** Date buttons offered per document. */
export const DATE_CANDIDATE_LIMIT = 3
/** Days around a gap searched for documents without an event. */
export const GAP_DOCUMENT_WINDOW_DAYS = 3

/** What the server looks at to decide whether a document is a note. */
export interface StudiumCandidateDocument {
  id: number
  document_type?: number | null
  tags?: number[] | null
  /** ISO date */
  created?: string | null
}

/**
 * Calendar day of an event as `YYYY-MM-DD` in the server's time zone (the
 * timestamps come with its offset). This is the day the server matches the
 * `created` date against, whatever the time zone of the browser.
 */
export function eventDayKey(event: Pick<StudiumEvent, 'start'>): string {
  return event.start.slice(0, 10)
}

/** `key` moved by `days`, unchanged if it is no valid date. */
export function shiftDayKey(key: string, days: number): string {
  const date = parseDateKey(key)
  return date ? toDateKey(addDays(date, days)) : key
}

/** Number of days between two `YYYY-MM-DD` keys (absolute). */
export function dayDistance(a: string, b: string): number {
  const utc = (key: string) => {
    const [year, month, day] = key.slice(0, 10).split('-').map(Number)
    return Date.UTC(year, month - 1, day)
  }
  return Math.abs(utc(a) - utc(b)) / 86400000
}

/**
 * Whether setting the document's date can assign it to events of this series:
 * assigned by date, its type chosen and, if note tags are set, one of them.
 */
export function isNoteOfSeries(
  series: StudiumSeries | undefined,
  doc: StudiumCandidateDocument
): boolean {
  if (!series || series.assign_by === 'title') return false
  if (doc.document_type === null || doc.document_type === undefined) {
    return false
  }
  if (!series.note_document_types?.includes(doc.document_type)) return false
  const tags = series.note_tags ?? []
  return !tags.length || tags.some((tag) => doc.tags?.includes(tag))
}

function byId(series: StudiumSeries[]): Map<number, StudiumSeries> {
  return new Map(series.map((s) => [s.id, s]))
}

/**
 * Events whose day the document's date could be set to, nearest first: only
 * series that take the document as a note, not cancelled, within the window
 * and on another day than the current date. One event per day, since the
 * action only sets the day (see `hasSeveralNoteEvents`).
 */
export function dateCandidates(
  events: StudiumEvent[],
  series: StudiumSeries[],
  doc: StudiumCandidateDocument,
  limit = DATE_CANDIDATE_LIMIT
): StudiumEvent[] {
  const created = (doc.created ?? '').slice(0, 10)
  if (!parseDateKey(created)) return []
  const map = byId(series)
  const days = new Set<string>()
  return events
    .filter((event) => {
      if (event.cancelled || !event.series) return false
      if (!isNoteOfSeries(map.get(event.series.id), doc)) return false
      const distance = dayDistance(eventDayKey(event), created)
      return distance > 0 && distance <= DATE_CANDIDATE_WINDOW_DAYS
    })
    .sort(
      (a, b) =>
        dayDistance(eventDayKey(a), created) -
          dayDistance(eventDayKey(b), created) ||
        Date.parse(a.start) - Date.parse(b.start) ||
        a.id - b.id
    )
    .filter((event) => {
      const day = eventDayKey(event)
      if (days.has(day)) return false
      days.add(day)
      return true
    })
    .slice(0, limit)
}

/**
 * The server cannot decide by date alone: more than one event (cancelled ones
 * included) of series that take the document as a note on that day.
 */
export function hasSeveralNoteEvents(
  events: StudiumEvent[],
  series: StudiumSeries[],
  doc: StudiumCandidateDocument,
  day: string
): boolean {
  const map = byId(series)
  return (
    events.filter(
      (event) =>
        eventDayKey(event) === day &&
        isNoteOfSeries((event.series ? map.get(event.series.id) : undefined), doc)
    ).length > 1
  )
}

/**
 * Events on the document's day (`ambiguous`): the series that take it as a
 * note first, then by time.
 */
export function dayCandidates(
  events: StudiumEvent[],
  series: StudiumSeries[],
  doc: StudiumCandidateDocument
): StudiumEvent[] {
  const created = (doc.created ?? '').slice(0, 10)
  const map = byId(series)
  const rank = (event: StudiumEvent) =>
    isNoteOfSeries((event.series ? map.get(event.series.id) : undefined), doc) ? 0 : 1
  return events
    .filter((event) => !!event.series && eventDayKey(event) === created)
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        Date.parse(a.start) - Date.parse(b.start) ||
        a.id - b.id
    )
}

/** Another document already counts as the note of the event. */
export function hasOtherNote(event: StudiumEvent, documentId: number): boolean {
  return event.documents.some((d) => d.is_note && d.id !== documentId)
}

/** `Mo 17.11.` of the event's day. */
export function eventDayLabel(event: Pick<StudiumEvent, 'start'>): string {
  const date = parseDateKey(eventDayKey(event))
  return date ? formatWeekdayDayMonth(date) : ''
}

/** `Datum auf Mo 17.11. setzen · E1 · VL 10` */
export function dateActionLabel(event: StudiumEvent): string {
  return `Datum auf ${eventDayLabel(event)} setzen · ${eventTitle(event)}`
}
