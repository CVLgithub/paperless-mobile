/** Pure view models of the calendar grids (tested with `node --test`). */
import type { StudiumCalendarResponse, StudiumEvent, StudiumUnassignedDocument } from '../../studium/types';
import {
  GRID_END_HOUR,
  GRID_START_HOUR,
  groupDocumentsByDay,
  groupEventsByDay,
  layoutDayEvents,
  monthGrid,
  toDateKey,
  weekDays,
  type PositionedEvent,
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

export interface MonthCell {
  key: string;
  date: Date;
  inMonth: boolean;
  isToday: boolean;
  events: StudiumEvent[];
  documents: StudiumUnassignedDocument[];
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
