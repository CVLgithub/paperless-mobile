/**
 * Paperless REST functions (API v10). Every path ends with a slash.
 * Build one instance per session: `createPaperlessApi(client)`.
 */
import type { ApiClient, UploadProgress } from './client';
import { ACCEPT_HEADER, PaperlessApiError, messagesFromBody, type Query } from './http';
import type {
  AuditLogEntry,
  BulkEditSourceMode,
  BulkOperationResponse,
  DocumentBulkEditMethod,
  DocumentListParams,
  DocumentMetadata,
  DocumentNote,
  DocumentPatch,
  DocumentSelectionQuery,
  DocumentSuggestions,
  DocumentVersionInfo,
  GlobalSearchResult,
  MergeDocumentsRequest,
  PaperlessDocument,
  PaperlessTask,
  PaperlessTaskStatusCounts,
  PostDocumentFields,
  Results,
  SavedView,
  SelectionData,
  Statistics,
  TaxonomyKind,
  TaxonomyTypes,
  TokenResponse,
  TrashActionResponse,
  UiSettings,
  UploadFile,
  VersionDeleteResponse,
} from './types';

// ---------------------------------------------------------------------------
// Login (before a session exists)
// ---------------------------------------------------------------------------

export type LoginErrorKind =
  | 'credentials'
  | 'mfa_required'
  | 'mfa_invalid'
  | 'network'
  | 'timeout'
  | 'not_paperless'
  | 'server';

export class LoginError extends Error {
  readonly kind: LoginErrorKind;

  constructor(kind: LoginErrorKind, message: string) {
    super(message);
    this.name = 'LoginError';
    this.kind = kind;
  }
}

/** Classifies the 400 answer of `POST /api/token/` (exported for tests). */
export function classifyTokenError(body: unknown): LoginError {
  const text = messagesFromBody(body).join(' ');
  if (/mfa code is required/i.test(text)) {
    return new LoginError('mfa_required', 'Für dieses Konto ist die Zwei-Faktor-Anmeldung aktiv. Bitte gib den Code aus deiner Authenticator-App ein.');
  }
  if (/invalid mfa code/i.test(text)) {
    return new LoginError('mfa_invalid', 'Der Code ist ungültig oder abgelaufen. Bitte gib den aktuellen Code ein.');
  }
  if (/unable to log in|credentials|zugangsdaten/i.test(text)) {
    return new LoginError('credentials', 'Benutzername oder Passwort ist falsch.');
  }
  return new LoginError('credentials', text || 'Anmeldung fehlgeschlagen. Bitte prüfe deine Eingaben.');
}

/**
 * `POST /api/token/` with username, password and (if the account uses MFA)
 * the TOTP `code`. Throws a `LoginError` with a German message.
 */
export async function obtainToken(
  serverUrl: string,
  username: string,
  password: string,
  code?: string,
): Promise<string> {
  const url = `${serverUrl.replace(/\/+$/, '')}/api/token/`;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 20_000);
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { Accept: ACCEPT_HEADER, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, ...(code ? { code } : null) }),
      signal: controller.signal,
    });
  } catch {
    throw timedOut
      ? new LoginError('timeout', 'Der Server antwortet nicht. Prüfe die Adresse und ob du im richtigen Netz (WLAN/Tailscale) bist.')
      : new LoginError('network', 'Server nicht erreichbar. Prüfe die Adresse und deine Verbindung (WLAN/Tailscale).');
  } finally {
    clearTimeout(timer);
  }

  const contentType = response.headers.get('content-type') ?? '';
  const text = await response.text().catch(() => '');
  let body: unknown = text;
  if (contentType.includes('json')) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (response.ok) {
    const token = (body as Partial<TokenResponse> | null)?.token;
    if (typeof token === 'string' && token) return token;
    throw new LoginError('not_paperless', 'Unter dieser Adresse antwortet kein Paperless-Server.');
  }
  if (response.status === 400) throw classifyTokenError(body);
  if (response.status === 401 || response.status === 403) {
    throw new LoginError('credentials', 'Benutzername oder Passwort ist falsch.');
  }
  if (response.status === 404 || response.status === 405 || !contentType.includes('json')) {
    throw new LoginError('not_paperless', 'Unter dieser Adresse antwortet kein Paperless-Server.');
  }
  throw new LoginError('server', `Der Server meldet einen Fehler (${response.status}). Bitte später erneut versuchen.`);
}

// ---------------------------------------------------------------------------
// Session API
// ---------------------------------------------------------------------------

export interface TaskListParams {
  page?: number;
  page_size?: number;
  ordering?: string;
  status?: string | string[];
  task_type?: string | string[];
  acknowledged?: boolean;
  is_complete?: boolean;
  [key: string]: string | number | boolean | string[] | undefined;
}

const LIST_ALL_PAGE_SIZE = 1000;

function documentPath(id: number, sub?: string): string {
  return sub ? `/api/documents/${id}/${sub}/` : `/api/documents/${id}/`;
}

function selectionBody(selection: DocumentSelectionQuery | number[]): DocumentSelectionQuery {
  return Array.isArray(selection) ? { documents: selection } : selection;
}

/** `post_document/` field list for multipart forms (tags repeated). */
export function appendPostDocumentFields(form: FormData, fields: PostDocumentFields): void {
  if (fields.title) form.append('title', fields.title);
  if (fields.created) form.append('created', fields.created);
  if (fields.correspondent != null) form.append('correspondent', String(fields.correspondent));
  if (fields.document_type != null) form.append('document_type', String(fields.document_type));
  if (fields.storage_path != null) form.append('storage_path', String(fields.storage_path));
  if (fields.archive_serial_number != null) form.append('archive_serial_number', String(fields.archive_serial_number));
  for (const tag of fields.tags ?? []) form.append('tags', String(tag));
  for (const field of fields.custom_fields ?? []) form.append('custom_fields', String(field));
}

/** React Native's FormData file part. */
function filePart(file: UploadFile): Blob {
  return { uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' } as unknown as Blob;
}

export function createPaperlessApi(client: ApiClient) {
  async function listAll<T>(path: string, query: Query = {}): Promise<T[]> {
    const results: T[] = [];
    let page = 1;
    for (;;) {
      const response = await client.get<Results<T>>(path, { page_size: LIST_ALL_PAGE_SIZE, ...query, page });
      results.push(...(response.results ?? []));
      if (!response.next || results.length >= response.count) break;
      page += 1;
    }
    return results;
  }

  const api = {
    client,

    // --- settings & statistics ------------------------------------------------------
    uiSettings: {
      get: () => client.get<UiSettings>('/api/ui_settings/'),
      save: (settings: Record<string, unknown>) =>
        client.post<{ success: boolean }>('/api/ui_settings/', { settings }),
    },
    statistics: () => client.get<Statistics>('/api/statistics/'),

    // --- documents ----------------------------------------------------------------------
    documents: {
      list: (params: DocumentListParams = {}) =>
        client.get<Results<PaperlessDocument>>('/api/documents/', { truncate_content: true, ...params }),
      get: (id: number, options: { fields?: string; version?: number; fullPerms?: boolean } = {}) =>
        client.get<PaperlessDocument>(documentPath(id), {
          full_perms: options.fullPerms === false ? undefined : true,
          fields: options.fields,
          version: options.version,
        }),
      patch: (id: number, patch: DocumentPatch, versionId?: number) =>
        client.patch<PaperlessDocument>(documentPath(id), patch, {
          query: versionId ? { version: versionId } : undefined,
        }),
      /** moves the document to the trash */
      delete: (id: number) => client.delete(documentPath(id)),
      metadata: (id: number, versionId?: number) =>
        client.get<DocumentMetadata>(documentPath(id, 'metadata'), { version: versionId }),
      history: (id: number) => client.get<AuditLogEntry[]>(documentPath(id, 'history')),
      suggestions: (id: number) => client.get<DocumentSuggestions>(documentPath(id, 'suggestions')),
      nextAsn: () => client.get<number>('/api/documents/next_asn/'),

      notes: {
        list: (id: number) => client.get<DocumentNote[]>(documentPath(id, 'notes')),
        add: (id: number, note: string) => client.post<DocumentNote[]>(documentPath(id, 'notes'), { note }),
        delete: (id: number, noteId: number) =>
          client.request<DocumentNote[]>(documentPath(id, 'notes'), { method: 'DELETE', query: { id: noteId } }),
      },

      /** Thumbnail URL (needs `client.authHeaders()`). */
      thumbUrl: (id: number, versionId?: number | null, cacheKey?: string | null) =>
        client.url(documentPath(id, 'thumb'), { version: versionId ?? undefined, v: cacheKey ?? undefined }),
      previewUrl: (id: number, options: { original?: boolean; versionId?: number | null } = {}) =>
        client.url(documentPath(id, 'preview'), {
          original: options.original ? 'true' : undefined,
          version: options.versionId ?? undefined,
        }),
      downloadUrl: (id: number, options: { original?: boolean; versionId?: number | null } = {}) =>
        client.url(documentPath(id, 'download'), {
          original: options.original ? 'true' : undefined,
          version: options.versionId ?? undefined,
        }),
      /** Downloads the (archived or original) file to the cache, returns its URI. */
      downloadToCache: (
        id: number,
        filename: string,
        options: { original?: boolean; versionId?: number | null } = {},
      ) =>
        client.downloadToCache(documentPath(id, 'download'), filename, {
          original: options.original ? 'true' : undefined,
          version: options.versionId ?? undefined,
        }),
      /** PDF bytes of the preview (archive version if there is one). */
      previewBytes: (id: number, versionId?: number | null) =>
        client.fetchArrayBuffer(documentPath(id, 'preview'), { version: versionId ?? undefined }),

      /**
       * `POST /api/documents/post_document/` (multipart). Resolves with the
       * consume task id.
       */
      upload: (
        file: UploadFile,
        fields: PostDocumentFields = {},
        options: { onProgress?: (progress: UploadProgress) => void; signal?: AbortSignal } = {},
      ) => {
        const form = new FormData();
        form.append('document', filePart(file));
        appendPostDocumentFields(form, fields);
        return client.uploadMultipart<string>('/api/documents/post_document/', form, options);
      },
    },

    // --- versions -----------------------------------------------------------------------
    versions: {
      list: async (id: number): Promise<DocumentVersionInfo[]> =>
        (await client.get<PaperlessDocument>(documentPath(id), { fields: 'id,versions' })).versions ?? [],
      root: (id: number) => client.get<{ root_id: number }>(documentPath(id, 'root')),
      /** uploads a new version of a document (multipart) */
      upload: (
        id: number,
        file: UploadFile,
        versionLabel?: string,
        options: { onProgress?: (progress: UploadProgress) => void; signal?: AbortSignal } = {},
      ) => {
        const form = new FormData();
        form.append('document', filePart(file));
        if (versionLabel) form.append('version_label', versionLabel);
        return client.uploadMultipart<string>(documentPath(id, 'update_version'), form, options);
      },
      mergeAsVersions: (ids: number[], rootDocumentId: number, versionLabel?: string) =>
        client.post<BulkOperationResponse>('/api/documents/merge_as_versions/', {
          documents: ids,
          root_document_id: rootDocumentId,
          ...(versionLabel ? { version_label: versionLabel } : null),
          from_webui: true,
        }),
      rename: (rootDocumentId: number, versionId: number, versionLabel: string | null) =>
        client.patch<DocumentVersionInfo>(`/api/documents/${rootDocumentId}/versions/${versionId}/`, {
          version_label: versionLabel,
        }),
      delete: (rootDocumentId: number, versionId: number) =>
        client.request<VersionDeleteResponse>(`/api/documents/${rootDocumentId}/versions/${versionId}/`, {
          method: 'DELETE',
        }),
    },

    // --- bulk operations ------------------------------------------------------------------
    bulk: {
      edit: (selection: DocumentSelectionQuery | number[], method: DocumentBulkEditMethod, parameters: Record<string, unknown>) =>
        client.post<BulkOperationResponse>('/api/documents/bulk_edit/', {
          ...selectionBody(selection),
          method,
          parameters,
          from_webui: true,
        }),
      delete: (selection: DocumentSelectionQuery | number[]) =>
        client.post<BulkOperationResponse>('/api/documents/delete/', { ...selectionBody(selection), from_webui: true }),
      rotate: (selection: DocumentSelectionQuery | number[], degrees: 90 | 180 | 270, sourceMode: BulkEditSourceMode = 'latest_version') =>
        client.post<BulkOperationResponse>('/api/documents/rotate/', {
          ...selectionBody(selection),
          degrees,
          source_mode: sourceMode,
          from_webui: true,
        }),
      reprocess: (selection: DocumentSelectionQuery | number[]) =>
        client.post<BulkOperationResponse>('/api/documents/reprocess/', { ...selectionBody(selection), from_webui: true }),
      merge: (ids: number[], request: MergeDocumentsRequest = {}) =>
        client.post<BulkOperationResponse>('/api/documents/merge/', { documents: ids, ...request, from_webui: true }),
      selectionData: (selection: DocumentSelectionQuery | number[]) =>
        client.post<SelectionData>('/api/documents/selection_data/', selectionBody(selection)),
    },

    // --- taxonomies ---------------------------------------------------------------------------
    taxonomy: {
      listAll: <K extends TaxonomyKind>(kind: K, query: Query = {}) =>
        listAll<TaxonomyTypes[K]>(`/api/${kind}/`, { ordering: 'name', ...query }),
      list: <K extends TaxonomyKind>(kind: K, query: Query = {}) =>
        client.get<Results<TaxonomyTypes[K]>>(`/api/${kind}/`, query),
      get: <K extends TaxonomyKind>(kind: K, id: number) => client.get<TaxonomyTypes[K]>(`/api/${kind}/${id}/`),
      create: <K extends TaxonomyKind>(kind: K, body: Partial<TaxonomyTypes[K]>) =>
        client.post<TaxonomyTypes[K]>(`/api/${kind}/`, body),
      update: <K extends TaxonomyKind>(kind: K, id: number, body: Partial<TaxonomyTypes[K]>) =>
        client.patch<TaxonomyTypes[K]>(`/api/${kind}/${id}/`, body),
      delete: (kind: TaxonomyKind, id: number) => client.delete(`/api/${kind}/${id}/`),
    },
    savedViews: {
      listAll: () => listAll<SavedView>('/api/saved_views/'),
      get: (id: number) => client.get<SavedView>(`/api/saved_views/${id}/`),
      create: (body: Partial<SavedView>) => client.post<SavedView>('/api/saved_views/', body),
      update: (id: number, body: Partial<SavedView>) => client.patch<SavedView>(`/api/saved_views/${id}/`, body),
      delete: (id: number) => client.delete(`/api/saved_views/${id}/`),
    },

    // --- tasks -----------------------------------------------------------------------------------
    tasks: {
      list: (params: TaskListParams = {}) =>
        client.get<Results<PaperlessTask>>('/api/tasks/', { page: 1, page_size: 25, ordering: '-date_created', ...params }),
      /** pending and started tasks, newest first */
      active: () =>
        client.get<Results<PaperlessTask>>('/api/tasks/', {
          page: 1,
          page_size: 100,
          ordering: '-date_created',
          status: ['pending', 'started'],
        }),
      get: (id: number) => client.get<PaperlessTask>(`/api/tasks/${id}/`),
      statusCounts: (query: Query = {}) => client.get<PaperlessTaskStatusCounts>('/api/tasks/status_counts/', query),
      acknowledge: (ids: number[]) => client.post<{ result: number }>('/api/tasks/acknowledge/', { tasks: ids }),
      acknowledgeAll: () => client.post<{ result: number }>('/api/tasks/acknowledge/', { all: true }),
    },

    // --- trash -----------------------------------------------------------------------------------
    trash: {
      list: (page = 1, pageSize = 50) => client.get<Results<PaperlessDocument>>('/api/trash/', { page, page_size: pageSize }),
      restore: (ids: number[]) => client.post<TrashActionResponse>('/api/trash/', { action: 'restore', documents: ids }),
      /** without ids: the whole trash */
      empty: (ids?: number[]) =>
        client.post<TrashActionResponse>('/api/trash/', { action: 'empty', ...(ids ? { documents: ids } : null) }),
    },

    // --- search ----------------------------------------------------------------------------------
    search: {
      autocomplete: (term: string, limit = 10) =>
        client.get<string[]>('/api/search/autocomplete/', { term, limit }),
      global: (query: string, dbOnly = false) =>
        client.get<GlobalSearchResult>('/api/search/', { query, db_only: dbOnly ? 'true' : undefined }),
    },
  };
  return api;
}

export type PaperlessApi = ReturnType<typeof createPaperlessApi>;

/** Consume task id from the `post_document/` answer (a JSON string). */
export function taskIdFromUploadResponse(response: unknown): string | null {
  if (typeof response === 'string' && response) return response;
  if (response && typeof response === 'object' && typeof (response as { task_id?: unknown }).task_id === 'string') {
    return (response as { task_id: string }).task_id;
  }
  return null;
}

export { PaperlessApiError };
