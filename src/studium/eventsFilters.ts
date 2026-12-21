/**
 * Filters of the "Termine" page and their representation in the URL.
 * Port of studium-events-filters.ts; Angular's ParamMap/Params are replaced
 * by the minimal shapes below (expo-router search params fit them via
 * `paramMapFrom()`).
 */
import type { StudiumAttendance, StudiumEventStatus } from './types'
import { parseDateKey, toDateKey } from './utils'

/** What the filters read from a URL (like Angular's ParamMap). */
export interface ParamMap {
  get(name: string): string | null
}

/** URL parameters to write. */
export type Params = Record<string, string | number>

/** ParamMap over a plain record (e.g. `useLocalSearchParams()`). */
export function paramMapFrom(
  record: Record<string, string | string[] | undefined | null>
): ParamMap {
  return {
    get(name: string): string | null {
      const value = record[name]
      if (value === undefined || value === null) return null
      return Array.isArray(value) ? (value[0] ?? null) : value
    },
  }
}

export type AttendanceFilter = '' | StudiumAttendance | 'open'
export type EventSort = 'asc' | 'desc'

export const STATUS_OPTIONS: StudiumEventStatus[] = [
  'upcoming',
  'documented',
  'gap',
  'cancelled',
  'neutral',
  'done',
  'optional',
  'pending',
]

const ATTENDANCE_VALUES: AttendanceFilter[] = [
  'open',
  'present',
  'absent',
  'excused',
  'made_up',
]

export interface StudiumEventFilterState {
  correspondent: number | null
  series: number | null
  /** empty = every status */
  statuses: ReadonlySet<StudiumEventStatus>
  attendance: AttendanceFilter
  /** `YYYY-MM-DD`, empty = open end */
  from: string
  to: string
  onlyPast: boolean
  showUnmapped: boolean
  sort: EventSort
}

export type QuickFilterId =
  'all' | 'gaps' | 'absent' | 'attendance_open' | 'upcoming'

export interface QuickFilter {
  id: QuickFilterId
  label: string
  statuses: StudiumEventStatus[]
  attendance: AttendanceFilter
}

export const QUICK_FILTERS: QuickFilter[] = [
  { id: 'all', label: 'Alle', statuses: [], attendance: '' },
  { id: 'gaps', label: 'Lücken', statuses: ['gap'], attendance: '' },
  { id: 'absent', label: 'Abwesend', statuses: [], attendance: 'absent' },
  {
    id: 'attendance_open',
    label: 'Anwesenheit offen',
    // past events that took place, like "offen" on the tiles
    statuses: ['documented', 'gap', 'done', 'optional', 'pending'],
    attendance: 'open',
  },
  {
    id: 'upcoming',
    label: 'Bevorstehend',
    statuses: ['upcoming'],
    attendance: '',
  },
]

/** The chip that describes the current filters, `null` if none does. */
export function activeQuickFilter(
  statuses: ReadonlySet<StudiumEventStatus>,
  attendance: AttendanceFilter,
  onlyPast: boolean
): QuickFilterId | null {
  if (onlyPast) return null
  const match = QUICK_FILTERS.find(
    (filter) =>
      filter.attendance === attendance &&
      filter.statuses.length === statuses.size &&
      filter.statuses.every((status) => statuses.has(status))
  )
  return match?.id ?? null
}

/** Default period: the last six months up to two weeks ahead (past events matter most). */
export function defaultPeriod(today = new Date()): {
  from: string
  to: string
} {
  return {
    from: toDateKey(
      new Date(today.getFullYear(), today.getMonth() - 6, today.getDate())
    ),
    to: toDateKey(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() + 14)
    ),
  }
}

function idParam(params: ParamMap, name: string): number | null {
  const value = Number(params.get(name))
  return Number.isInteger(value) && value > 0 ? value : null
}

/** Missing or invalid: the default. Present but empty: open end. */
function dateParam(params: ParamMap, name: string, fallback: string): string {
  const value = params.get(name)
  if (value === '') return ''
  return value !== null && parseDateKey(value) ? value : fallback
}

export function filtersFromParams(
  params: ParamMap,
  period = defaultPeriod()
): StudiumEventFilterState {
  const statuses = (params.get('status') ?? '')
    .split(',')
    .filter((s): s is StudiumEventStatus =>
      STATUS_OPTIONS.includes(s as StudiumEventStatus)
    )
  const attendance = params.get('attendance') as AttendanceFilter
  return {
    correspondent: idParam(params, 'correspondent'),
    series: idParam(params, 'series'),
    statuses: new Set(statuses),
    attendance: ATTENDANCE_VALUES.includes(attendance) ? attendance : '',
    from: dateParam(params, 'from', period.from),
    to: dateParam(params, 'to', period.to),
    onlyPast: params.get('past') === '1',
    showUnmapped: params.get('unmapped') === '1',
    sort: params.get('sort') === 'asc' ? 'asc' : 'desc',
  }
}

/** Only what differs from the defaults. */
export function filtersToParams(
  filters: StudiumEventFilterState,
  period = defaultPeriod()
): Params {
  const params: Params = {}
  if (filters.correspondent !== null) {
    params.correspondent = filters.correspondent
  }
  if (filters.series !== null) params.series = filters.series
  if (filters.statuses.size) {
    params.status = STATUS_OPTIONS.filter((s) => filters.statuses.has(s)).join(
      ','
    )
  }
  if (filters.attendance) params.attendance = filters.attendance
  if (filters.from !== period.from) params.from = filters.from
  if (filters.to !== period.to) params.to = filters.to
  if (filters.onlyPast) params.past = 1
  if (filters.showUnmapped) params.unmapped = 1
  if (filters.sort === 'asc') params.sort = 'asc'
  return params
}
