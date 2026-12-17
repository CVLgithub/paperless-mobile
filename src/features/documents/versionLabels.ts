/** Labels of document versions (newest first, as the API delivers them). Pure. */
import type { DocumentVersionInfo } from '../../api/types';

/** `v3 · Aktuell`, `v1 · Original`, `v2`. */
export function versionDisplayLabel(versions: readonly Pick<DocumentVersionInfo, 'is_root'>[], index: number): string {
  const number = versions.length - index;
  const parts = [`v${number}`];
  if (index === 0) parts.push('Aktuell');
  else if (versions[index]?.is_root) parts.push('Original');
  return parts.join(' · ');
}

/** `v3`. */
export function versionNumber(versions: readonly unknown[], index: number): number {
  return versions.length - index;
}
