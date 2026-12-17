/**
 * Pure LRU index & deterministic cache-key helpers for cached preview files.
 * Kept free of Expo/RN imports so `node --test` can verify key isolation,
 * cache reuse, and byte/file-count LRU eviction directly.
 */
import { stableHash } from './responseCache';

export interface PreviewCacheKeyOptions {
  versionId?: number | null;
  original?: boolean;
  /** Revision discriminator (e.g. `doc.modified` or version checksum). */
  revision?: string | null;
  extension?: string | null;
}

export interface FileCacheEntry {
  filename: string;
  uri: string;
  sizeBytes: number;
  lastAccessedAt: number;
}

export interface FileCacheIndexConfig {
  /** Maximum total bytes across cached preview files (default: 80 MB). */
  maxBytes?: number;
  /** Maximum number of cached preview files (default: 40). */
  maxFiles?: number;
  /** Clock function (injectable for tests). */
  now?: () => number;
}

export const DEFAULT_PREVIEW_CACHE_MAX_BYTES = 80 * 1024 * 1024;
export const DEFAULT_PREVIEW_CACHE_MAX_FILES = 40;

/** Extracts a safe lowercase extension from a filename (defaults to `pdf`). */
export function normalizeExtension(extensionOrFilename: string | null | undefined, fallback = 'pdf'): string {
  const raw = (extensionOrFilename ?? '').trim();
  if (!raw) return fallback;
  const dot = raw.lastIndexOf('.');
  const candidate = (dot >= 0 ? raw.slice(dot + 1) : raw).toLowerCase().replace(/[^a-z0-9]/g, '');
  return candidate.length >= 1 && candidate.length <= 8 ? candidate : fallback;
}

/**
 * Deterministic cache filename scoped to `(accountScope, docId, versionId, original, revision)`.
 * Changing server, user, version, archive/original mode, or document modified timestamp
 * produces a new filename so stale PDFs are never served.
 */
export function previewCacheFilename(scope: string, docId: number, options: PreviewCacheKeyOptions = {}): string {
  const scopeTag = stableHash(scope);
  const ver = options.versionId ? `v${options.versionId}` : 'cur';
  const kind = options.original ? 'orig' : 'arch';
  const rev = options.revision ? stableHash(options.revision) : '0';
  const ext = normalizeExtension(options.extension, 'pdf');
  return `p-${scopeTag}-${docId}-${ver}-${kind}-${rev}.${ext}`;
}

export class FileCacheIndex {
  private readonly maxBytes: number;
  private readonly maxFiles: number;
  private readonly now: () => number;
  private readonly entries = new Map<string, FileCacheEntry>();
  private bytes = 0;

  constructor(config: FileCacheIndexConfig = {}) {
    this.maxBytes = config.maxBytes ?? DEFAULT_PREVIEW_CACHE_MAX_BYTES;
    this.maxFiles = config.maxFiles ?? DEFAULT_PREVIEW_CACHE_MAX_FILES;
    this.now = config.now ?? (() => Date.now());
  }

  get totalBytes(): number {
    return this.bytes;
  }

  get count(): number {
    return this.entries.size;
  }

  /** Looks up an entry and marks it most-recently-used. */
  touch(filename: string): FileCacheEntry | null {
    const existing = this.entries.get(filename);
    if (!existing) return null;
    existing.lastAccessedAt = this.now();
    this.entries.delete(filename);
    this.entries.set(filename, existing);
    return existing;
  }

  /** Checks whether `filename` is indexed without changing LRU order. */
  has(filename: string): boolean {
    return this.entries.has(filename);
  }

  /**
   * Inserts or updates an entry and returns any least-recently-used entries
   * evicted to satisfy `maxFiles` and `maxBytes`. The newly inserted entry is
   * never evicted even if it alone exceeds `maxBytes`.
   */
  put(filename: string, uri: string, sizeBytes: number): FileCacheEntry[] {
    const safeSize = Math.max(0, Math.floor(sizeBytes));
    const prev = this.entries.get(filename);
    if (prev) {
      this.bytes -= prev.sizeBytes;
      this.entries.delete(filename);
    }
    const entry: FileCacheEntry = {
      filename,
      uri,
      sizeBytes: safeSize,
      lastAccessedAt: this.now(),
    };
    this.entries.set(filename, entry);
    this.bytes += safeSize;
    return this.evict(filename);
  }

  /** Removes a single entry from the index. */
  remove(filename: string): boolean {
    const prev = this.entries.get(filename);
    if (!prev) return false;
    this.bytes -= prev.sizeBytes;
    this.entries.delete(filename);
    return true;
  }

  /**
   * Hydrates the index from files currently on disk (ordered oldest first by
   * `lastAccessedAt`) and returns any entries exceeding configured budgets.
   */
  hydrate(files: readonly FileCacheEntry[]): FileCacheEntry[] {
    this.entries.clear();
    this.bytes = 0;
    const ordered = [...files].sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
    for (const file of ordered) {
      const safeSize = Math.max(0, Math.floor(file.sizeBytes));
      this.entries.set(file.filename, { ...file, sizeBytes: safeSize });
      this.bytes += safeSize;
    }
    return this.evict(null);
  }

  /** Removes all entries and returns them. */
  clear(): FileCacheEntry[] {
    const all = Array.from(this.entries.values());
    this.entries.clear();
    this.bytes = 0;
    return all;
  }

  private evict(protectedFilename: string | null): FileCacheEntry[] {
    const evicted: FileCacheEntry[] = [];
    for (const [key, entry] of this.entries) {
      const overFiles = this.entries.size > this.maxFiles;
      const overBytes = this.bytes > this.maxBytes;
      if (!overFiles && !overBytes) break;
      if (key === protectedFilename) continue;
      this.entries.delete(key);
      this.bytes -= entry.sizeBytes;
      evicted.push(entry);
    }
    return evicted;
  }
}
