/**
 * Port of paperless-ngx/src-ui/src/app/data/studium.ts (unchanged contract).
 * Types for the Studium feature (REST API under `/api/studium/`).
 * See docs/studienplaner-spec.md, section 7, for the contract.
 */

/** Internal and unused by the UI apart from ordering lists. */
export type StudiumSeriesKind =
  'lecture' | 'tutorial' | 'central_exercise' | 'exam' | 'other'

export type StudiumAttendance = 'present' | 'absent' | 'excused' | 'made_up'

export type StudiumAttendanceSource = 'manual' | 'auto'

/**
 * `neutral`: one-off entry without a series (exam, study session ...): shown
 * without a number, never a gap, no automatic attendance.
 * `done`: past, no note, but marked as done by hand (no document expected).
 * `optional`: past, no note, the series does not require a document.
 * Neither of the two is ever a gap.
 */
export type StudiumEventStatus =
  | 'upcoming'
  | 'documented'
  | 'gap'
  | 'cancelled'
  | 'neutral'
  | 'done'
  | 'optional'
  | 'pending'

export type StudiumProblemType = 'no_event' | 'ambiguous' | 'event_removed'

export type StudiumHint = 'date_mismatch' | 'duplicate' | 'title_number'

/**
 * `hints` are always computed; the ones in `dismissed_hints` (a subset, level
 * 2 servers only) are not shown, see `activeHints()`.
 */
export interface StudiumHinted {
  hints: StudiumHint[]
  dismissed_hints?: StudiumHint[]
}

/**
 * `metadata`: automatic (correspondent, document type, tags, created date),
 * `title`: automatic via the number in the title (several events that day),
 * `manual`: set by hand.
 */
export type StudiumAssignmentSource = 'title' | 'manual' | 'metadata'

export interface StudiumSeriesRef {
  id: number
  /** abbreviation for labels (`VL`), empty = use `code` or `name` */
  short_name: string
  /** title code (`VL` in `MOD-VL03`), empty = titles are not read */
  code: string
  name: string
  kind: StudiumSeriesKind
  /** Hex colour, empty = derive from the module */
  color: string
  correspondent: number
  correspondent_name: string
}

export interface StudiumEventDocument extends StudiumHinted {
  id: number
  title: string
  document_type: number | null
  /** ISO date (YYYY-MM-DD) */
  created: string
  is_note: boolean
  part: string
}

export interface StudiumEvent {
  id: number
  series: StudiumSeriesRef | null
  number: number | null
  /** `null` for events without a series (one-off entries, status `neutral`) */
  label: string | null
  summary: string
  /** ISO 8601, timezone aware */
  start: string
  end: string
  location: string
  /** all-day entry (sheet, test): no time, no attendance */
  all_day?: boolean
  frozen: boolean
  cancelled: boolean
  lecture_free: boolean
  status: StudiumEventStatus
  /** gap marked as done by hand (independent of the attendance) */
  done: boolean
  /** manually set attendance, null = not set */
  attendance: StudiumAttendance | null
  effective_attendance: StudiumAttendance | null
  attendance_source: StudiumAttendanceSource | null
  documents: StudiumEventDocument[]
  /**
   * Duplicate of another event of the series (same start). Only delivered
   * with `include_lecture_free`, default `false`.
   */
  duplicate?: boolean
  /**
   * Added to the calendar after later events of the series were numbered:
   * no number until it is inserted or appended (`index_action`).
   */
  index_pending?: boolean
}

export interface StudiumSeriesRule {
  id?: number
  summary: string
  /** 0 = Monday ... 6 = Sunday, null = any */
  weekday: number | null
  /** HH:MM or HH:MM:SS local time, null = any */
  start_time: string | null
}

export interface StudiumSeries {
  id: number
  correspondent: number
  correspondent_name?: string
  /** abbreviation for labels (`VL`), empty = use `code` or `name` */
  short_name: string
  /** main title code (`VL` in `MOD-VL03`), empty = titles are not read */
  code: string
  /** further title codes of the same events (`S` for scripts) */
  title_codes: string[]
  name: string
  kind: StudiumSeriesKind
  note_document_types: number[]
  /** optional: a note needs at least one of these tags (tag ids) */
  note_tags: number[]
  color: string
  order: number
  rules: StudiumSeriesRule[]
  /**
   * `false`: events of this series never count as a gap (status `optional`
   * instead). Default `true`.
   */
  requires_document: boolean
  /** number shown for the first event: 0 or 1 */
  start_number: 0 | 1
  /** attendance of past events without a manual value, `null` = open */
  default_attendance: 'present' | 'absent' | null
  /** an assigned note sets the attendance to present */
  note_implies_present: boolean
  /**
   * `note`: notes (type/tags) on the event's day;
   * `title`: any document of the module with the series code and number in its title
   */
  assign_by: 'note' | 'title'
}

/**
 * Write payload for a series (`correspondent_name` is read only, `kind` is
 * not set by the UI).
 */
export type StudiumSeriesPayload = Omit<
  StudiumSeries,
  'id' | 'correspondent_name' | 'kind'
>

export interface StudiumLectureFreePeriod {
  id: number
  /** ISO date, inclusive */
  start_date: string
  /** ISO date, inclusive */
  end_date: string
  label: string
}

export type StudiumLectureFreePeriodPayload = Omit<
  StudiumLectureFreePeriod,
  'id'
>

export interface StudiumUnassignedDocument {
  id: number
  title: string
  created: string
  correspondent: number | null
  correspondent_name: string | null
  document_type: number | null
  problem: StudiumProblemType | null
}

export interface StudiumCalendarResponse {
  events: StudiumEvent[]
  unassigned_documents: StudiumUnassignedDocument[]
}

export interface StudiumEventQuery {
  /** ISO date */
  start?: string
  /** ISO date */
  end?: string
  correspondent?: number
  series?: number
  status?: StudiumEventStatus
  /** effective attendance, `open` = not set */
  attendance?: StudiumAttendance | 'open'
  include_lecture_free?: boolean
  unmapped?: boolean
  /** only events waiting for their number */
  pending?: boolean
}

export interface StudiumEventPatch {
  cancelled?: boolean
  /** mark a past event without a note as done (`true`) or undo it */
  done?: boolean
  /** null clears the manual value */
  attendance?: StudiumAttendance | null
  /** for `index_pending` events: take the chronological place or the next number */
  index_action?: 'insert' | 'append'
}

/** One entry of `GET assignments/?documents=...` */
export interface StudiumAssignmentBadge extends StudiumHinted {
  document: number
  event: number | null
  label: string | null
  number: number | null
  series_code: string | null
  problem: StudiumProblemType | null
  source: StudiumAssignmentSource | null
}

export interface StudiumDocumentAssignment extends StudiumHinted {
  document: number
  event: StudiumEvent | null
  source: StudiumAssignmentSource | null
  part: string
  problem: StudiumProblemType | null
  candidates_url?: string
  /** only returned by PUT and `rename/`: the current document title */
  title?: string
}

export interface StudiumAssignmentPreview {
  proposed_title: string | null
}

export interface StudiumDocumentSummary {
  id: number
  title: string
  created: string
  correspondent_name: string | null
  document_type: number | null
}

export interface StudiumProblemItem extends StudiumHinted {
  document: StudiumDocumentSummary
  problem: StudiumProblemType | null
  event: StudiumEvent | null
  /** where the assignment comes from, if the API delivers it */
  source?: StudiumAssignmentSource | null
}

/** An event in the preview of a configuration change. */
export interface StudiumPreviewEvent {
  event: number
  /** ISO 8601 with the server's offset */
  start: string
  /** `null`: it had no number */
  old_label: string | null
  /** `null`: it loses its number */
  new_label: string | null
}

/**
 * `?dry_run=1` on writes of series and lecture free periods: what the change
 * would do. The lists are cut at 50 entries, `*_count` are the totals.
 */
export interface StudiumPreview {
  renumbered: StudiumPreviewEvent[]
  renumbered_count: number
  unnumbered: StudiumPreviewEvent[]
  unnumbered_count: number
  /** events that wait for their number only since the change */
  pending: StudiumPreviewEvent[]
  pending_count: number
  /** titles that no longer fit afterwards */
  title_outdated: number
}

/** One entry of `GET assignments/manual/` (level 2). */
export interface StudiumManualAssignment extends StudiumHinted {
  document: StudiumDocumentSummary
  event: StudiumEvent | null
  problem: StudiumProblemType | null
  /**
   * What going back to automatic would give; `event_id` and `problem` both
   * `null`: no assignment at all.
   */
  automatic: {
    event_id: number | null
    label: string | null
    problem: 'no_event' | 'ambiguous' | null
  }
  /** going back to automatic keeps the event, without a problem either way */
  same: boolean
}

export interface StudiumUnmappedEvent {
  summary: string
  weekday: number | null
  start_time: string | null
  count: number
}

export interface StudiumSyncState {
  last_attempt: string | null
  last_success: string | null
  last_error: string
  event_count: number
  unmapped: StudiumUnmappedEvent[]
  enabled: boolean
}

export const STUDIUM_ATTENDANCE_LABELS: Record<StudiumAttendance, string> = {
  present: 'Anwesend',
  absent: 'Abwesend',
  excused: 'Entschuldigt',
  made_up: 'Nachgeholt',
}

export const STUDIUM_STATUS_LABELS: Record<StudiumEventStatus, string> = {
  upcoming: 'Bevorstehend',
  documented: 'Dokumentiert',
  gap: 'Lücke',
  cancelled: 'Ausgefallen',
  neutral: 'Einmaliger Termin',
  done: 'Erledigt (ohne Dokument)',
  optional: 'Kein Dokument nötig',
  pending: 'Nummer offen',
}

/** Where an assignment comes from (document detail). */
export const STUDIUM_SOURCE_LABELS: Record<StudiumAssignmentSource, string> = {
  metadata: 'automatisch (Korrespondent, Typ, Datum)',
  title: 'automatisch über Titel-Nummer',
  manual: 'manuell zugeordnet',
}

export const STUDIUM_PROBLEM_TEXTS: Record<StudiumProblemType, string> = {
  no_event:
    'Mitschrift ohne Termin an ihrem Tag – Erstelldatum prüfen oder Termin manuell wählen.',
  ambiguous:
    'Mehrere Termine am selben Tag – die Titel-Nummer passt zu keinem, bitte Termin wählen.',
  event_removed: 'Der zugeordnete Termin ist nicht mehr im Kalender vorhanden.',
}

/** Short form of a hint for chips (the full sentence is the tooltip). */
export const STUDIUM_HINT_SHORT: Record<StudiumHint, string> = {
  date_mismatch: 'Datum weicht ab',
  duplicate: 'doppelt',
  title_number: 'Titel-Nr. veraltet',
}

export const STUDIUM_HINT_TEXTS: Record<StudiumHint, string> = {
  date_mismatch: 'Das Dokumentdatum weicht vom Termintag ab.',
  duplicate:
    'Ein weiteres Dokument mit gleicher Rolle hängt am selben Termin (ohne Teil-Suffix).',
  title_number:
    'Die Nummer im Titel passt nicht mehr zur Nummer des Termins (z. B. nach einem nachgetragenen Termin).',
}

/** `GET meta/` (level 2 servers). */
export interface StudiumMeta {
  api_level: number
}

/** Answer of a configuration write with `?dry_run=1`. */
export interface StudiumPreviewResponse {
  preview?: StudiumPreview
}
