/** Pure presentation logic of the Aufgaben sheet (labels, filters, messages). */
import type { PaperlessTask, PaperlessTaskStatus } from '../../api/types';
import type { StatusTone } from '../../components/StatusBadge';

export type TaskFilter = 'all' | 'active' | 'failure' | 'success';

export const TASK_FILTERS: readonly { value: TaskFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'active', label: 'Aktiv' },
  { value: 'failure', label: 'Fehlgeschlagen' },
  { value: 'success', label: 'Abgeschlossen' },
];

export function statusesForFilter(filter: TaskFilter): PaperlessTaskStatus[] | undefined {
  switch (filter) {
    case 'active':
      return ['pending', 'started'];
    case 'failure':
      return ['failure'];
    case 'success':
      return ['success'];
    default:
      return undefined;
  }
}

export function isTaskActive(task: Pick<PaperlessTask, 'status'>): boolean {
  return task.status === 'pending' || task.status === 'started';
}

const STATUS_META: Record<PaperlessTaskStatus, { label: string; tone: StatusTone }> = {
  pending: { label: 'Ausstehend', tone: 'neutral' },
  started: { label: 'Läuft', tone: 'accent' },
  success: { label: 'Erfolgreich', tone: 'success' },
  failure: { label: 'Fehlgeschlagen', tone: 'danger' },
  revoked: { label: 'Abgebrochen', tone: 'warn' },
};

export function taskStatusMeta(task: Pick<PaperlessTask, 'status' | 'status_display'>): { label: string; tone: StatusTone } {
  return STATUS_META[task.status] ?? { label: task.status_display || String(task.status), tone: 'neutral' };
}

const TYPE_LABELS: Record<string, string> = {
  consume_file: 'Dokument verarbeiten',
  train_classifier: 'Klassifikator trainieren',
  sanity_check: 'Integritätsprüfung',
  mail_fetch: 'E-Mails abrufen',
  llm_index: 'KI-Index aktualisieren',
  empty_trash: 'Papierkorb leeren',
  check_workflows: 'Workflows prüfen',
  bulk_update: 'Dokumente aktualisieren',
  reprocess_document: 'Dokument neu verarbeiten',
  build_share_link: 'Freigabelink erstellen',
  bulk_delete: 'Dokumente löschen',
  apply_ai_suggestions: 'KI-Vorschläge anwenden',
};

export function taskTypeLabel(task: Pick<PaperlessTask, 'task_type' | 'task_type_display'>): string {
  return TYPE_LABELS[task.task_type] ?? (task.task_type_display || task.task_type);
}

export function taskFilename(task: Pick<PaperlessTask, 'input_data' | 'task_file_name'>): string | null {
  const value = task.input_data?.filename ?? task.task_file_name;
  return typeof value === 'string' && value.trim() ? value : null;
}

/** `0,4 s`, `42 s`, `3 Min. 5 s`, `1 Std. 12 Min.`; `null` if unknown. */
export function formatDuration(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return null;
  if (seconds > 0 && seconds < 9.95) return `${seconds.toFixed(1).replace('.', ',').replace(/,0$/, '')} s`;
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return total % 60 ? `${minutes} Min. ${total % 60} s` : `${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours} Std. ${minutes % 60} Min.` : `${hours} Std.`;
}

/** Readable result or error text of a task (`result_data`, legacy `result`), `null` if there is none. */
export function taskMessage(task: Pick<PaperlessTask, 'result_data' | 'result'>): string | null {
  const data = task.result_data;
  if (!data || Object.keys(data).length === 0) return task.result?.trim() || null;
  const lines: string[] = [];
  const add = (value: unknown) => {
    if (typeof value === 'string' && value.trim() && !lines.includes(value.trim())) lines.push(value.trim());
  };
  if (typeof data.error_type === 'string' && data.error_type && typeof data.error_message === 'string') {
    add(`${data.error_type}: ${data.error_message}`);
  } else {
    add(data.error_message);
  }
  add(data.error);
  add(data.reason);
  add(data.message);
  add(data.result);
  if (data.duplicate_of !== null && data.duplicate_of !== undefined) lines.push(`Duplikat von Dokument #${String(data.duplicate_of)}`);
  if (data.document_id !== null && data.document_id !== undefined) lines.push(`Dokument #${String(data.document_id)}`);
  add(data.traceback);
  if (lines.length) return lines.join('\n\n');
  return JSON.stringify(data, null, 2);
}
