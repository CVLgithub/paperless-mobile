/**
 * Pure HTTP helpers of the API layer (no native imports, usable under
 * `node --test`): constants, the error type, DRF error messages, query strings.
 */
export const API_VERSION = 10;
export const ACCEPT_HEADER = `application/json; version=${API_VERSION}`;
export const DEFAULT_TIMEOUT_MS = 30_000;

export type QueryValue = string | number | boolean | null | undefined | readonly (string | number)[];
export type Query = Record<string, QueryValue>;

export interface ApiSession {
  serverUrl: string;
  token: string | null;
}

export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'aborted' | 'parse';

export class PaperlessApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  /** parsed JSON body (DRF errors) or text */
  readonly body: unknown;
  readonly url: string;

  constructor(kind: ApiErrorKind, message: string, options: { status?: number; body?: unknown; url: string }) {
    super(message);
    this.name = 'PaperlessApiError';
    this.kind = kind;
    this.status = options.status ?? 0;
    this.body = options.body;
    this.url = options.url;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }
}

export function isPaperlessApiError(error: unknown): error is PaperlessApiError {
  return error instanceof PaperlessApiError;
}

/** Collects the messages of a DRF error body (`detail`, `non_field_errors`, field errors). */
export function messagesFromBody(body: unknown): string[] {
  const messages: string[] = [];
  const collect = (value: unknown, prefix = '') => {
    if (Array.isArray(value)) {
      value.forEach((v) => collect(v, prefix));
    } else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        collect(inner, key === 'detail' || key === 'non_field_errors' || key === 'error' ? prefix : key);
      }
    } else if (value !== null && value !== undefined && value !== '') {
      messages.push(prefix ? `${prefix}: ${String(value)}` : String(value));
    }
  };
  if (typeof body === 'string') {
    if (body.length < 300 && !/<html|<!doctype/i.test(body)) messages.push(body);
  } else {
    collect(body);
  }
  return messages;
}

export function statusMessage(status: number): string {
  if (status === 400) return 'Die Anfrage wurde vom Server abgelehnt.';
  if (status === 401) return 'Die Anmeldung ist abgelaufen. Bitte melde dich erneut an.';
  if (status === 403) return 'Dafür fehlt dir die Berechtigung.';
  if (status === 404) return 'Nicht gefunden.';
  if (status === 409) return 'Konflikt: Der Eintrag wurde inzwischen geändert.';
  if (status === 413) return 'Die Datei ist zu groß für den Server.';
  if (status >= 500) return `Serverfehler (${status}). Bitte später erneut versuchen.`;
  return `Fehler ${status}.`;
}

/** German, user facing text for any error thrown by the API layer. */
export function describeApiError(error: unknown, fallback = 'Etwas ist schiefgelaufen.'): string {
  if (isPaperlessApiError(error)) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function encodeQuery(query: Query | undefined): string {
  if (!query) return '';
  const parts: string[] = [];
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    const values = Array.isArray(value) ? value : [value];
    for (const v of values as (string | number | boolean)[]) {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
    }
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export function assertApiPath(path: string): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__ && path.startsWith('/api/') && !path.endsWith('/')) {
    console.warn(`[api] Pfad ohne abschließenden Slash: ${path}`);
  }
}

/** `true` if a fetch Response carries JSON (old servers answer API paths with HTML). */
export function isJsonResponse(response: { headers: { get(name: string): string | null } }): boolean {
  return (response.headers.get('content-type') ?? '').toLowerCase().includes('application/json');
}
