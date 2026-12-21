/**
 * Account-scoped Stale-While-Revalidate (SWR) response cache with:
 * - bounded in-memory LRU per session scope (`serverUrl|username`)
 * - in-flight request deduplication (concurrent callers share one promise)
 * - tag-based stale invalidation (keeps stale data for instant SWR display
 *   while forcing background revalidation, and prevents pre-invalidation
 *   in-flight fetches from overwriting newer mutations)
 * - optional debounced persistence to AsyncStorage for instant cold starts
 *
 * Pure TypeScript (no React Native / Expo imports) so `node --test` can cover
 * every cache rule directly.
 */

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface CacheOptions {
  /** Freshness window in milliseconds (default: 30_000). */
  staleTimeMs?: number;
  /** Logical tags for bulk invalidation (e.g. `['documents', 'studium']`). */
  tags?: readonly string[];
  /** Persist this entry across cold starts (default: false). */
  persist?: boolean;
}

export interface CacheFetchOptions extends CacheOptions {
  /** Skip freshness check and trigger a network request (still deduplicates concurrent forced calls). */
  force?: boolean;
}

export interface CacheSnapshot<T> {
  data: T;
  updatedAt: number;
  isStale: boolean;
}

interface CacheEntry<T = unknown> {
  data: T;
  updatedAt: number;
  staleTimeMs: number;
  tags: readonly string[];
  persist: boolean;
  stale: boolean;
}

interface PersistedEnvelope {
  v: 1;
  entries: {
    key: string;
    data: unknown;
    updatedAt: number;
    staleTimeMs: number;
    tags: string[];
  }[];
}

export interface ResponseCacheConfig {
  /** Maximum in-memory entries per scope (default: 240). */
  maxEntries?: number;
  /** Maximum persisted entries per scope (default: 32). */
  maxPersistedEntries?: number;
  /** Soft byte budget for the serialized persisted payload per scope (default: 1.5 MB). */
  maxPersistedBytes?: number;
  /** Maximum age of hydrated entries before discarding on cold start (default: 7 days). */
  maxHydrateAgeMs?: number;
  /** Debounce delay before flushing persisted entries to storage (default: 600 ms). */
  persistDebounceMs?: number;
  /** Clock function (injectable for deterministic tests). */
  now?: () => number;
}

const DEFAULT_STALE_TIME_MS = 30_000;
const DEFAULT_MAX_ENTRIES = 240;
const DEFAULT_MAX_PERSISTED_ENTRIES = 32;
const DEFAULT_MAX_PERSISTED_BYTES = 1_500_000;
const DEFAULT_MAX_HYDRATE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_PERSIST_DEBOUNCE_MS = 600;
const STORAGE_PREFIX = 'paperless:cache:v1:';

/** Deterministic non-cryptographic FNV-1a 32-bit hash for compact storage keys. */
export function stableHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** Normalized cache scope for one account on one Paperless server. */
export function cacheScopeKey(serverUrl: string, username: string): string {
  return `${serverUrl.replace(/\/+$/, '').toLowerCase()}|${username.trim().toLowerCase()}`;
}

/** Storage key used for persisting a scope's cold-start snapshot. */
export function persistedCacheKey(scope: string): string {
  return `${STORAGE_PREFIX}${stableHash(scope)}`;
}

interface ScopeBucket {
  entries: Map<string, CacheEntry>;
  inFlight: Map<string, { promise: Promise<unknown>; epoch: number; token: object }>;
  /** Bumped on clear or invalidation so pre-invalidation in-flight requests do not write stale data. */
  epoch: number;
  hydrated: boolean;
  hydrating: Promise<number> | null;
  persistTimer: ReturnType<typeof setTimeout> | null;
}

export class ResponseCache {
  private readonly maxEntries: number;
  private readonly maxPersistedEntries: number;
  private readonly maxPersistedBytes: number;
  private readonly maxHydrateAgeMs: number;
  private readonly persistDebounceMs: number;
  private readonly now: () => number;
  private readonly scopes = new Map<string, ScopeBucket>();
  private storage: KeyValueStorage | null = null;

  constructor(config: ResponseCacheConfig = {}) {
    this.maxEntries = config.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.maxPersistedEntries = config.maxPersistedEntries ?? DEFAULT_MAX_PERSISTED_ENTRIES;
    this.maxPersistedBytes = config.maxPersistedBytes ?? DEFAULT_MAX_PERSISTED_BYTES;
    this.maxHydrateAgeMs = config.maxHydrateAgeMs ?? DEFAULT_MAX_HYDRATE_AGE_MS;
    this.persistDebounceMs = config.persistDebounceMs ?? DEFAULT_PERSIST_DEBOUNCE_MS;
    this.now = config.now ?? (() => Date.now());
  }

  /** Attaches a persistent key-value backend (AsyncStorage in the app). */
  bindStorage(storage: KeyValueStorage | null): void {
    this.storage = storage;
  }

  private bucket(scope: string): ScopeBucket {
    let existing = this.scopes.get(scope);
    if (!existing) {
      existing = {
        entries: new Map(),
        inFlight: new Map(),
        epoch: 0,
        hydrated: false,
        hydrating: null,
        persistTimer: null,
      };
      this.scopes.set(scope, existing);
    }
    return existing;
  }

  /** Synchronously reads a cached entry and its staleness flag (touches LRU order). */
  get<T>(scope: string, key: string): CacheSnapshot<T> | null {
    const bucket = this.scopes.get(scope);
    if (!bucket) return null;
    const entry = bucket.entries.get(key);
    if (!entry) return null;
    // LRU touch: move to the end of the Map
    bucket.entries.delete(key);
    bucket.entries.set(key, entry);
    const age = this.now() - entry.updatedAt;
    const isStale = entry.stale || age >= entry.staleTimeMs;
    return { data: entry.data as T, updatedAt: entry.updatedAt, isStale };
  }

  /** Convenience shortcut returning cached data if present (fresh or stale). */
  peek<T>(scope: string, key: string): T | undefined {
    return this.get<T>(scope, key)?.data;
  }

  /** Stores a fresh entry in memory (and schedules debounced persistence when requested). */
  set<T>(scope: string, key: string, data: T, options: CacheOptions = {}): void {
    const bucket = this.bucket(scope);
    const existing = bucket.entries.get(key);
    const entry: CacheEntry<T> = {
      data,
      updatedAt: this.now(),
      staleTimeMs: options.staleTimeMs ?? existing?.staleTimeMs ?? DEFAULT_STALE_TIME_MS,
      tags: options.tags ?? existing?.tags ?? [],
      persist: options.persist ?? existing?.persist ?? false,
      stale: false,
    };
    bucket.entries.delete(key);
    bucket.entries.set(key, entry);
    this.evictOverflow(bucket);
    if (entry.persist) this.schedulePersist(scope, bucket);
  }

  /**
   * Returns fresh cached data immediately when available, otherwise runs
   * `fetcher` while deduplicating concurrent in-flight requests for the same
   * `(scope, key)`.
   */
  fetch<T>(scope: string, key: string, fetcher: () => Promise<T>, options: CacheFetchOptions = {}): Promise<T> {
    const bucket = this.bucket(scope);
    if (!options.force) {
      const snapshot = this.get<T>(scope, key);
      if (snapshot && !snapshot.isStale) {
        return Promise.resolve(snapshot.data);
      }
    }

    const active = bucket.inFlight.get(key);
    if (active && active.epoch === bucket.epoch) {
      return active.promise as Promise<T>;
    }

    const requestEpoch = bucket.epoch;
    const token = {};
    const promise = (async () => {
      try {
        const value = await fetcher();
        // Only write back if this scope has not been cleared/invalidated since the request began.
        if (this.scopes.get(scope) === bucket && bucket.epoch === requestEpoch) {
          this.set(scope, key, value, options);
        }
        return value;
      } finally {
        const current = bucket.inFlight.get(key);
        if (current && current.token === token) {
          bucket.inFlight.delete(key);
        }
      }
    })();

    bucket.inFlight.set(key, { promise, epoch: requestEpoch, token });
    return promise;
  }

  /** Removes a single key from a scope. */
  delete(scope: string, key: string): void {
    const bucket = this.scopes.get(scope);
    if (!bucket) return;
    const hadPersist = bucket.entries.get(key)?.persist ?? false;
    bucket.entries.delete(key);
    bucket.inFlight.delete(key);
    if (hadPersist) this.schedulePersist(scope, bucket);
  }

  /**
   * Marks all entries carrying at least one of `tags` as stale (default, keeps
   * cached data for instant SWR display) or evicts them completely.
   */
  invalidateTags(scope: string, tags: readonly string[], mode: 'stale' | 'evict' = 'stale'): void {
    const bucket = this.scopes.get(scope);
    if (!bucket || tags.length === 0) return;
    const tagSet = new Set(tags);
    // Advance epoch so any pre-mutation in-flight requests cannot overwrite post-mutation state.
    bucket.epoch += 1;
    let persistTouched = false;
    for (const [key, entry] of bucket.entries) {
      if (entry.tags.some((tag) => tagSet.has(tag))) {
        if (mode === 'evict') {
          bucket.entries.delete(key);
          if (entry.persist) persistTouched = true;
        } else {
          entry.stale = true;
        }
        bucket.inFlight.delete(key);
      }
    }
    if (persistTouched) this.schedulePersist(scope, bucket);
  }

  /** Clears all cached entries (memory + persisted storage) for one account scope. */
  async clearScope(scope: string, storage: KeyValueStorage | null = this.storage): Promise<void> {
    const bucket = this.scopes.get(scope);
    if (bucket) {
      bucket.epoch += 1;
      if (bucket.persistTimer) {
        clearTimeout(bucket.persistTimer);
        bucket.persistTimer = null;
      }
      bucket.entries.clear();
      bucket.inFlight.clear();
      this.scopes.delete(scope);
    }
    if (storage) {
      try {
        await storage.removeItem(persistedCacheKey(scope));
      } catch {
        // ignore storage cleanup errors
      }
    }
  }

  /** Clears all in-memory scopes (does not touch persistent storage unless cleared per scope). */
  clearMemory(): void {
    for (const bucket of this.scopes.values()) {
      bucket.epoch += 1;
      if (bucket.persistTimer) {
        clearTimeout(bucket.persistTimer);
        bucket.persistTimer = null;
      }
      bucket.entries.clear();
      bucket.inFlight.clear();
    }
    this.scopes.clear();
  }

  /**
   * Hydrates persisted cold-start entries for `scope` into memory.
   * Existing fresher entries already in memory are never overwritten.
   * Hydrated entries are marked stale so screens render instantly AND
   * revalidate fresh data in the background.
   */
  async hydrateScope(scope: string, storage: KeyValueStorage | null = this.storage): Promise<number> {
    const bucket = this.bucket(scope);
    if (bucket.hydrated || !storage) return 0;
    if (bucket.hydrating) return bucket.hydrating;

    const startEpoch = bucket.epoch;
    bucket.hydrating = (async () => {
      try {
        const raw = await storage.getItem(persistedCacheKey(scope));
        if (!raw || this.scopes.get(scope) !== bucket || bucket.epoch !== startEpoch) {
          bucket.hydrated = true;
          return 0;
        }
        const parsed = JSON.parse(raw) as Partial<PersistedEnvelope> | null;
        if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.entries)) {
          bucket.hydrated = true;
          return 0;
        }
        const cutoff = this.now() - this.maxHydrateAgeMs;
        let loaded = 0;
        for (const item of parsed.entries) {
          if (!item || typeof item.key !== 'string' || typeof item.updatedAt !== 'number') continue;
          if (item.updatedAt < cutoff) continue;
          // Never overwrite a newer in-memory entry that arrived before hydration finished.
          const existing = bucket.entries.get(item.key);
          if (existing && existing.updatedAt >= item.updatedAt) continue;
          bucket.entries.set(item.key, {
            data: item.data,
            updatedAt: item.updatedAt,
            staleTimeMs: typeof item.staleTimeMs === 'number' ? item.staleTimeMs : DEFAULT_STALE_TIME_MS,
            tags: Array.isArray(item.tags) ? item.tags.filter((t): t is string => typeof t === 'string') : [],
            persist: true,
            // Mark hydrated entries stale so SWR renders immediately and refreshes from the server.
            stale: true,
          });
          loaded += 1;
        }
        this.evictOverflow(bucket);
        bucket.hydrated = true;
        return loaded;
      } catch {
        bucket.hydrated = true;
        return 0;
      } finally {
        bucket.hydrating = null;
      }
    })();

    return bucket.hydrating;
  }

  /** Immediately serializes and writes persisted entries of `scope` to storage. */
  async flushPersist(scope: string, storage: KeyValueStorage | null = this.storage): Promise<void> {
    const bucket = this.scopes.get(scope);
    if (!bucket || !storage) return;
    if (bucket.persistTimer) {
      clearTimeout(bucket.persistTimer);
      bucket.persistTimer = null;
    }

    const persisted: PersistedEnvelope['entries'] = [];
    for (const [key, entry] of bucket.entries) {
      if (!entry.persist) continue;
      persisted.push({
        key,
        data: entry.data,
        updatedAt: entry.updatedAt,
        staleTimeMs: entry.staleTimeMs,
        tags: [...entry.tags],
      });
    }
    if (persisted.length === 0) {
      try {
        await storage.removeItem(persistedCacheKey(scope));
      } catch {
        // ignore
      }
      return;
    }

    // Keep the most recently updated/used entries within count and byte budgets.
    const trimmed = persisted.slice(-this.maxPersistedEntries);
    let payload = JSON.stringify({ v: 1, entries: trimmed } satisfies PersistedEnvelope);
    while (trimmed.length > 1 && payload.length > this.maxPersistedBytes) {
      trimmed.shift();
      payload = JSON.stringify({ v: 1, entries: trimmed } satisfies PersistedEnvelope);
    }
    if (payload.length > this.maxPersistedBytes) return;

    try {
      await storage.setItem(persistedCacheKey(scope), payload);
    } catch {
      // ignore storage quota errors
    }
  }

  /** Number of in-memory entries currently held for `scope` (useful for tests/diagnostics). */
  size(scope: string): number {
    return this.scopes.get(scope)?.entries.size ?? 0;
  }

  private evictOverflow(bucket: ScopeBucket): void {
    while (bucket.entries.size > this.maxEntries) {
      const oldestKey = bucket.entries.keys().next().value;
      if (oldestKey === undefined) break;
      bucket.entries.delete(oldestKey);
    }
  }

  private schedulePersist(scope: string, bucket: ScopeBucket): void {
    if (!this.storage) return;
    if (bucket.persistTimer) return;
    bucket.persistTimer = setTimeout(() => {
      bucket.persistTimer = null;
      void this.flushPersist(scope);
    }, this.persistDebounceMs);
  }
}

/** Shared app-wide SWR cache singleton (bound to AsyncStorage in AuthProvider). */
export const appResponseCache = new ResponseCache();
