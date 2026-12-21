/**
 * German formatting helpers. Rule: never parse a bare `YYYY-MM-DD` with
 * `new Date(key)` (that is UTC midnight and shows the previous day west of
 * UTC). Day keys come from `iso.slice(0, 10)` and are parsed with
 * `parseDateKey()` into local midnight.
 */
import { parseDateKey, toDateKey, pad2, WEEKDAYS_SHORT, MONTH_NAMES, weekdayIndex } from '../studium/utils';

export { parseDateKey, toDateKey };

/** Day key (`YYYY-MM-DD`) of an API date or date time, as the server sent it. */
export function dayKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const key = iso.slice(0, 10);
  return parseDateKey(key) ? key : null;
}

/** Local date of an API value: bare dates via `parseDateKey`, date times via `Date`. */
export function toLocalDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return parseDateKey(iso);
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `17.11.2026` */
export function formatDate(iso: string | null | undefined): string {
  const date = toLocalDate(iso);
  if (!date) return '–';
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()}`;
}

/** `17. November 2026` */
export function formatDateLong(iso: string | null | undefined): string {
  const date = toLocalDate(iso);
  if (!date) return '–';
  return `${date.getDate()}. ${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}

/** `Di 17.11.2026` */
export function formatWeekdayDate(iso: string | null | undefined): string {
  const date = toLocalDate(iso);
  if (!date) return '–';
  return `${WEEKDAYS_SHORT[weekdayIndex(date)]} ${formatDate(iso)}`;
}

/** `17.11.2026, 14:05` */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '–';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '–';
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()}, ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** `14:05` */
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * Relative German description: `gerade eben`, `vor 5 Min.`, `vor 3 Std.`,
 * `gestern`, `vor 4 Tagen`, otherwise the date.
 */
export function formatRelative(iso: string | null | undefined, now: Date = new Date()): string {
  const date = toLocalDate(iso);
  if (!date) return '–';
  const diffMs = now.getTime() - date.getTime();
  const isBareDate = !!iso && /^\d{4}-\d{2}-\d{2}$/.test(iso);
  if (!isBareDate && diffMs >= 0) {
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return 'gerade eben';
    if (minutes < 60) return `vor ${minutes} Min.`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24 && date.getDate() === now.getDate()) return `vor ${hours} Std.`;
  }
  const today = parseDateKey(toDateKey(now))!;
  const day = parseDateKey(toDateKey(date))!;
  const days = Math.round((today.getTime() - day.getTime()) / 86400000);
  if (days === 0) return 'heute';
  if (days === 1) return 'gestern';
  if (days > 1 && days < 7) return `vor ${days} Tagen`;
  if (days === -1) return 'morgen';
  return formatDate(iso);
}

const NUMBER_FORMAT = new Intl.NumberFormat('de-DE');

/** `1.234` */
export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '–';
  return NUMBER_FORMAT.format(value);
}

/** `1,4 MB` */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '–';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(digits).replace('.', ',')} ${units[unit]}`;
}

/** `1 Dokument`, `3 Dokumente` */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${formatNumber(count)} ${count === 1 ? singular : pluralForm}`;
}

/** `Seite`/`Seiten` label of a page count, empty when unknown. */
export function formatPageCount(count: number | null | undefined): string {
  if (!count) return '';
  return plural(count, 'Seite', 'Seiten');
}
