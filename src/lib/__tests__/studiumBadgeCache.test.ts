/// <reference types="node" />
import { describe, it } from 'node:test';
import { expect } from '../../testing/expect';
import type { StudiumAssignmentBadge } from '../../studium/types';
import { StudiumBadgeCache } from '../studiumBadgeCache';

function badgeFor(document: number, label: string): StudiumAssignmentBadge {
  return {
    document,
    event: document * 10,
    label,
    number: document,
    series_code: 'M1',
    problem: null,
    source: 'metadata',
    hints: [],
    dismissed_hints: [],
  };
}

describe('StudiumBadgeCache', () => {
  it('fetches only newly added document IDs on pagination and caches negative hits', async () => {
    const cache = new StudiumBadgeCache();
    const scope = 'https://paperless.pi|alice';
    const fetchedBatches: number[][] = [];

    const fetcher = async (ids: number[]): Promise<StudiumAssignmentBadge[]> => {
      fetchedBatches.push(ids);
      // Only even IDs have a Studium assignment; odd IDs have none (cached as null)
      return ids.filter((id) => id % 2 === 0).map((id) => badgeFor(id, `VL ${id}`));
    };

    // Page 1: docs 1, 2, 3
    const page1 = await cache.ensure(scope, [1, 2, 3], 0, fetcher);
    expect(fetchedBatches).toEqual([[1, 2, 3]]);
    expect(page1.get(2)?.label).toBe('VL 2');
    expect(page1.has(1)).toBe(false);
    expect(page1.has(3)).toBe(false);

    // Page 2 appended: docs 1, 2, 3, 4, 5 -> must ONLY request [4, 5], NOT 1, 2, 3!
    const page2 = await cache.ensure(scope, [1, 2, 3, 4, 5], 0, fetcher);
    expect(fetchedBatches).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(page2.get(2)?.label).toBe('VL 2');
    expect(page2.get(4)?.label).toBe('VL 4');
    expect(page2.size).toBe(2);

    // Calling again for subset [2, 3, 4] triggers 0 requests
    const cached = await cache.ensure(scope, [2, 3, 4], 0, fetcher);
    expect(fetchedBatches.length).toBe(2);
    expect(cached.size).toBe(2);
  });

  it('deduplicates concurrent in-flight badge requests for overlapping IDs', async () => {
    const cache = new StudiumBadgeCache();
    const scope = 'https://paperless.pi|alice';
    const calls: number[][] = [];
    let resolveFirst!: (badges: StudiumAssignmentBadge[]) => void;

    const p1 = cache.ensure(
      scope,
      [10, 20],
      0,
      (ids) => {
        calls.push(ids);
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      },
    );

    // Second caller overlaps on 20 and adds 30: must only fetch [30] while waiting on [20]
    const p2 = cache.ensure(scope, [20, 30], 0, async (ids) => {
      calls.push(ids);
      return [badgeFor(30, 'VL 30')];
    });

    resolveFirst([badgeFor(10, 'VL 10'), badgeFor(20, 'VL 20')]);
    const [m1, m2] = await Promise.all([p1, p2]);

    expect(calls).toEqual([[10, 20], [30]]);
    expect(m1.get(10)?.label).toBe('VL 10');
    expect(m1.get(20)?.label).toBe('VL 20');
    expect(m2.get(20)?.label).toBe('VL 20');
    expect(m2.get(30)?.label).toBe('VL 30');
  });

  it('keeps previous snapshot during revision bumps (SWR) and revalidates fresh data', async () => {
    const cache = new StudiumBadgeCache();
    const scope = 'https://paperless.pi|alice';

    await cache.ensure(scope, [1], 0, async () => [badgeFor(1, 'VL 1')]);
    expect(cache.snapshot(scope, [1]).get(1)?.label).toBe('VL 1');

    // Revision bumped to 1: snapshot still shows VL 1 immediately, but staleOrMissingIds reports [1]
    expect(cache.staleOrMissingIds(scope, [1], 1)).toEqual([1]);
    expect(cache.snapshot(scope, [1]).get(1)?.label).toBe('VL 1');

    const refreshed = await cache.ensure(scope, [1], 1, async () => [badgeFor(1, 'VL 1 (neu)')]);
    expect(refreshed.get(1)?.label).toBe('VL 1 (neu)');
    expect(cache.staleOrMissingIds(scope, [1], 1)).toEqual([]);
  });

  it('isolates scopes and clears cleanly on logout', async () => {
    const cache = new StudiumBadgeCache();
    await cache.ensure('serverA|alice', [5], 0, async () => [badgeFor(5, 'A5')]);
    await cache.ensure('serverB|bob', [5], 0, async () => [badgeFor(5, 'B5')]);

    expect(cache.snapshot('serverA|alice', [5]).get(5)?.label).toBe('A5');
    expect(cache.snapshot('serverB|bob', [5]).get(5)?.label).toBe('B5');

    cache.clearScope('serverA|alice');
    expect(cache.snapshot('serverA|alice', [5]).size).toBe(0);
    expect(cache.snapshot('serverB|bob', [5]).get(5)?.label).toBe('B5');
  });
});
