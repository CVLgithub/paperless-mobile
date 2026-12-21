/**
 * Pure helpers to follow background work through `/api/tasks/` (the app has
 * no websocket): uploads (`post_document` -> consume task) and server merges
 * (merge task -> consume task of `<ids>_merged.pdf`).
 * Port of the polling part of paperless-ngx/src-ui/src/app/services/merge-workflow.service.ts.
 */
import type { PaperlessTask } from '../api/types';

export const MERGE_TIMEOUT_MS = 90_000;
export const UPLOAD_PROCESSING_TIMEOUT_MS = 180_000;
export const TASK_POLL_MS = 1_500;

export type MergePhase = 'merging' | 'ocr' | 'archiving' | 'completed' | 'error';

export interface MergeProgress {
  phase: MergePhase;
  /** 0..100, never decreasing (see `advance`) */
  progress: number;
  documentId?: number;
  errorMessage?: string;
}

/** File name the server gives a merged document (`1_2_3_merged.pdf`). */
export function buildExpectedMergedFilename(documentIds: number[]): string {
  return `${documentIds.join('_').slice(0, 100)}_merged.pdf`;
}

/** First related document id of a task (also the legacy `related_document`). */
export function extractRelatedDocumentId(task: PaperlessTask): number | null {
  if (Array.isArray(task.related_document_ids) && task.related_document_ids.length > 0) {
    const id = Number(task.related_document_ids[0]);
    if (Number.isFinite(id) && id > 0) return id;
  }
  const legacy = task.related_document;
  if (legacy !== null && legacy !== undefined && legacy !== '') {
    const id = Number(legacy);
    if (Number.isFinite(id) && id > 0) return id;
  }
  return null;
}

/** Error text of a failed task, `null` if none. */
export function extractTaskError(task: PaperlessTask): string | null {
  const data = task.result_data;
  const candidate = data ? (data.error ?? data.message ?? data.result) : task.result;
  return typeof candidate === 'string' && candidate.trim().length > 0 ? candidate : null;
}

export function isTaskFailed(task: PaperlessTask): boolean {
  return task.status === 'failure' || task.status === 'revoked';
}

/** The consume task of a merge result: right file name, created after the start. */
export function matchesConsumeTask(task: PaperlessTask, expectedFilename: string, startedAtMs: number): boolean {
  if (task.task_type !== 'consume_file') return false;
  const filename = (task.input_data?.filename as string | undefined) ?? task.task_file_name;
  if (filename !== expectedFilename) return false;
  if (!task.date_created) return true;
  const created = new Date(task.date_created).getTime();
  return Number.isNaN(created) || created >= startedAtMs;
}

/** Applies a partial update, the progress never goes back. */
export function advance(current: MergeProgress, next: Partial<MergeProgress>): MergeProgress {
  return { ...current, ...next, progress: Math.max(current.progress, next.progress ?? current.progress) };
}

/**
 * One polling step of the two-stage merge: stage 1 is the merge task itself
 * (it may already name the new document), stage 2 the consume task of the
 * merged file. `ocrStartedAtMs` is when stage 2 began (`null` before).
 */
export function mergeStep(
  current: MergeProgress,
  tasks: PaperlessTask[],
  options: { mergeTaskId?: string | null; expectedFilename: string; startedAtMs: number; ocrStartedAtMs: number | null; nowMs: number },
): { state: MergeProgress; ocrStartedAtMs: number | null } {
  let state = current;
  let ocrStartedAtMs = options.ocrStartedAtMs;
  const markOcr = () => {
    ocrStartedAtMs ??= options.nowMs;
    return ocrStartedAtMs;
  };

  if (options.mergeTaskId) {
    const mergeTask = tasks.find((t) => t.task_id === options.mergeTaskId);
    if (mergeTask) {
      if (isTaskFailed(mergeTask)) {
        return {
          state: { ...state, phase: 'error', errorMessage: extractTaskError(mergeTask) ?? 'Beim Zusammenführen der Dokumente ist ein Fehler aufgetreten.' },
          ocrStartedAtMs,
        };
      }
      const direct = extractRelatedDocumentId(mergeTask);
      if (mergeTask.status === 'success' && direct) {
        return { state: { ...advance(state, { progress: 100 }), phase: 'completed', documentId: direct }, ocrStartedAtMs };
      }
      if (mergeTask.status === 'success') {
        markOcr();
        state = advance(state, { phase: 'ocr', progress: 48 });
      }
    }
  }

  const consume = tasks.find((t) => matchesConsumeTask(t, options.expectedFilename, options.startedAtMs));
  if (!consume) return { state, ocrStartedAtMs };
  if (isTaskFailed(consume)) {
    return {
      state: { ...state, phase: 'error', errorMessage: extractTaskError(consume) ?? 'Die Verarbeitung des zusammengeführten Dokuments ist fehlgeschlagen.' },
      ocrStartedAtMs,
    };
  }
  if (consume.status === 'success') {
    const id = extractRelatedDocumentId(consume);
    if (id) return { state: { ...advance(state, { progress: 100 }), phase: 'completed', documentId: id }, ocrStartedAtMs };
    return { state, ocrStartedAtMs };
  }
  const since = markOcr();
  state =
    options.nowMs - since > 2_000
      ? advance(state, { phase: 'archiving', progress: 80 })
      : advance(state, { phase: 'ocr', progress: 58 });
  return { state, ocrStartedAtMs };
}

export const MERGE_PHASE_LABELS: Record<MergePhase, string> = {
  merging: 'Dokumente werden zusammengeführt …',
  ocr: 'Text wird erkannt …',
  archiving: 'Wird archiviert …',
  completed: 'Fertig',
  error: 'Fehlgeschlagen',
};

/** Result of a consume task after an upload: done with id, failed, or still running. */
export function uploadTaskOutcome(
  task: PaperlessTask | undefined,
): { state: 'running' } | { state: 'done'; documentId: number | null; duplicate: boolean } | { state: 'error'; message: string } {
  if (!task || task.status === 'pending' || task.status === 'started') return { state: 'running' };
  if (isTaskFailed(task)) {
    const message = extractTaskError(task) ?? 'Die Verarbeitung ist fehlgeschlagen.';
    return { state: 'error', message: /duplicate|bereits vorhanden/i.test(message) ? 'Dieses Dokument ist bereits vorhanden.' : message };
  }
  return { state: 'done', documentId: extractRelatedDocumentId(task), duplicate: false };
}
