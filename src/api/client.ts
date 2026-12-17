/**
 * HTTP client for the Paperless REST API (version 10).
 *
 * - every request sends `Accept: application/json; version=10` and, with a
 *   session, `Authorization: Token <token>`;
 * - API paths always end with a slash (`/api/documents/`), checked in dev;
 * - JSON, FormData (multipart, with upload progress), text, ArrayBuffer and
 *   file downloads into the cache directory;
 * - every failure is a `PaperlessApiError` with a German `message`.
 */
import { File, Paths } from 'expo-file-system';

import {
  ACCEPT_HEADER,
  DEFAULT_TIMEOUT_MS,
  PaperlessApiError,
  assertApiPath,
  encodeQuery,
  messagesFromBody,
  statusMessage,
  type ApiSession,
  type Query,
} from './http';

export * from './http';

export type ResponseType = 'json' | 'text' | 'arrayBuffer' | 'none';

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Query;
  /** JSON body */
  body?: unknown;
  /** multipart body (takes precedence over `body`) */
  form?: FormData;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  responseType?: ResponseType;
  /** do not report 401 to the session (login probes) */
  skipUnauthorizedHandler?: boolean;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  /** 0..1, `null` while unknown */
  fraction: number | null;
}

export interface ApiClientOptions {
  getSession: () => ApiSession | null;
  /** called once per 401 answer of an authenticated request */
  onUnauthorized?: () => void;
}

export class ApiClient {
  private readonly options: ApiClientOptions;

  constructor(options: ApiClientOptions) {
    this.options = options;
  }

  get session(): ApiSession | null {
    return this.options.getSession();
  }

  get serverUrl(): string {
    const session = this.session;
    if (!session) throw new PaperlessApiError('network', 'Kein Server ausgewählt.', { url: '' });
    return session.serverUrl.replace(/\/+$/, '');
  }

  /** Absolute URL of an API path (`/api/documents/`) with query. */
  url(path: string, query?: Query): string {
    assertApiPath(path);
    if (/^https?:\/\//i.test(path)) return `${path}${encodeQuery(query)}`;
    return `${this.serverUrl}${path.startsWith('/') ? '' : '/'}${path}${encodeQuery(query)}`;
  }

  /** Headers for any request (also for images and downloads). */
  headers(extra?: Record<string, string>): Record<string, string> {
    const token = this.session?.token;
    return {
      Accept: ACCEPT_HEADER,
      ...(token ? { Authorization: `Token ${token}` } : null),
      ...extra,
    };
  }

  /** Only the auth header (for `<Image source={{ headers }}>`). */
  authHeaders(): Record<string, string> {
    const token = this.session?.token;
    return token ? { Authorization: `Token ${token}` } : {};
  }

  /** `fetch` with timeout, auth and Accept header; resolves for every HTTP status. */
  async fetchRaw(path: string, options: RequestOptions = {}): Promise<Response> {
    const url = this.url(path, options.query);
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onAbort);

    const headers = this.headers(options.headers);
    let body: BodyInit | undefined;
    if (options.form) {
      body = options.form;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    try {
      return await fetch(url, { method: options.method ?? 'GET', headers, body, signal: controller.signal });
    } catch {
      if (timedOut) {
        throw new PaperlessApiError('timeout', 'Der Server antwortet nicht (Zeitüberschreitung).', { url });
      }
      if (options.signal?.aborted) {
        throw new PaperlessApiError('aborted', 'Abgebrochen.', { url });
      }
      throw new PaperlessApiError(
        'network',
        'Server nicht erreichbar. Prüfe die Verbindung (WLAN/Tailscale) und die Server-Adresse.',
        { url },
      );
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
    }
  }

  /** Request with error handling; parses the answer per `responseType` (default JSON). */
  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const response = await this.fetchRaw(path, options);
    const url = response.url || path;

    if (!response.ok) {
      const body = await readBody(response);
      if (response.status === 401 && !options.skipUnauthorizedHandler && this.session?.token) {
        this.options.onUnauthorized?.();
      }
      const messages = messagesFromBody(body);
      const message =
        response.status === 401 || response.status >= 500 || messages.length === 0
          ? statusMessage(response.status)
          : messages.join(' ');
      throw new PaperlessApiError('http', message, { status: response.status, body, url });
    }

    const type = options.responseType ?? 'json';
    if (type === 'none' || response.status === 204) return undefined as T;
    if (type === 'arrayBuffer') return (await response.arrayBuffer()) as T;
    const text = await response.text();
    if (type === 'text') return text as T;
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new PaperlessApiError(
        'parse',
        'Unerwartete Antwort vom Server (kein JSON). Ist die Adresse ein Paperless-Server?',
        { status: response.status, body: text.slice(0, 300), url },
      );
    }
  }

  get<T>(path: string, query?: Query, options: Omit<RequestOptions, 'method' | 'query'> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: 'GET', query });
  }

  post<T>(path: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: 'POST', body: body ?? {} });
  }

  put<T>(path: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: 'PUT', body: body ?? {} });
  }

  patch<T>(path: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return this.request<T>(path, { ...options, method: 'PATCH', body: body ?? {} });
  }

  delete<T = void>(path: string, options: Omit<RequestOptions, 'method'> = {}): Promise<T> {
    return this.request<T>(path, { responseType: 'none', ...options, method: 'DELETE' });
  }

  /**
   * Multipart upload via XMLHttpRequest (the only RN API with upload
   * progress). Resolves with the parsed JSON answer.
   */
  uploadMultipart<T>(
    path: string,
    form: FormData,
    options: { query?: Query; onProgress?: (progress: UploadProgress) => void; signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<T> {
    const url = this.url(path, options.query);
    const headers = this.headers();
    return new Promise<T>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
      xhr.timeout = options.timeoutMs ?? 5 * 60_000;
      if (options.onProgress && xhr.upload) {
        xhr.upload.onprogress = (event) => {
          options.onProgress?.({
            loaded: event.loaded,
            total: event.total,
            fraction: event.lengthComputable && event.total > 0 ? event.loaded / event.total : null,
          });
        };
      }
      const onAbort = () => xhr.abort();
      options.signal?.addEventListener('abort', onAbort);
      const cleanup = () => options.signal?.removeEventListener('abort', onAbort);
      xhr.onload = () => {
        cleanup();
        let body: unknown = xhr.responseText;
        try {
          body = xhr.responseText ? JSON.parse(xhr.responseText) : undefined;
        } catch {
          // keep text
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(body as T);
          return;
        }
        if (xhr.status === 401) this.options.onUnauthorized?.();
        const messages = messagesFromBody(body);
        reject(
          new PaperlessApiError('http', messages.length && xhr.status < 500 ? messages.join(' ') : statusMessage(xhr.status), {
            status: xhr.status,
            body,
            url,
          }),
        );
      };
      xhr.onerror = () => {
        cleanup();
        reject(new PaperlessApiError('network', 'Upload fehlgeschlagen: Server nicht erreichbar.', { url }));
      };
      xhr.ontimeout = () => {
        cleanup();
        reject(new PaperlessApiError('timeout', 'Upload abgebrochen: Zeitüberschreitung.', { url }));
      };
      xhr.onabort = () => {
        cleanup();
        reject(new PaperlessApiError('aborted', 'Upload abgebrochen.', { url }));
      };
      xhr.send(form);
    });
  }

  /**
   * Downloads an authenticated file into the cache directory and returns its
   * `file://` URI (for sharing, the PDF viewer, pdf-lib). When `reuseExisting`
   * is set and a non-empty file with the same name already exists, it is reused
   * directly without a network request.
   */
  async downloadToCache(
    path: string,
    filename: string,
    query?: Query,
    options: { reuseExisting?: boolean } = {},
  ): Promise<string> {
    const url = this.url(path, query);
    const safeName = sanitizeFilename(filename);
    const destination = new File(Paths.cache, safeName);
    if (options.reuseExisting && destination.exists && (typeof destination.size !== 'number' || destination.size > 0)) {
      return destination.uri;
    }
    try {
      if (destination.exists) destination.delete();
      const file = await File.downloadFileAsync(url, destination, {
        headers: this.headers({ Accept: '*/*; version=10' }),
        idempotent: true,
      });
      return file.uri;
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (/401/.test(message)) this.options.onUnauthorized?.();
      throw new PaperlessApiError('network', 'Die Datei konnte nicht geladen werden.', { url, body: message });
    }
  }

  /** Bytes of an authenticated file (e.g. a PDF for pdf-lib). */
  fetchArrayBuffer(path: string, query?: Query, timeoutMs = 120_000): Promise<ArrayBuffer> {
    return this.request<ArrayBuffer>(path, {
      query,
      headers: { Accept: '*/*; version=10' },
      responseType: 'arrayBuffer',
      timeoutMs,
    });
  }
}

async function readBody(response: Response): Promise<unknown> {
  try {
    const text = await response.text();
    if (!text) return undefined;
    const type = response.headers.get('content-type') ?? '';
    if (type.includes('json')) {
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    }
    return text;
  } catch {
    return undefined;
  }
}

/** File name safe for the cache directory (keeps umlauts, drops path separators). */
export function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[/\\?%*:|"<>\u0000-\u001f]/g, '_').trim();
  return cleaned.length ? cleaned.slice(0, 180) : 'dokument';
}
