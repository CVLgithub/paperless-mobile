/**
 * Session-scoped incremental cache for Studium assignment badges.
 *
 * Avoids re-fetching badges for already-loaded document IDs when paginating
 * (e.g. 40 → 80 → 120 docs) or switching tabs:
 * - Caches both positive badges and `null` (document has no Studium badge).
 * - Computes only missing or stale IDs per request and deduplicates in-flight IDs
 *   across concurrent callers (e.g. HomeScreen + DocumentsScreen).
 * - Keeps previous badges visible during revision-triggered background reloads (SWR).
 *
 * Pure TypeScript (no RN/Expo imports) for direct `node --test` coverage.
 */
import type { StudiumAssignmentBadge } from '../studium/types';

interface BadgeRecord {
  badge: StudiumAssignmentBadge | null;
  revision: number;
}

interface ScopeBadgeStore {
  records: Map<number, BadgeRecord>;
  inFlight: Map<number, { revision: number; promise: Promise<void>; token: object }>;
  epoch: number;
}

export class StudiumBadgeCache {
  private readonly scopes = new Map<string, ScopeBadgeStore>();

  private store(scope: string): ScopeBadgeStore {
    let existing = this.scopes.get(scope);
    if (!existing) {
      existing = { records: new Map(), inFlight: new Map(), epoch: 0 };
      this.scopes.set(scope, existing);
    }
    return existing;
  }

  /** Synchronously builds a badge map for `ids` from currently cached entries (fresh or stale). */
  snapshot(scope: string, ids: readonly number[]): Map<number, StudiumAssignmentBadge> {
    const result = new Map<number, StudiumAssignmentBadge>();
    const existing = this.scopes.get(scope);
    if (!existing) return result;
    for (const id of ids) {
      const record = existing.records.get(id);
      if (record?.badge) result.set(id, record.badge);
    }
    return result;
  }

  /** Returns deduplicated IDs that are either uncached or older than `revision`. */
  staleOrMissingIds(scope: string, ids: readonly number[], revision: number): number[] {
    const existing = this.scopes.get(scope);
    const out: number[] = [];
    const seen = new Set<number>();
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const record = existing?.records.get(id);
      if (!record || record.revision !== revision) {
        out.push(id);
      }
    }
    return out;
  }

  /**
   * Ensures every ID in `ids` is loaded for `revision`.
   * Only requests IDs that are not yet fresh at `revision` and not already in flight.
   */
  async ensure(
    scope: string,
    ids: readonly number[],
    revision: number,
    fetcher: (missingIds: number[]) => Promise<StudiumAssignmentBadge[]>,
  ): Promise<Map<number, StudiumAssignmentBadge>> {
    const needed = this.staleOrMissingIds(scope, ids, revision);
    if (needed.length === 0) {
      return this.snapshot(scope, ids);
    }

    const bucket = this.store(scope);
    const toFetch: number[] = [];
    const waitPromises = new Set<Promise<void>>();

    for (const id of needed) {
      const running = bucket.inFlight.get(id);
      if (running && running.revision === revision) {
        waitPromises.add(running.promise);
      } else {
        toFetch.push(id);
      }
    }

    if (toFetch.length > 0) {
      const fetchEpoch = bucket.epoch;
      const token = {};
      const promise = (async () => {
        try {
          const badges = await fetcher(toFetch);
          if (this.scopes.get(scope) !== bucket || bucket.epoch !== fetchEpoch) return;
          const byDoc = new Map<number, StudiumAssignmentBadge>();
          for (const badge of badges) {
            byDoc.set(badge.document, badge);
          }
          for (const id of toFetch) {
            bucket.records.set(id, { badge: byDoc.get(id) ?? null, revision });
          }
        } catch {
          // On failure (e.g. Studium not installed on server), leave previous records intact.
        } finally {
          for (const id of toFetch) {
            const current = bucket.inFlight.get(id);
            if (current && current.token === token) {
              bucket.inFlight.delete(id);
            }
          }
        }
      })();
      for (const id of toFetch) {
        bucket.inFlight.set(id, { revision, promise, token });
      }
      waitPromises.add(promise);
    }

    if (waitPromises.size > 0) {
      await Promise.all(waitPromises);
    }

    return this.snapshot(scope, ids);
  }

  /** Clears all cached badges for one session scope (e.g. on logout). */
  clearScope(scope: string): void {
    const bucket = this.scopes.get(scope);
    if (!bucket) return;
    bucket.epoch += 1;
    bucket.records.clear();
    bucket.inFlight.clear();
    this.scopes.delete(scope);
  }

  /** Clears every session scope. */
  clearAll(): void {
    for (const bucket of this.scopes.values()) {
      bucket.epoch += 1;
      bucket.records.clear();
      bucket.inFlight.clear();
    }
    this.scopes.clear();
  }
}

export const appStudiumBadgeCache = new StudiumBadgeCache();
