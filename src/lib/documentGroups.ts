/**
 * Port of paperless-ngx/src-ui/src/app/components/redesign/redesign-document-groups.ts:
 * "Heute hinzugefügt" / "Diese Woche" / "Älter" sections of document lists.
 */
import type { PaperlessDocument } from '../api/types';

export type DocumentGroupKey = 'today' | 'week' | 'older' | 'all';

export interface DocumentTimeGroup<T extends Pick<PaperlessDocument, 'added' | 'created'> = PaperlessDocument> {
  key: DocumentGroupKey;
  label: string;
  documents: T[];
}

/** Sort fields that group by date; `null`/empty = the default (`-created`). */
export function isDateSortField(sortField: string | null | undefined): boolean {
  if (!sortField) return true;
  const field = sortField.replace(/^-/, '');
  return ['created', 'added', 'modified', 'created_date'].includes(field);
}

/**
 * Splits a (sorted) page of documents by when they were added. Non-date
 * sort fields give one flat group (key `all`, empty label).
 */
export function groupDocumentsByRecency<T extends Pick<PaperlessDocument, 'added' | 'created'>>(
  documents: T[],
  sortField: string | null | undefined,
  now: Date = new Date(),
): DocumentTimeGroup<T>[] {
  if (!isDateSortField(sortField)) {
    return [{ key: 'all', label: '', documents }];
  }

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;

  const todayDocs: T[] = [];
  const weekDocs: T[] = [];
  const olderDocs: T[] = [];

  for (const doc of documents) {
    const rawDate = doc.added ?? doc.created;
    const ts = rawDate ? new Date(rawDate).getTime() : 0;
    if (ts >= startOfToday) {
      todayDocs.push(doc);
    } else if (ts >= startOfWeek) {
      weekDocs.push(doc);
    } else {
      olderDocs.push(doc);
    }
  }

  const groups: DocumentTimeGroup<T>[] = [];
  if (todayDocs.length > 0) groups.push({ key: 'today', label: 'Heute hinzugefügt', documents: todayDocs });
  if (weekDocs.length > 0) groups.push({ key: 'week', label: 'Diese Woche', documents: weekDocs });
  if (olderDocs.length > 0) groups.push({ key: 'older', label: 'Älter', documents: olderDocs });
  return groups;
}
