import { router } from 'expo-router';

/**
 * Routes of the Studium module (see AGENTS.md, "Routen → Screens").
 * Kept in one place so the shared navigation contract stays consistent.
 */

/** Opens a document; `docIds` lets the detail view step through a list. */
export function openDocument(id: number, docIds?: readonly number[]): void {
  const params: Record<string, string> = { id: String(id) };
  if (docIds && docIds.length > 1) params.docIds = docIds.join(',');
  router.push({ pathname: '/dokument/[id]', params });
}

export function openEvent(id: number): void {
  router.push({ pathname: '/studium-event/[id]', params: { id: String(id) } });
}

/** "Termin zuordnen" sheet; with `preselectEventId` the event is already chosen. */
export function openAssign(documentId: number, preselectEventId?: number | null): void {
  const params: Record<string, string> = { documentId: String(documentId) };
  if (preselectEventId !== undefined && preselectEventId !== null) params.preselectEventId = String(preselectEventId);
  router.push({ pathname: '/studium-assign', params });
}

/** Settings page, optionally straight into a series editor. */
export function openStudiumSettings(seriesId?: number | null): void {
  router.push(
    seriesId ? { pathname: '/studium-settings', params: { seriesId: String(seriesId) } } : { pathname: '/studium-settings' },
  );
}

/**
 * Back to the Studium tab (closing sheets and pages above it) with the
 * "Termine" list of one series over the whole period.
 */
export function openSeriesEvents(seriesId: number): void {
  router.dismissTo({ pathname: '/(tabs)/studium', params: { tab: 'termine', seriesId: String(seriesId) } });
}

/**
 * For links in a sheet (the event sheet): closes the sheet, then opens the
 * next route over what lies beneath. Pushed onto the sheet instead, iOS shows
 * a page as a second sheet stacked on it and the first one stays open.
 * The routing queue runs both steps in order.
 */
export function leaveSheet(open: () => void): void {
  if (router.canDismiss()) router.dismiss();
  open();
}

/** Number param of the route (`"12"` → 12), `null` if missing or invalid. */
export function numberParam(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw === '') return null;
  const number = Number(raw);
  return Number.isInteger(number) && number > 0 ? number : null;
}
