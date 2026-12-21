/**
 * Studium REST functions (`/api/studium/`), port of
 * paperless-ngx/src-ui/src/app/services/rest/studium.service.ts.
 *
 * API level gate: `GET meta/` answers `{ api_level: 2 }` on current servers.
 * Old servers have no `meta/` and answer with the frontend (200 HTML) or a
 * redirect instead of 404, so only a JSON answer with a numeric `api_level`
 * counts. Three states stay distinct:
 * - `unknown`: not asked yet or the request failed (network, 5xx, 401);
 * - `outdated`: the server answered, but below level 2;
 * - `ok`: level 2 or higher.
 * `?dry_run=1`, `?dismissed=1`, `PATCH dismissed_hints` and
 * `assignments/manual/` are only sent with `ok`: older servers ignore
 * `dry_run` and would save for real.
 */
import type { ApiClient } from './client';
import { PaperlessApiError, isJsonResponse } from './http';
import type {
  StudiumAssignmentBadge,
  StudiumAssignmentPreview,
  StudiumCalendarResponse,
  StudiumDocumentAssignment,
  StudiumEvent,
  StudiumEventPatch,
  StudiumEventQuery,
  StudiumHint,
  StudiumLectureFreePeriod,
  StudiumLectureFreePeriodPayload,
  StudiumManualAssignment,
  StudiumPreview,
  StudiumPreviewResponse,
  StudiumProblemItem,
  StudiumSeries,
  StudiumSeriesPayload,
  StudiumSyncState,
} from '../studium/types';

/** Level this app is built for. */
export const STUDIUM_API_LEVEL = 2;
/** Upper bound of document ids per badge request (URL length). */
export const STUDIUM_BADGE_BATCH_SIZE = 200;
/** The calendar sync can take a minute on the server. */
export const STUDIUM_SYNC_TIMEOUT_MS = 65_000;

export const STUDIUM_PREVIEW_MISSING =
  'Der Server hat keine Vorschau geliefert. Bitte neu laden und prüfen, ob die Änderung schon gespeichert ist.';
export const STUDIUM_OUTDATED_MESSAGE =
  'Der Server hat eine ältere Studium-Version. Vorschau, Hinweise ausblenden und „Manuell“ sind erst nach einem Update verfügbar.';
export const STUDIUM_UNKNOWN_MESSAGE =
  'Die Studium-Version des Servers ist unbekannt (keine Verbindung). Bitte erneut versuchen.';

export type StudiumApiStatus = 'unknown' | 'outdated' | 'ok';

export interface StudiumApiState {
  status: StudiumApiStatus;
  /** `null` while unknown; 1 for servers without `meta/` */
  apiLevel: number | null;
}

export const STUDIUM_API_UNKNOWN: StudiumApiState = { status: 'unknown', apiLevel: null };

/**
 * Reads the answer of `GET meta/` (exported for tests). Network and server
 * errors are `unknown`; any other answer without a numeric `api_level` is a
 * level 1 server.
 */
export function apiStateFromMeta(response: { ok: boolean; status: number; contentType: string; body: unknown }): StudiumApiState {
  if (response.status === 0 || response.status === 401 || response.status >= 500) return STUDIUM_API_UNKNOWN;
  const level = (response.body as { api_level?: unknown } | null)?.api_level;
  if (response.ok && response.contentType.toLowerCase().includes('application/json') && typeof level === 'number') {
    return { status: level >= STUDIUM_API_LEVEL ? 'ok' : 'outdated', apiLevel: level };
  }
  return { status: 'outdated', apiLevel: 1 };
}

/** Configuration writes that can be previewed. */
export type StudiumConfigPath =
  | 'series/'
  | `series/${number}/`
  | 'lecture_free_periods/'
  | `lecture_free_periods/${number}/`;

/** Number of real problems (hints excluded). */
export function countProblems(items: StudiumProblemItem[]): number {
  return items.filter((item) => !!item.problem).length;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

const BASE = '/api/studium/';

export function createStudiumApi(client: ApiClient, onApiState?: (state: StudiumApiState) => void) {
  let state: StudiumApiState = STUDIUM_API_UNKNOWN;
  let pending: Promise<StudiumApiState> | null = null;

  const setState = (next: StudiumApiState) => {
    state = next;
    onApiState?.(next);
    return next;
  };

  /** Asks `meta/` once per session; `unknown` results are asked again next time. */
  async function loadApiState(force = false): Promise<StudiumApiState> {
    if (!force && state.status !== 'unknown') return state;
    if (pending) return pending;
    pending = (async () => {
      try {
        const response = await client.fetchRaw(`${BASE}meta/`, { timeoutMs: 15_000 });
        let body: unknown = null;
        if (isJsonResponse(response)) {
          body = await response.json().catch(() => null);
        }
        return setState(
          apiStateFromMeta({
            ok: response.ok,
            status: response.status,
            contentType: response.headers.get('content-type') ?? '',
            body,
          }),
        );
      } catch {
        return setState(STUDIUM_API_UNKNOWN);
      } finally {
        pending = null;
      }
    })();
    return pending;
  }

  /** `true` only for level 2 servers; never guesses. */
  async function hasLevel2(): Promise<boolean> {
    return (await loadApiState()).status === 'ok';
  }

  async function requireLevel2(): Promise<void> {
    const current = await loadApiState();
    if (current.status === 'ok') return;
    throw new PaperlessApiError('http', current.status === 'outdated' ? STUDIUM_OUTDATED_MESSAGE : STUDIUM_UNKNOWN_MESSAGE, {
      url: `${BASE}meta/`,
      status: current.status === 'outdated' ? 404 : 0,
    });
  }

  /**
   * Dry run of a configuration write with the same body as the real one.
   * `null` on servers below level 2 (and nothing is sent).
   */
  async function previewConfigChange(
    method: 'POST' | 'PATCH' | 'DELETE',
    path: StudiumConfigPath,
    body?: unknown,
  ): Promise<StudiumPreview | null> {
    if (!(await hasLevel2())) return null;
    const response = await client.request<StudiumPreviewResponse>(`${BASE}${path}`, {
      method,
      body: method === 'DELETE' ? undefined : (body ?? {}),
      query: { dry_run: '1' },
    });
    if (response?.preview) return response.preview;
    // replaced by an older server meanwhile: it may have saved already, never resend
    void loadApiState(true);
    throw new PaperlessApiError('parse', STUDIUM_PREVIEW_MISSING, { url: `${BASE}${path}` });
  }

  function eventQuery(query: StudiumEventQuery) {
    return {
      start: query.start,
      end: query.end,
      correspondent: query.correspondent ?? undefined,
      series: query.series ?? undefined,
      status: query.status,
      attendance: query.attendance,
      include_lecture_free:
        query.include_lecture_free === undefined ? undefined : query.include_lecture_free ? '1' : '0',
      unmapped: query.unmapped ? '1' : undefined,
      pending: query.pending ? '1' : undefined,
    };
  }

  return {
    get apiState(): StudiumApiState {
      return state;
    },
    loadApiState,
    hasLevel2,
    previewConfigChange,

    meta: () => loadApiState(true),

    // --- calendar & events ---------------------------------------------------------------
    calendar: (start: string, end: string) =>
      client.get<StudiumCalendarResponse>(`${BASE}calendar/`, { start, end }),
    events: (query: StudiumEventQuery = {}) => client.get<StudiumEvent[]>(`${BASE}events/`, eventQuery(query)),
    event: (id: number) => client.get<StudiumEvent>(`${BASE}events/${id}/`),
    patchEvent: (id: number, patch: StudiumEventPatch) => client.patch<StudiumEvent>(`${BASE}events/${id}/`, patch),
    /** events waiting for their number (`index_pending`) */
    pendingEvents: () => client.get<StudiumEvent[]>(`${BASE}events/`, { pending: '1' }),

    // --- assignments ---------------------------------------------------------------------
    /** Badges for many documents, sent in batches of 200 ids. */
    assignments: async (documentIds: number[]): Promise<StudiumAssignmentBadge[]> => {
      const ids = Array.from(new Set(documentIds));
      if (!ids.length) return [];
      const batches = await Promise.all(
        chunk(ids, STUDIUM_BADGE_BATCH_SIZE).map((batch) =>
          client.get<StudiumAssignmentBadge[]>(`${BASE}assignments/`, { documents: batch.join(',') }),
        ),
      );
      return batches.flat();
    },
    /** All manual assignments; `[]` below level 2 (old servers answer with HTML). */
    manualAssignments: async (): Promise<StudiumManualAssignment[]> => {
      if (!(await hasLevel2())) return [];
      return client.get<StudiumManualAssignment[]>(`${BASE}assignments/manual/`);
    },

    documentAssignment: {
      get: (documentId: number) =>
        client.get<StudiumDocumentAssignment>(`${BASE}documents/${documentId}/assignment/`),
      /** `eventId` null = deliberately without event */
      set: (documentId: number, eventId: number | null, renameTitle: boolean) =>
        client.put<StudiumDocumentAssignment>(`${BASE}documents/${documentId}/assignment/`, {
          event: eventId,
          rename_title: renameTitle,
        }),
      /** replaces the dismissed hints (level 2 only) */
      setDismissedHints: async (documentId: number, hints: StudiumHint[]) => {
        await requireLevel2();
        return client.patch<StudiumDocumentAssignment>(`${BASE}documents/${documentId}/assignment/`, {
          dismissed_hints: hints,
        });
      },
      /** back to automatic */
      reset: (documentId: number) =>
        client.request<StudiumDocumentAssignment>(`${BASE}documents/${documentId}/assignment/`, { method: 'DELETE' }),
      preview: (documentId: number, eventId: number | null) =>
        client.post<StudiumAssignmentPreview>(`${BASE}documents/${documentId}/assignment/preview/`, { event: eventId }),
      /** adapts the title to the number of the assigned event */
      rename: (documentId: number) =>
        client.post<StudiumDocumentAssignment>(`${BASE}documents/${documentId}/assignment/rename/`, {}),
    },

    // --- problems ------------------------------------------------------------------------
    problems: () => client.get<StudiumProblemItem[]>(`${BASE}problems/`),
    /** documents with dismissed hints; `[]` below level 2 (old servers list every problem) */
    dismissedHints: async (): Promise<StudiumProblemItem[]> => {
      if (!(await hasLevel2())) return [];
      return client.get<StudiumProblemItem[]>(`${BASE}problems/`, { dismissed: '1' });
    },

    // --- series --------------------------------------------------------------------------
    series: {
      list: () => client.get<StudiumSeries[]>(`${BASE}series/`),
      create: (payload: StudiumSeriesPayload) => client.post<StudiumSeries>(`${BASE}series/`, payload),
      update: (id: number, payload: Partial<StudiumSeriesPayload>) =>
        client.patch<StudiumSeries>(`${BASE}series/${id}/`, payload),
      delete: (id: number) => client.delete(`${BASE}series/${id}/`),
      previewCreate: (payload: StudiumSeriesPayload) => previewConfigChange('POST', 'series/', payload),
      previewUpdate: (id: number, payload: Partial<StudiumSeriesPayload>) =>
        previewConfigChange('PATCH', `series/${id}/`, payload),
      previewDelete: (id: number) => previewConfigChange('DELETE', `series/${id}/`),
    },

    // --- lecture free periods ------------------------------------------------------------
    lectureFreePeriods: {
      list: () => client.get<StudiumLectureFreePeriod[]>(`${BASE}lecture_free_periods/`),
      create: (payload: StudiumLectureFreePeriodPayload) =>
        client.post<StudiumLectureFreePeriod>(`${BASE}lecture_free_periods/`, payload),
      update: (id: number, payload: Partial<StudiumLectureFreePeriodPayload>) =>
        client.patch<StudiumLectureFreePeriod>(`${BASE}lecture_free_periods/${id}/`, payload),
      delete: (id: number) => client.delete(`${BASE}lecture_free_periods/${id}/`),
      previewCreate: (payload: StudiumLectureFreePeriodPayload) =>
        previewConfigChange('POST', 'lecture_free_periods/', payload),
      previewUpdate: (id: number, payload: Partial<StudiumLectureFreePeriodPayload>) =>
        previewConfigChange('PATCH', `lecture_free_periods/${id}/`, payload),
      previewDelete: (id: number) => previewConfigChange('DELETE', `lecture_free_periods/${id}/`),
    },

    // --- sync ------------------------------------------------------------------------------
    sync: {
      get: () => client.get<StudiumSyncState>(`${BASE}sync/`),
      run: () => client.post<StudiumSyncState>(`${BASE}sync/`, {}, { timeoutMs: STUDIUM_SYNC_TIMEOUT_MS }),
    },
  };
}

export type StudiumApi = ReturnType<typeof createStudiumApi>;
