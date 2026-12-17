import { useEffect, useMemo, useState } from 'react';
import { useRevision } from '../../state/AppStateContext';
import { useApi } from '../../state/AuthContext';
import type { StudiumAssignmentBadge } from '../../studium/types';

/**
 * Studium badges of the visible documents, loaded in one batched request
 * (`GET /api/studium/assignments/?documents=…`, split by the API into 200s).
 * Failures (no Studium on the server) give an empty map.
 */
export function useStudiumBadges(documentIds: readonly number[]): Map<number, StudiumAssignmentBadge> {
  const { studium } = useApi();
  const studiumRevision = useRevision('studium');
  const documentsRevision = useRevision('documents');
  const key = useMemo(() => Array.from(new Set(documentIds)).sort((a, b) => a - b).join(','), [documentIds]);
  const [state, setState] = useState<{ key: string; badges: Map<number, StudiumAssignmentBadge> }>({ key: '', badges: new Map() });

  useEffect(() => {
    if (!key) return;
    let alive = true;
    const ids = key.split(',').map(Number);
    studium
      .assignments(ids)
      .then((badges) => {
        if (!alive) return;
        setState({ key, badges: new Map(badges.map((badge) => [badge.document, badge])) });
      })
      .catch(() => {
        if (alive) setState({ key, badges: new Map() });
      });
    return () => {
      alive = false;
    };
  }, [key, studium, studiumRevision, documentsRevision]);

  return state.badges;
}
