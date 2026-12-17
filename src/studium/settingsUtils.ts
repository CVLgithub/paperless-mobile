// Port of paperless-ngx/src-ui/src/app/components/studium/studium-settings/studium-settings-utils.ts (Angular-free).
import type {
  StudiumSeries,
  StudiumSeriesPayload,
  StudiumSeriesRule,
} from './types'

export const WEEKDAYS_LONG = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
]

/** Form model of a series rule: strings only, empty = not set. */
export interface RuleFormValue {
  summary: string
  weekday: string
  start_time: string
}

/** Form model of a series. */
export interface SeriesFormValue {
  correspondent: number | null
  /** abbreviation for labels (`VL`) */
  short_name: string
  name: string
  /** title codes, comma separated; the first is the main code (`VL, S`) */
  title_codes: string
  note_document_types: number[]
  note_tags: number[]
  color: string
  order: number
  requires_document: boolean
  start_number: 0 | 1
  /** '' = open */
  default_attendance: '' | 'present' | 'absent'
  note_implies_present: boolean
  assign_by: 'note' | 'title'
  rules: RuleFormValue[]
}

/** `"VL 01, VL 02, …"`: how the first numbers of a series will look. */
export function numberPreview(code: string, startNumber: number): string {
  const label = (code || '').trim() || 'VL'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${label} ${pad(startNumber)}, ${label} ${pad(startNumber + 1)}, …`
}

export function emptyRule(): RuleFormValue {
  return { summary: '', weekday: '', start_time: '' }
}

export function emptySeries(): SeriesFormValue {
  return {
    correspondent: null,
    short_name: '',
    name: '',
    title_codes: '',
    note_document_types: [],
    note_tags: [],
    color: '',
    order: 0,
    requires_document: true,
    start_number: 1,
    default_attendance: '',
    note_implies_present: true,
    assign_by: 'note',
    rules: [],
  }
}

export function ruleToForm(rule: StudiumSeriesRule): RuleFormValue {
  return {
    summary: rule.summary,
    weekday: rule.weekday === null ? '' : String(rule.weekday),
    start_time: rule.start_time ? rule.start_time.slice(0, 5) : '',
  }
}

export function seriesToForm(series: StudiumSeries): SeriesFormValue {
  return {
    correspondent: series.correspondent,
    short_name: series.short_name ?? '',
    name: series.name,
    title_codes: [series.code, ...(series.title_codes ?? [])]
      .filter((c) => !!c)
      .join(', '),
    note_document_types: [...(series.note_document_types ?? [])],
    note_tags: [...(series.note_tags ?? [])],
    color: series.color ?? '',
    order: series.order ?? 0,
    requires_document: series.requires_document ?? true,
    start_number: series.start_number === 0 ? 0 : 1,
    default_attendance: series.default_attendance ?? '',
    note_implies_present: series.note_implies_present ?? true,
    assign_by: series.assign_by === 'title' ? 'title' : 'note',
    rules: (series.rules ?? []).map(ruleToForm),
  }
}

/** `"S, s ,VL"` -> `["S", "VL"]` (trimmed, no empty values, no duplicates). */
export function parseTitleCodes(text: string): string[] {
  const codes: string[] = []
  for (const part of (text ?? '').split(/[,\s;]+/)) {
    const code = part.trim()
    if (code && !codes.some((c) => c.toLowerCase() === code.toLowerCase())) {
      codes.push(code)
    }
  }
  return codes
}

export function formToRule(rule: RuleFormValue): StudiumSeriesRule {
  const weekday = rule.weekday === '' ? null : Number(rule.weekday)
  return {
    summary: rule.summary.trim(),
    weekday: weekday !== null && Number.isFinite(weekday) ? weekday : null,
    start_time: rule.start_time ? rule.start_time : null,
  }
}

export function formToPayload(form: SeriesFormValue): StudiumSeriesPayload {
  const codes = parseTitleCodes(form.title_codes)
  return {
    correspondent: form.correspondent as number,
    short_name: form.short_name.trim(),
    code: codes[0] ?? '',
    name: form.name.trim(),
    title_codes: codes.slice(1),
    note_document_types: [...form.note_document_types],
    note_tags: [...form.note_tags],
    color: form.color,
    order: Number(form.order) || 0,
    requires_document: form.requires_document !== false,
    start_number: form.start_number === 0 ? 0 : 1,
    default_attendance: form.default_attendance || null,
    note_implies_present: form.note_implies_present !== false,
    assign_by: form.assign_by === 'title' ? 'title' : 'note',
    rules: form.rules.map(formToRule).filter((rule) => rule.summary !== ''),
  }
}

/** Short German description of a rule's weekday/time restriction. */
export function describeRuleSlot(rule: {
  weekday: number | null
  start_time: string | null
}): string {
  const parts: string[] = []
  if (rule.weekday !== null && rule.weekday !== undefined) {
    parts.push(WEEKDAYS_LONG[rule.weekday] ?? '')
  }
  if (rule.start_time) parts.push(`${rule.start_time.slice(0, 5)} Uhr`)
  return parts.length ? parts.join(', ') : 'jeder Termin'
}

/** Readable message of a DRF error response (field errors or detail). */
export function extractErrorMessage(error: any): string {
  // Angular's HttpErrorResponse has `error`, PaperlessApiError has `body`
  const body = error?.error ?? error?.body
  if (!body) return 'Speichern fehlgeschlagen.'
  if (typeof body === 'string')
    return body.length < 300 ? body : 'Speichern fehlgeschlagen.'
  const messages: string[] = []
  const collect = (value: any, prefix = '') => {
    if (Array.isArray(value)) {
      value.forEach((v) => collect(v, prefix))
    } else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        collect(
          inner,
          key === 'detail' || key === 'non_field_errors' ? prefix : key
        )
      }
    } else if (value) {
      messages.push(prefix ? `${prefix}: ${value}` : `${value}`)
    }
  }
  collect(body)
  return messages.length ? messages.join(' ') : 'Speichern fehlgeschlagen.'
}

// ---------------------------------------------------------------------------
// Calendar names and slots (the rule picker)
// ---------------------------------------------------------------------------

export const WEEKDAYS_SHORT_DE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

/** One weekday/start time combination of an iCal name. */
export interface CalendarSlot {
  /** 0 = Monday */
  weekday: number
  /** `HH:MM`, `null` = all-day entry */
  time: string | null
  count: number
  /** series the events of this slot belong to right now */
  seriesIds: number[]
}

/** An iCal name (summary) with the slots it occurs at. */
export interface CalendarName {
  summary: string
  count: number
  slots: CalendarSlot[]
  allDay: boolean
}

/**
 * Weekday and start time of an event in the server's local time: taken from
 * the ISO string itself (it carries the server offset), so a browser in
 * another time zone sees the same slot the rules are matched against.
 */
export function eventSlot(event: { start: string; all_day?: boolean }): {
  weekday: number
  time: string | null
} {
  const [y, m, d] = event.start.slice(0, 10).split('-').map(Number)
  const weekday = (new Date(y, m - 1, d).getDay() + 6) % 7
  return { weekday, time: event.all_day ? null : event.start.slice(11, 16) }
}

/** The iCal names of the feed with their slots (sorted by name, slots by weekday and time). */
export function calendarNames(
  events: {
    summary: string
    start: string
    all_day?: boolean
    series: { id: number } | null
  }[]
): CalendarName[] {
  const names = new Map<string, Map<string, CalendarSlot>>()
  for (const event of events) {
    const { weekday, time } = eventSlot(event)
    let slots = names.get(event.summary)
    if (!slots) {
      slots = new Map()
      names.set(event.summary, slots)
    }
    const key = `${weekday}|${time ?? ''}`
    let slot = slots.get(key)
    if (!slot) {
      slot = { weekday, time, count: 0, seriesIds: [] }
      slots.set(key, slot)
    }
    slot.count++
    if (event.series && !slot.seriesIds.includes(event.series.id)) {
      slot.seriesIds.push(event.series.id)
    }
  }
  return Array.from(names, ([summary, slots]) => {
    const list = Array.from(slots.values()).sort(
      (a, b) =>
        a.weekday - b.weekday || (a.time ?? '').localeCompare(b.time ?? '')
    )
    return {
      summary,
      count: list.reduce((sum, s) => sum + s.count, 0),
      slots: list,
      allDay: list.every((s) => s.time === null),
    }
  }).sort((a, b) => a.summary.localeCompare(b.summary, 'de'))
}

/** `"Mo 14:00"`, `"Do ganztägig"` */
export function slotLabel(slot: {
  weekday: number
  time: string | null
}): string {
  return `${WEEKDAYS_SHORT_DE[slot.weekday] ?? '?'} ${slot.time ?? 'ganztägig'}`
}

function isNameRule(rule: RuleFormValue, summary: string): boolean {
  return (
    rule.summary === summary && rule.weekday === '' && rule.start_time === ''
  )
}

function isSlotRule(
  rule: RuleFormValue,
  summary: string,
  slot: { weekday: number; time: string | null }
): boolean {
  return (
    rule.summary === summary &&
    rule.weekday === String(slot.weekday) &&
    rule.start_time === (slot.time ?? '')
  )
}

function slotRule(
  summary: string,
  slot: { weekday: number; time: string | null }
): RuleFormValue {
  return {
    summary,
    weekday: String(slot.weekday),
    start_time: slot.time ?? '',
  }
}

/** The whole name belongs to the series (every weekday and time). */
export function hasWholeName(rules: RuleFormValue[], summary: string): boolean {
  return rules.some((r) => isNameRule(r, summary))
}

/** The slot belongs to the series (by its own rule or the whole name). */
export function hasSlot(
  rules: RuleFormValue[],
  summary: string,
  slot: { weekday: number; time: string | null }
): boolean {
  return (
    hasWholeName(rules, summary) ||
    rules.some((r) => isSlotRule(r, summary, slot))
  )
}

/** The series uses the name at all. */
export function usesName(rules: RuleFormValue[], summary: string): boolean {
  return rules.some((r) => r.summary === summary)
}

/** Takes the whole name (dropping its single slot rules) or gives it up completely. */
export function toggleWholeName(
  rules: RuleFormValue[],
  summary: string
): RuleFormValue[] {
  const others = rules.filter((r) => r.summary !== summary)
  return usesName(rules, summary)
    ? others
    : [...others, { summary, weekday: '', start_time: '' }]
}

/**
 * Switches one slot. If the whole name was taken, it is split into the other
 * slots of the name, so only the clicked one is left out.
 */
export function toggleSlot(
  rules: RuleFormValue[],
  name: CalendarName,
  slot: CalendarSlot
): RuleFormValue[] {
  const summary = name.summary
  if (hasWholeName(rules, summary)) {
    return [
      ...rules.filter((r) => r.summary !== summary),
      ...name.slots.filter((s) => s !== slot).map((s) => slotRule(summary, s)),
    ]
  }
  if (rules.some((r) => isSlotRule(r, summary, slot))) {
    return rules.filter((r) => !isSlotRule(r, summary, slot))
  }
  return [...rules, slotRule(summary, slot)]
}

/**
 * Rules that match no slot of the feed (other restriction, name no longer in
 * the calendar): shown separately so they can be removed.
 */
export function extraRules(
  rules: RuleFormValue[],
  names: CalendarName[]
): RuleFormValue[] {
  return rules.filter((rule) => {
    if (rule.weekday === '' && rule.start_time === '') {
      return !names.some((n) => n.summary === rule.summary)
    }
    const name = names.find((n) => n.summary === rule.summary)
    return !name?.slots.some((s) => isSlotRule(rule, rule.summary, s))
  })
}

/** `"Mo, 14:00"`-like description of a rule outside the known slots. */
export function describeFormRule(rule: RuleFormValue): string {
  const parts: string[] = []
  if (rule.weekday !== '') parts.push(WEEKDAYS_SHORT_DE[+rule.weekday] ?? '?')
  if (rule.start_time) parts.push(rule.start_time)
  return parts.length ? parts.join(' ') : 'alle Zeiten'
}

/** `"M1-VL01"`: the label of the first event as titles use it. */
export function firstLabel(
  moduleName: string,
  code: string,
  startNumber: number
): string {
  const prefix = moduleName ? `${moduleName}-` : ''
  return `${prefix}${(code || '').trim() || '…'}${String(startNumber).padStart(2, '0')}`
}

/**
 * Guesses the module of an iCal name from a module name standing alone in it
 * (`"M1-Kurztest"`, `"Mathe Tutorium (M1)"`), `null` if none or several fit.
 */
export function guessModule<T extends { id?: number; name?: string }>(
  summary: string,
  modules: T[]
): T | null {
  const hits = modules.filter((m) => {
    const name = (m.name ?? '').trim()
    if (!name) return false
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(
      `(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`,
      'u'
    ).test(summary)
  })
  return hits.length === 1 ? hits[0] : null
}

/** A new series for an iCal name without a series, with sensible defaults. */
export function seriesFromCalendarName<
  T extends { id?: number; name?: string },
>(name: CalendarName, modules: T[]): SeriesFormValue {
  const form = emptySeries()
  const module = guessModule(name.summary, modules)
  form.correspondent = module?.id ?? null
  // "M1-Übungsblatt" -> "Übungsblatt"
  let rest = name.summary
  if (module?.name) {
    rest = rest
      .replace(module.name, '')
      .replace(/^[\s\-–:·()]+|[\s\-–:·()]+$/g, '')
  }
  form.name = rest.length <= 40 ? rest : ''
  form.rules = [{ summary: name.summary, weekday: '', start_time: '' }]
  if (name.allDay) {
    // sheets, tests: numbered in their titles, no attendance
    form.assign_by = 'title'
  }
  return form
}
