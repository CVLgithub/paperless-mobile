import React from 'react';
import { StatusBadge } from '../../components';
import type { StudiumAssignmentBadge } from '../../studium/types';
import { activeHints } from '../../studium/utils';

/** `E1 · VL 11` of an assigned document, `Problem` in red, nothing otherwise. */
export function StudiumBadge({ badge }: { badge: StudiumAssignmentBadge | undefined }) {
  if (!badge) return null;
  if (badge.problem) return <StatusBadge label={badge.label ?? 'Studium-Problem'} tone="danger" icon="gap" />;
  if (!badge.event) return null;
  const hinted = activeHints(badge).length > 0;
  return <StatusBadge label={badge.label ?? 'Termin'} tone={hinted ? 'warn' : 'accent'} icon="studium" />;
}
