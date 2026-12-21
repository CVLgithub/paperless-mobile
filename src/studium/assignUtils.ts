// Port of paperless-ngx/src-ui/src/app/components/studium/studium-assign/studium-assign-utils.ts (Angular-free).
import type { StudiumAssignmentSource, StudiumEvent } from './types'
import {
  eventDate,
  eventTitle,
  formatWeekdayDate,
  seriesShort,
} from './utils'

export interface StudiumEventGroup {
  key: string
  title: string
  events: StudiumEvent[]
}

/** Key and title of the last group: one-off events without a series. */
export const ONE_OFF_GROUP_KEY = 'one-off'
export const ONE_OFF_GROUP_TITLE = 'Einmalige Termine'

function sortByStart(events: StudiumEvent[]): void {
  events.sort(
    (a, b) =>
      new Date(a.start).getTime() - new Date(b.start).getTime() || a.id - b.id
  )
}

/**
 * Groups events by series (module, then code), each group by start. Events
 * without a series (one-off entries) land in a last group "Einmalige Termine".
 */
export function groupEventsBySeries(
  events: StudiumEvent[]
): StudiumEventGroup[] {
  const groups = new Map<string, StudiumEventGroup>()
  const oneOff: StudiumEvent[] = []
  for (const event of events) {
    if (!event.series) {
      oneOff.push(event)
      continue
    }
    const key = String(event.series.id)
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        title: `${event.series.correspondent_name} · ${seriesShort(event.series)} – ${event.series.name}`,
        events: [],
      }
      groups.set(key, group)
    }
    group.events.push(event)
  }
  for (const group of groups.values()) sortByStart(group.events)
  const kindOf = (group: StudiumEventGroup) =>
    KIND_ORDER.indexOf(group.events[0]?.series?.kind ?? 'other')
  const result = Array.from(groups.values()).sort(
    (a, b) => kindOf(a) - kindOf(b) || a.title.localeCompare(b.title, 'de')
  )
  if (oneOff.length) {
    sortByStart(oneOff)
    result.push({
      key: ONE_OFF_GROUP_KEY,
      title: ONE_OFF_GROUP_TITLE,
      events: oneOff,
    })
  }
  return result
}

/** Lectures first: they are what most documents get assigned to. */
const KIND_ORDER = ['lecture', 'central_exercise', 'tutorial', 'exam', 'other']

/** Case insensitive match on label, summary and the formatted date. */
export function filterEvents(
  events: StudiumEvent[],
  query: string
): StudiumEvent[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return events
  return events.filter((event) => {
    const haystack = [
      eventTitle(event),
      event.summary,
      formatWeekdayDate(eventDate(event)),
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(needle)
  })
}

/**
 * The event whose day is closest to the given ISO date (`YYYY-MM-DD`), used
 * to scroll "around the document date". `null` without a usable date.
 */
export function closestEvent(
  events: StudiumEvent[],
  isoDate: string | null | undefined
): StudiumEvent | null {
  if (!events.length || !isoDate) return null
  const target = new Date(`${isoDate.slice(0, 10)}T12:00:00`).getTime()
  if (!Number.isFinite(target)) return null
  let best: StudiumEvent | null = null
  let bestDistance = Infinity
  for (const event of events) {
    const distance = Math.abs(new Date(event.start).getTime() - target)
    if (distance < bestDistance) {
      best = event
      bestDistance = distance
    }
  }
  return best
}

/**
 * `true` if "no assignment" is already the current state: a manual assignment
 * without an event. Documents without an assignment (or with a problem) are
 * not in that state, "Ohne Termin lassen" is a valid choice for them.
 */
export function isCurrentlyUnassigned(
  currentEventId: number | null | undefined,
  currentSource: StudiumAssignmentSource | null | undefined
): boolean {
  return currentEventId === null && currentSource === 'manual'
}

/**
 * Whether the picked option can be confirmed. `selected`: `undefined` =
 * nothing chosen, `null` = "no assignment", otherwise an event id.
 */
export function canConfirmAssignment(
  selected: number | null | undefined,
  currentEventId: number | null | undefined,
  currentSource: StudiumAssignmentSource | null | undefined
): boolean {
  if (selected === undefined) return false
  if (selected === null) {
    return !isCurrentlyUnassigned(currentEventId, currentSource)
  }
  return selected !== currentEventId
}
