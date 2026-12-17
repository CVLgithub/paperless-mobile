/**
 * Pure helpers of the Studium screens (no react-native imports: tested with
 * `node --test`). Ports of the small functions inside the web components
 * (studium-events, studium-preview-dialog, studium-bulk-*, studium-date).
 */
import type {
  StudiumAttendance,
  StudiumDocumentAssignment,
  StudiumEvent,
  StudiumEventStatus,
  StudiumPreview,
  StudiumPreviewEvent,
} from '../../studium/types';
import type { AttendanceFilter, EventSort } from '../../studium/eventsFilters';
import { eventDayLabel } from '../../studium/candidates';
import { STUDIUM_ATTENDANCE_LABELS } from '../../studium/types';
import {
  eventDate,
  eventTitle,
  formatDate,
  formatTimeRange,
  formatWeekdayDate,
  moduleColor,
  parseDateKey,
  pad2,
  seriesShort,
  type StudiumSeriesSummary,
} from '../../studium/utils';

// ---------------------------------------------------------------------------
// Termine (events list)
// ---------------------------------------------------------------------------

/** Client side part of the filters (status, attendance, past only, one-off events). */
export function applyEventFilters(
  events: StudiumEvent[],
  filters: {
    statuses: ReadonlySet<StudiumEventStatus>;
    attendance: AttendanceFilter;
    onlyPast: boolean;
    showUnmapped?: boolean;
  },
): StudiumEvent[] {
  return events.filter((event) => {
    if (!event.series && !filters.showUnmapped) return false;
    if (filters.statuses.size && !filters.statuses.has(event.status)) return false;
    if (filters.attendance) {
      const effective = event.effective_attendance;
      // all-day entries have no attendance, so they are not "open" either
      if (filters.attendance === 'open' ? effective !== null || !!event.all_day : effective !== filters.attendance) {
        return false;
      }
    }
    if (filters.onlyPast && event.status === 'upcoming') return false;
    return true;
  });
}

/** Sorts by start (stable via id), returns a new array. */
export function sortEvents(events: StudiumEvent[], direction: EventSort): StudiumEvent[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...events].sort((a, b) => sign * (Date.parse(a.start) - Date.parse(b.start) || a.id - b.id));
}

/** Period of the tiles, e.g. `13.10.2026 – 06.02.2027`; empty values leave that end open. */
export function periodLabel(from: string, to: string): string {
  const start = parseDateKey(from);
  const end = parseDateKey(to);
  if (start && end) return `${formatDate(start)} – ${formatDate(end)}`;
  if (start) return `ab ${formatDate(start)}`;
  if (end) return `bis ${formatDate(end)}`;
  return 'gesamter Zeitraum';
}

const KIND_ORDER: Record<string, number> = { lecture: 0, tutorial: 1, central_exercise: 2, exam: 3, other: 4 };

export interface SummaryModuleGroup {
  correspondent: number;
  name: string;
  color: string;
  summaries: StudiumSeriesSummary[];
}

/** Tiles grouped by module; inside a module lectures first, then tutorials … */
export function groupSummariesByModule(summaries: StudiumSeriesSummary[]): SummaryModuleGroup[] {
  const groups = new Map<number, SummaryModuleGroup>();
  for (const summary of summaries) {
    const id = summary.series.correspondent;
    let group = groups.get(id);
    if (!group) {
      group = { correspondent: id, name: summary.series.correspondent_name, color: moduleColor(id), summaries: [] };
      groups.set(id, group);
    }
    group.summaries.push(summary);
  }
  for (const group of groups.values()) {
    group.summaries.sort(
      (a, b) =>
        (KIND_ORDER[a.series.kind] ?? 9) - (KIND_ORDER[b.series.kind] ?? 9) ||
        seriesShort(a.series).localeCompare(seriesShort(b.series), 'de'),
    );
  }
  return [...groups.values()];
}

/** Accessible description of the stacked progress bar of a tile. */
export function summaryBarLabel(s: StudiumSeriesSummary): string {
  const parts = [`${s.documented} dokumentiert`];
  if (s.settled) parts.push(`${s.settled} erledigt oder optional`);
  parts.push(`${s.gaps} ${s.gaps === 1 ? 'Lücke' : 'Lücken'}`);
  if (s.upcoming) parts.push(`${s.upcoming} bevorstehend`);
  if (s.cancelled) parts.push(`${s.cancelled} ausgefallen`);
  return parts.join(' · ');
}

/** `Di 17.11.2026, 10:15–11:45` (or `, ganztägig`). */
export function eventDateLabel(event: StudiumEvent): string {
  return `${formatWeekdayDate(eventDate(event))}, ${formatTimeRange(event)}`;
}

/** Text of the "not set" attendance option: shows an automatic value. */
export function attendanceAutoLabel(event: Pick<StudiumEvent, 'attendance' | 'effective_attendance'>): string {
  if (event.attendance === null && event.effective_attendance) {
    return `${STUDIUM_ATTENDANCE_LABELS[event.effective_attendance]} (auto)`;
  }
  return 'offen';
}

/** Effective attendance of the event panel. */
export function effectiveAttendanceLabel(
  event: Pick<StudiumEvent, 'effective_attendance' | 'attendance_source' | 'status'>,
): string {
  if (!event.effective_attendance) return event.status === 'neutral' ? 'nicht gesetzt' : 'offen';
  const label = STUDIUM_ATTENDANCE_LABELS[event.effective_attendance];
  return event.attendance_source === 'auto' ? `${label} (automatisch durch Mitschrift)` : label;
}

export const ATTENDANCE_OPTIONS: StudiumAttendance[] = ['present', 'absent', 'excused', 'made_up'];

/** `16.11.2026` of an API date, empty if invalid. */
export function createdLabel(created: string | null | undefined): string {
  const date = parseDateKey((created ?? '').slice(0, 10));
  return date ? formatDate(date) : '';
}

// ---------------------------------------------------------------------------
// Dry run preview (configuration changes)
// ---------------------------------------------------------------------------

export interface StudiumPreviewSection {
  key: 'renumbered' | 'unnumbered' | 'pending';
  heading: string;
  entries: StudiumPreviewEvent[];
  /** events beyond the listed ones */
  more: number;
}

/** Nothing to report: the change can be saved without asking. */
export function isEmptyPreview(preview: StudiumPreview): boolean {
  return !preview.renumbered_count && !preview.unnumbered_count && !preview.pending_count && !preview.title_outdated;
}

export function previewSections(preview: StudiumPreview): StudiumPreviewSection[] {
  const section = (key: StudiumPreviewSection['key'], one: string, many: string): StudiumPreviewSection => {
    const count = preview[`${key}_count`];
    const entries = preview[key] ?? [];
    return {
      key,
      heading: count === 1 ? `1 Termin ${one}` : `${count} Termine ${many}`,
      entries,
      more: Math.max(0, count - entries.length),
    };
  };
  return [
    section('renumbered', 'bekommt eine andere Nummer:', 'bekommen eine andere Nummer:'),
    section('unnumbered', 'verliert seine Nummer:', 'verlieren ihre Nummer:'),
    section(
      'pending',
      'wartet danach auf eine Entscheidung (Probleme → Nachgetragene Termine):',
      'warten danach auf eine Entscheidung (Probleme → Nachgetragene Termine):',
    ),
  ].filter((s) => preview[`${s.key}_count`] > 0);
}

export function titleOutdatedText(count: number): string {
  const titles = count === 1 ? '1 Titel passt' : `${count} Titel passen`;
  return `${titles} danach nicht mehr – unter Probleme → Hinweise gesammelt anpassbar.`;
}

/** `Di 17.11.2026, 10:15` in the server's time, without time for all-day entries. */
export function previewDate(start: string): string {
  const day = parseDateKey(start.slice(0, 10));
  const time = start.slice(11, 16);
  const date = day ? formatWeekdayDate(day) : start;
  return time && time !== '00:00' ? `${date}, ${time}` : date;
}

// ---------------------------------------------------------------------------
// Problems
// ---------------------------------------------------------------------------

export function renameErrorMessage(error: unknown): string {
  const status = (error as { status?: number } | null)?.status;
  if (status === 403) return 'keine Berechtigung';
  if (status === 400) return 'kein Titelvorschlag mehr';
  return 'Speichern fehlgeschlagen';
}

export function resetErrorMessage(error: unknown): string {
  return (error as { status?: number } | null)?.status === 403 ? 'keine Berechtigung' : 'Zurücksetzen fehlgeschlagen';
}

/** Toast after "Datum auf … setzen": where the document ended up. */
export function describeDateResult(target: StudiumEvent, assignment: StudiumDocumentAssignment | null): string {
  const set = `Datum auf ${eventDayLabel(target)} gesetzt`;
  if (!assignment) return `${set}.`;
  if (assignment.event) return `${set}, zugeordnet zu ${eventTitle(assignment.event)}.`;
  if (assignment.problem === 'ambiguous') return `${set}. An dem Tag gibt es mehrere Termine, bitte einen auswählen.`;
  return `${set}, aber noch ohne Termin.`;
}

/** Toast after an "Einsortieren"/"Hinten anhängen" decision. */
export function indexDecisionMessage(label: string | null, action: 'insert' | 'append'): string {
  return (
    `${label ?? 'Termin'}: ` +
    (action === 'insert' ? 'einsortiert, spätere Termine rücken bis zur nächsten freien Nummer weiter.' : 'hinten angehängt.')
  );
}

// ---------------------------------------------------------------------------
// Gap documents
// ---------------------------------------------------------------------------

/** documents that are no note of the series, shown before "Weitere Dokumente" */
export const GAP_OTHER_DOCUMENTS_SHOWN = 3;

/** All documents whose date can be set, plus the first few others. */
export function visibleGapEntries<T extends { canSetDate: boolean }>(entries: T[], showAll: boolean): T[] {
  if (showAll) return entries;
  let others = 0;
  return entries.filter((entry) => entry.canSetDate || others++ < GAP_OTHER_DOCUMENTS_SHOWN);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

/** `"vor 12 Min."`, `"vor 3 Std."`, `"03.12.2026, 09:00"`, `"noch nie"` */
export function relativeTime(value: string | null, now: Date): string {
  if (!value) return 'noch nie';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const minutes = Math.round((now.getTime() - date.getTime()) / 60000);
  if (minutes < 1) return 'gerade eben';
  if (minutes < 60) return `vor ${minutes} Min.`;
  if (minutes < 24 * 60) return `vor ${Math.round(minutes / 60)} Std.`;
  return `${formatDate(date)}, ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** `2026-12-24` → `24.12.2026` (text input form of a day key). */
export function dayKeyToInput(key: string): string {
  const date = parseDateKey(key);
  return date ? formatDate(date) : '';
}

/**
 * Text input of a date → day key: `24.12.2026`, `24.12.26`, `2026-12-24`.
 * `null` if it is no valid date, `''` for an empty input.
 */
export function inputToDayKey(text: string): string | null {
  const value = text.trim();
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return parseDateKey(value) ? value : null;
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(value);
  if (!match) return null;
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  const key = `${year}-${pad2(Number(match[2]))}-${pad2(Number(match[1]))}`;
  return parseDateKey(key) ? key : null;
}
