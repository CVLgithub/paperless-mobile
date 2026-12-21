/** Pure view models of the calendar grids (tested with `node --test`). */
import type { StudiumCalendarResponse, StudiumEvent, StudiumUnassignedDocument } from '../../studium/types';
import { WEEKDAYS_LONG } from '../../studium/settingsUtils';
import {
  addDays,
  GRID_END_HOUR,
  GRID_START_HOUR,
  groupDocumentsByDay,
  groupEventsByDay,
  layoutDayEvents,
  MONTH_NAMES,
  monthGrid,
  shiftDate,
  toDateKey,
  weekdayIndex,
  weekDays,
  type PositionedEvent,
  type StudiumCalendarView,
} from '../../studium/utils';

/** Pixels per hour of the week grid (same as the web calendar). */
export const HOUR_PX = 48;
export const GRID_HOURS = Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, i) => GRID_START_HOUR + i);
export const GRID_HEIGHT = GRID_HOURS.length * HOUR_PX;
/** Documents without an event per day before "+N weitere". */
export const DOCS_PER_DAY = 3;
/** Event chips per month cell before "+N". */
export const MONTH_MAX_CHIPS = 4;

export interface WeekColumn {
  key: string;
  date: Date;
  isToday: boolean;
  allDay: StudiumEvent[];
  positioned: PositionedEvent[];
  documents: StudiumUnassignedDocument[];
}

/** One day of the month grid, the phone week strip and the phone month. */
export interface DayCell {
  key: string;
  date: Date;
  inMonth: boolean;
  isToday: boolean;
  events: StudiumEvent[];
  documents: StudiumUnassignedDocument[];
}
export type MonthCell = DayCell;

/**
 * Narrowest day column of the time grids. Below it (iPhone in portrait) the
 * calendar shows a week strip or a small month and the selected day as a list.
 */
export const MIN_GRID_COLUMN = 76;
/** Width of the hour labels left of the week grid. */
export const WEEK_GRID_GUTTER = 36;

/** `true` if the 7 day columns of the week grid would be narrower than `MIN_GRID_COLUMN`. */
export function isCompactCalendar(width: number): boolean {
  return (width - WEEK_GRID_GUTTER) / 7 < MIN_GRID_COLUMN;
}

export function buildWeekColumns(anchor: Date, data: StudiumCalendarResponse | undefined, todayKey: string): WeekColumn[] {
  const events = groupEventsByDay(data?.events ?? []);
  const documents = groupDocumentsByDay(data?.unassigned_documents ?? []);
  return weekDays(anchor).map((date) => {
    const key = toDateKey(date);
    const dayEvents = events.get(key) ?? [];
    return {
      key,
      date,
      isToday: key === todayKey,
      allDay: dayEvents.filter((e) => e.all_day),
      positioned: layoutDayEvents(dayEvents.filter((e) => !e.all_day)),
      documents: documents.get(key) ?? [],
    };
  });
}

export function buildMonthWeeks(anchor: Date, data: StudiumCalendarResponse | undefined, todayKey: string): MonthCell[][] {
  const events = groupEventsByDay(data?.events ?? []);
  const documents = groupDocumentsByDay(data?.unassigned_documents ?? []);
  return monthGrid(anchor).map((week) =>
    week.map((date) => {
      const key = toDateKey(date);
      return {
        key,
        date,
        inMonth: date.getMonth() === anchor.getMonth(),
        isToday: key === todayKey,
        events: events.get(key) ?? [],
        documents: documents.get(key) ?? [],
      };
    }),
  );
}

/** The 7 days (Monday first) of the week of `anchor`, for the phone week strip. */
export function buildWeekCells(anchor: Date, data: StudiumCalendarResponse | undefined, todayKey: string): DayCell[] {
  const events = groupEventsByDay(data?.events ?? []);
  const documents = groupDocumentsByDay(data?.unassigned_documents ?? []);
  return weekDays(anchor).map((date) => {
    const key = toDateKey(date);
    return {
      key,
      date,
      inMonth: true,
      isToday: key === todayKey,
      events: events.get(key) ?? [],
      documents: documents.get(key) ?? [],
    };
  });
}

/**
 * Selected day after the arrows/swipe of a view: the same weekday one week
 * on, or the 1st of the other month (today when that month is the current one).
 */
export function stepAnchor(view: StudiumCalendarView, anchor: Date, direction: -1 | 1, today: Date): Date {
  const next = shiftDate(view, anchor, direction);
  if (view === 'month' && next.getFullYear() === today.getFullYear() && next.getMonth() === today.getMonth()) {
    return new Date(today.getFullYear(), today.getMonth(), today.getDate());
  }
  return next;
}

/** Previous or next day. */
export function stepDay(anchor: Date, direction: -1 | 1): Date {
  return addDays(anchor, direction);
}

/** `Mittwoch, 17. Dezember` */
export function dayTitle(date: Date): string {
  return `${WEEKDAYS_LONG[weekdayIndex(date)]}, ${date.getDate()}. ${MONTH_NAMES[date.getMonth()]}`;
}

/** `heute` / `morgen` / `gestern`, otherwise `null`. */
export function relativeDayLabel(date: Date, today: Date): string | null {
  const days = Math.round(
    (new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() -
      new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
      86_400_000,
  );
  if (days === 0) return 'heute';
  if (days === 1) return 'morgen';
  if (days === -1) return 'gestern';
  return null;
}

/** The events of one day for the list below the strip: all-day first, then by start. */
export interface DayAgenda {
  allDay: StudiumEvent[];
  timed: StudiumEvent[];
}

export function splitDayEvents(events: readonly StudiumEvent[]): DayAgenda {
  const sorted = [...events].sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime() || a.id - b.id);
  return { allDay: sorted.filter((e) => e.all_day), timed: sorted.filter((e) => !e.all_day) };
}

/**
 * Where the "now" line goes in today's list: before the first event that has
 * not started yet (`timed.length` = after the last one), plus the events
 * running right now. `nowIndex` is `null` without timed events.
 */
export function agendaNow(timed: readonly StudiumEvent[], now: Date): { nowIndex: number | null; running: number[] } {
  if (timed.length === 0) return { nowIndex: null, running: [] };
  const t = now.getTime();
  const upcoming = timed.findIndex((e) => new Date(e.start).getTime() > t);
  const running = timed
    .filter((e) => !e.cancelled && new Date(e.start).getTime() <= t && new Date(e.end).getTime() > t)
    .map((e) => e.id);
  return { nowIndex: upcoming === -1 ? timed.length : upcoming, running };
}

/** Minutes since the start of the grid for a time of day, `null` outside the grid. */
export function minutesIntoGrid(date: Date): number | null {
  const minutes = date.getHours() * 60 + date.getMinutes() - GRID_START_HOUR * 60;
  return minutes < 0 || minutes > (GRID_END_HOUR - GRID_START_HOUR) * 60 ? null : minutes;
}

/** Screen reader text of an event tile. */
export function eventAccessibilityLabel(event: StudiumEvent, title: string, time: string): string {
  return [
    title,
    event.all_day ? 'ganztägig' : `${time} Uhr`,
    event.cancelled ? 'ausgefallen' : '',
    event.status === 'documented' ? 'dokumentiert' : '',
    event.status === 'gap' ? 'ohne Mitschrift' : '',
    event.status === 'pending' ? 'Nummer offen' : '',
  ]
    .filter(Boolean)
    .join(', ');
}
