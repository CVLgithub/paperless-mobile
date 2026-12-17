import { useEffect, useMemo, useState } from 'react';
import { appStudiumBadgeCache } from '../../lib/studiumBadgeCache';
import { useRevision } from '../../state/AppStateContext';
import { useApi, useSessionScope } from '../../state/AuthContext';
import type { StudiumAssignmentBadge } from '../../studium/types';

function sameBadgeMap(
  a: Map<number, StudiumAssignmentBadge>,
  b: Map<number, StudiumAssignmentBadge>,
): boolean {
  if (a.size !== b.size) return false;
  for (const [id, badge] of a) {
    if (b.get(id) !== badge) return false;
  }
  return true;
}

/**
 * Studium badges of the visible documents with incremental session-scoped
 * caching:
 * - Already-loaded IDs (including documents without a Studium badge) are served
 *   immediately from memory without re-requesting them on pagination or tab
 *   switches.
 * - Only missing or invalidated IDs are requested from
 *   `GET /api/studium/assignments/?documents=…` (batched in chunks of 200) and
 *   deduplicated across concurrent callers.
 */
export function useStudiumBadges(documentIds: readonly number[]): Map<number, StudiumAssignmentBadge> {
  const { studium } = useApi();
  const scope = useSessionScope();
  const studiumRevision = useRevision('studium');
  const documentsRevision = useRevision('documents');
  const combinedRevision = studiumRevision * 100_000 + documentsRevision;

  const uniqueIds = useMemo(() => Array.from(new Set(documentIds)), [documentIds]);
  const key = useMemo(() => [...uniqueIds].sort((a, b) => a - b).join(','), [uniqueIds]);

  const [state, setState] = useState<{ key: string; badges: Map<number, StudiumAssignmentBadge> }>(() => ({
    key,
    badges: scope && uniqueIds.length ? appStudiumBadgeCache.snapshot(scope, uniqueIds) : new Map(),
  }));

  useEffect(() => {
    if (!key || !scope) return;
    const ids = key.split(',').map(Number);
    // Avoid network calls entirely if every ID is already cached for the current revision;
    // the derived snapshot below already returns the cached map synchronously.
    if (appStudiumBadgeCache.staleOrMissingIds(scope, ids, combinedRevision).length === 0) {
      return;
    }

    let alive = true;
    void appStudiumBadgeCache
      .ensure(scope, ids, combinedRevision, (toFetch) => studium.assignments(toFetch))
      .then((badges) => {
        if (!alive) return;
        setState((prev) => (prev.key === key && sameBadgeMap(prev.badges, badges) ? prev : { key, badges }));
      });
    return () => {
      alive = false;
    };
  }, [key, scope, studium, combinedRevision]);

  return useMemo(() => {
    if (state.key === key) return state.badges;
    return scope && uniqueIds.length ? appStudiumBadgeCache.snapshot(scope, uniqueIds) : new Map();
  }, [state, key, scope, uniqueIds]);
}
