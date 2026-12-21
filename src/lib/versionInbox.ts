/**
 * Version inbox ("Neue Versionen"): documents with more than one version,
 * newest version first, and which of them the user has not seen yet.
 * Port of paperless-ngx/src-ui/src/app/services/version-inbox.service.ts
 * (pure part). Storage is injected so the logic runs under `node --test`;
 * the app passes AsyncStorage (see `src/state/AppStateContext.tsx`).
 */
import type { DocumentVersionInfo, PaperlessDocument } from '../api/types';

export const VERSION_INBOX_STORAGE_KEY = 'paperless:version-inbox:readState';
export const VERSION_INBOX_FIELDS = 'id,title,modified,versions';
export const VERSION_INBOX_PAGE_SIZE = 50;

export interface VersionInboxReadState {
  /** document id (as string) -> latest version id the user has seen */
  seenVersionIds: Record<string, number>;
  /** epoch ms cutoff recorded by "Alle als gelesen markieren" */
  readAllBeforeMs?: number;
}

export interface VersionInboxEntry {
  documentId: number;
  title: string;
  versionCount: number;
  latestVersionId: number;
  latestVersionLabel: string | null;
  latestAdded: string | null;
  latestAddedMs: number;
  modified: string | null;
  modifiedMs: number;
}

export interface VersionInboxItem extends VersionInboxEntry {
  unread: boolean;
}

/** Minimal async key-value store (AsyncStorage fits). */
export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export function emptyReadState(): VersionInboxReadState {
  return { seenVersionIds: {} };
}

export function parseTimestampMs(value?: string | Date | null): number {
  if (!value) return 0;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

export function getDocumentVersionCount(doc?: Pick<PaperlessDocument, 'versions'> | null): number {
  return Array.isArray(doc?.versions) ? doc.versions.length : 0;
}

/** Newest version of a versioned document, `null` with fewer than two versions. */
export function getDocumentLatestVersion(
  doc?: Pick<PaperlessDocument, 'versions'> | null,
): DocumentVersionInfo | null {
  if (!Array.isArray(doc?.versions) || doc.versions.length <= 1) return null;
  return doc.versions[0] ?? null;
}

/** Entries of documents with more than one version, newest version first. */
export function extractVersionInboxEntries(
  documents: Pick<PaperlessDocument, 'id' | 'title' | 'modified' | 'versions'>[],
): VersionInboxEntry[] {
  const entries: VersionInboxEntry[] = [];
  for (const doc of documents ?? []) {
    if (!Array.isArray(doc.versions) || doc.versions.length <= 1) continue;
    const latest = doc.versions[0];
    if (!latest) continue;
    const latestAdded = latest.added ?? doc.modified ?? null;
    const modified = doc.modified ?? null;
    const rawLabel = latest.version_label?.trim();
    entries.push({
      documentId: doc.id,
      title: doc.title ?? '',
      versionCount: doc.versions.length,
      latestVersionId: latest.id,
      latestVersionLabel: rawLabel ? rawLabel : null,
      latestAdded,
      latestAddedMs: parseTimestampMs(latestAdded),
      modified,
      modifiedMs: parseTimestampMs(modified),
    });
  }
  entries.sort((a, b) => {
    if (b.latestAddedMs !== a.latestAddedMs) return b.latestAddedMs - a.latestAddedMs;
    if (b.modifiedMs !== a.modifiedMs) return b.modifiedMs - a.modifiedMs;
    return b.latestVersionId - a.latestVersionId;
  });
  return entries;
}

/**
 * Whether the newest version of a document is unread, in four steps:
 * 1. seen exactly this version -> read;
 * 2. seen an older version -> unread (a new one arrived);
 * 3. never seen, but added before the "mark all as read" cutoff -> read;
 * 4. otherwise -> unread.
 */
export function evaluateUnread(
  state: VersionInboxReadState,
  documentId: number,
  latestVersionId: number,
  latestAddedMs: number,
): boolean {
  const seenVersionId = state.seenVersionIds[String(documentId)];
  if (seenVersionId === latestVersionId) return false;
  if (seenVersionId !== undefined) return true;
  if (state.readAllBeforeMs != null && latestAddedMs > 0 && latestAddedMs <= state.readAllBeforeMs) {
    return false;
  }
  return true;
}

export function withUnread(entries: VersionInboxEntry[], state: VersionInboxReadState): VersionInboxItem[] {
  return entries.map((entry) => ({
    ...entry,
    unread: evaluateUnread(state, entry.documentId, entry.latestVersionId, entry.latestAddedMs),
  }));
}

export function countUnread(entries: VersionInboxEntry[], state: VersionInboxReadState): number {
  return withUnread(entries, state).filter((item) => item.unread).length;
}

/** Unread state of a single document (lists, detail). */
export function isDocumentUnread(
  state: VersionInboxReadState,
  doc?: Pick<PaperlessDocument, 'id' | 'versions' | 'modified'> | null,
): boolean {
  const latest = getDocumentLatestVersion(doc);
  if (!doc || !latest) return false;
  return evaluateUnread(state, doc.id, latest.id, parseTimestampMs(latest.added ?? doc.modified));
}

/** New state after opening a document; the same object if nothing changes. */
export function markAsRead(
  state: VersionInboxReadState,
  documentId: number,
  latestVersionId: number,
): VersionInboxReadState {
  const key = String(documentId);
  if (state.seenVersionIds[key] === latestVersionId) return state;
  return { ...state, seenVersionIds: { ...state.seenVersionIds, [key]: latestVersionId } };
}

/** Marks all loaded entries read and moves the cutoff to the newest of them. */
export function markAllAsRead(state: VersionInboxReadState, entries: VersionInboxEntry[]): VersionInboxReadState {
  const seenVersionIds: Record<string, number> = { ...state.seenVersionIds };
  let maxLatestAddedMs = state.readAllBeforeMs ?? 0;
  for (const item of entries) {
    seenVersionIds[String(item.documentId)] = item.latestVersionId;
    if (item.latestAddedMs > maxLatestAddedMs) maxLatestAddedMs = item.latestAddedMs;
  }
  return {
    seenVersionIds,
    ...(maxLatestAddedMs > 0 ? { readAllBeforeMs: maxLatestAddedMs } : {}),
  };
}

/** Parses stored JSON defensively (invalid parts are dropped). */
export function parseReadState(raw: string | null | undefined): VersionInboxReadState {
  if (!raw) return emptyReadState();
  try {
    const parsed = JSON.parse(raw) as Partial<VersionInboxReadState> | null;
    const seenVersionIds: Record<string, number> = {};
    if (parsed?.seenVersionIds && typeof parsed.seenVersionIds === 'object' && !Array.isArray(parsed.seenVersionIds)) {
      for (const [key, value] of Object.entries(parsed.seenVersionIds)) {
        if (typeof value === 'number' && Number.isFinite(value)) seenVersionIds[key] = value;
      }
    }
    const readAllBeforeMs =
      typeof parsed?.readAllBeforeMs === 'number' && Number.isFinite(parsed.readAllBeforeMs)
        ? parsed.readAllBeforeMs
        : undefined;
    return { seenVersionIds, ...(readAllBeforeMs !== undefined ? { readAllBeforeMs } : {}) };
  } catch {
    return emptyReadState();
  }
}

/** Storage key per server and user: read states must not leak between accounts. */
export function readStateKey(serverUrl: string, username: string): string {
  return `${VERSION_INBOX_STORAGE_KEY}:${serverUrl}:${username}`;
}

export async function loadReadState(storage: KeyValueStorage, key = VERSION_INBOX_STORAGE_KEY): Promise<VersionInboxReadState> {
  try {
    return parseReadState(await storage.getItem(key));
  } catch {
    return emptyReadState();
  }
}

export async function saveReadState(
  storage: KeyValueStorage,
  state: VersionInboxReadState,
  key = VERSION_INBOX_STORAGE_KEY,
): Promise<void> {
  try {
    await storage.setItem(key, JSON.stringify(state));
  } catch {
    // storage full or unavailable: the state lives on in memory
  }
}
