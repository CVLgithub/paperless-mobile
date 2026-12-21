/// <reference types="node" />
import { describe, it } from 'node:test';
import { expect } from '../../testing/expect';
import {
  ResponseCache,
  cacheScopeKey,
  persistedCacheKey,
  type KeyValueStorage,
} from '../responseCache';

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value);
    },
    removeItem: async (key) => {
      data.delete(key);
    },
  };
}

describe('ResponseCache', () => {
  it('serves fresh entries without re-fetching and marks entries stale after staleTimeMs', async () => {
    let clock = 1_000;
    const cache = new ResponseCache({ now: () => clock });
    const scope = cacheScopeKey('https://paperless.pi/', 'Alice');

    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      return { count: calls };
    };

    const first = await cache.fetch(scope, 'docs:1', fetcher, { staleTimeMs: 5_000, tags: ['documents'] });
    expect(first).toEqual({ count: 1 });
    expect(calls).toBe(1);
    expect(cache.get(scope, 'docs:1')?.isStale).toBe(false);

    // Within freshness window: served directly from memory
    clock += 3_000;
    const second = await cache.fetch(scope, 'docs:1', fetcher, { staleTimeMs: 5_000, tags: ['documents'] });
    expect(second).toEqual({ count: 1 });
    expect(calls).toBe(1);

    // After staleTimeMs: peek still returns stale data while fetch revalidates
    clock += 3_000;
    const snap = cache.get<{ count: number }>(scope, 'docs:1');
    expect(snap?.data).toEqual({ count: 1 });
    expect(snap?.isStale).toBe(true);

    const third = await cache.fetch(scope, 'docs:1', fetcher, { staleTimeMs: 5_000, tags: ['documents'] });
    expect(third).toEqual({ count: 2 });
    expect(calls).toBe(2);
  });

  it('deduplicates concurrent in-flight requests for the same scope and key', async () => {
    const cache = new ResponseCache();
    const scope = cacheScopeKey('https://paperless.pi', 'alice');
    let calls = 0;
    let release!: (value: string) => void;
    const fetcher = () => {
      calls += 1;
      return new Promise<string>((resolve) => {
        release = resolve;
      });
    };

    const p1 = cache.fetch(scope, 'shared', fetcher);
    const p2 = cache.fetch(scope, 'shared', fetcher);
    expect(calls).toBe(1);

    release('payload');
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe('payload');
    expect(r2).toBe('payload');
  });

  it('isolates data completely between accounts and servers', async () => {
    const cache = new ResponseCache();
    const scopeA = cacheScopeKey('https://paperless.pi', 'alice');
    const scopeB = cacheScopeKey('https://paperless.pi', 'bob');
    const scopeC = cacheScopeKey('http://100.120.88.96:8091', 'alice');

    cache.set(scopeA, 'taxonomy:all', ['A']);
    cache.set(scopeB, 'taxonomy:all', ['B']);
    cache.set(scopeC, 'taxonomy:all', ['C']);

    expect(cache.peek<string[]>(scopeA, 'taxonomy:all')).toEqual(['A']);
    expect(cache.peek<string[]>(scopeB, 'taxonomy:all')).toEqual(['B']);
    expect(cache.peek<string[]>(scopeC, 'taxonomy:all')).toEqual(['C']);

    await cache.clearScope(scopeA);
    expect(cache.peek(scopeA, 'taxonomy:all')).toBeUndefined();
    expect(cache.peek<string[]>(scopeB, 'taxonomy:all')).toEqual(['B']);
    expect(cache.peek<string[]>(scopeC, 'taxonomy:all')).toEqual(['C']);
  });

  it('keeps stale data on tag invalidation for SWR and blocks pre-invalidation writes', async () => {
    const cache = new ResponseCache();
    const scope = cacheScopeKey('https://paperless.pi', 'alice');

    cache.set(scope, 'doc:1', { title: 'v1' }, { staleTimeMs: 60_000, tags: ['documents'] });
    cache.set(scope, 'studium:cal', { week: 1 }, { staleTimeMs: 60_000, tags: ['studium'] });

    // Start an in-flight request before invalidation
    let finishOld!: (val: { title: string }) => void;
    const oldPromise = cache.fetch(
      scope,
      'doc:1',
      () => new Promise<{ title: string }>((resolve) => { finishOld = resolve; }),
      { force: true, tags: ['documents'], staleTimeMs: 60_000 },
    );

    // Mutate & invalidate documents tag while old request is still running
    cache.invalidateTags(scope, ['documents'], 'stale');
    expect(cache.get<{ title: string }>(scope, 'doc:1')?.data).toEqual({ title: 'v1' });
    expect(cache.get(scope, 'doc:1')?.isStale).toBe(true);
    // Unrelated tag stays fresh
    expect(cache.get(scope, 'studium:cal')?.isStale).toBe(false);

    // Post-invalidation fetch starts a fresh request rather than reusing the old pre-mutation one
    const fresh = await cache.fetch(scope, 'doc:1', async () => ({ title: 'v2' }), {
      tags: ['documents'],
      staleTimeMs: 60_000,
    });
    expect(fresh).toEqual({ title: 'v2' });

    // When the old request eventually resolves, it must NOT overwrite v2
    finishOld({ title: 'stale-v1' });
    await oldPromise;
    expect(cache.peek<{ title: string }>(scope, 'doc:1')).toEqual({ title: 'v2' });

    // Evict mode deletes matching keys completely
    cache.invalidateTags(scope, ['documents'], 'evict');
    expect(cache.peek(scope, 'doc:1')).toBeUndefined();
  });

  it('evicts least-recently-used entries when exceeding maxEntries', () => {
    const cache = new ResponseCache({ maxEntries: 2 });
    const scope = cacheScopeKey('https://paperless.pi', 'alice');

    cache.set(scope, 'a', 1);
    cache.set(scope, 'b', 2);
    // Touch 'a' so 'b' becomes least-recently-used
    expect(cache.peek<number>(scope, 'a')).toBe(1);
    cache.set(scope, 'c', 3);

    expect(cache.size(scope)).toBe(2);
    expect(cache.peek<number>(scope, 'a')).toBe(1);
    expect(cache.peek<number>(scope, 'b')).toBeUndefined();
    expect(cache.peek<number>(scope, 'c')).toBe(3);
  });

  it('persists marked entries and hydrates them as stale for instant cold starts', async () => {
    let clock = 10_000;
    const storage = memoryStorage();
    const scope = cacheScopeKey('https://paperless.pi', 'alice');

    const writer = new ResponseCache({ now: () => clock, maxHydrateAgeMs: 60_000 });
    writer.set(scope, 'taxonomy:all', { tags: [1, 2] }, { persist: true, tags: ['taxonomy'], staleTimeMs: 300_000 });
    writer.set(scope, 'ephemeral', { temp: true }, { persist: false });
    await writer.flushPersist(scope, storage);

    expect(storage.data.has(persistedCacheKey(scope))).toBe(true);

    // Cold-start instance hydrates persisted entries (marked stale so SWR revalidates)
    clock += 5_000;
    const reader = new ResponseCache({ now: () => clock, maxHydrateAgeMs: 60_000 });
    const hydratedCount = await reader.hydrateScope(scope, storage);
    expect(hydratedCount).toBe(1);
    const snap = reader.get<{ tags: number[] }>(scope, 'taxonomy:all');
    expect(snap?.data).toEqual({ tags: [1, 2] });
    expect(snap?.isStale).toBe(true);
    expect(reader.peek(scope, 'ephemeral')).toBeUndefined();

    // Clearing scope removes persisted storage as well
    await reader.clearScope(scope, storage);
    expect(storage.data.has(persistedCacheKey(scope))).toBe(false);
  });

  it('drops expired persisted entries on cold-start hydration', async () => {
    let clock = 10_000;
    const storage = memoryStorage();
    const scope = cacheScopeKey('https://paperless.pi', 'alice');

    const writer = new ResponseCache({ now: () => clock, maxHydrateAgeMs: 5_000 });
    writer.set(scope, 'old', { v: 1 }, { persist: true });
    await writer.flushPersist(scope, storage);

    clock += 10_000;
    const reader = new ResponseCache({ now: () => clock, maxHydrateAgeMs: 5_000 });
    const loaded = await reader.hydrateScope(scope, storage);
    expect(loaded).toBe(0);
    expect(reader.peek(scope, 'old')).toBeUndefined();
  });
});
