import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { describeApiError } from '../api/client';
import { taskIdFromUploadResponse } from '../api/paperless';
import { countProblems, type StudiumApiState } from '../api/studium';
import type { MergeDocumentsRequest, PaperlessDocument, PaperlessTask, PostDocumentFields, UploadFile } from '../api/types';
import { appResponseCache } from '../lib/responseCache';
import {
  MERGE_PHASE_LABELS,
  MERGE_TIMEOUT_MS,
  TASK_POLL_MS,
  UPLOAD_PROCESSING_TIMEOUT_MS,
  buildExpectedMergedFilename,
  mergeStep,
  uploadTaskOutcome,
  type MergeProgress,
} from '../lib/taskTracking';
import {
  VERSION_INBOX_FIELDS,
  VERSION_INBOX_PAGE_SIZE,
  emptyReadState,
  extractVersionInboxEntries,
  isDocumentUnread as isUnreadIn,
  loadReadState,
  markAllAsRead,
  markAsRead,
  readStateKey,
  saveReadState,
  withUnread,
  type VersionInboxEntry,
  type VersionInboxItem,
  type VersionInboxReadState,
} from '../lib/versionInbox';
import { useAuth } from './AuthContext';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Data areas screens reload when their revision changes. */
export type InvalidationKey = 'documents' | 'studium' | 'versions' | 'tasks';

export type JobKind = 'upload' | 'merge' | 'versionUpload';
export type JobStatus = 'running' | 'done' | 'error';

export interface BackgroundJob {
  id: string;
  kind: JobKind;
  title: string;
  /** current step in German (`Wird hochgeladen …`) */
  phaseLabel: string;
  /** 0..1, `null` = indeterminate */
  progress: number | null;
  status: JobStatus;
  /** resulting document (merge, single upload) */
  documentId?: number;
  documentIds?: number[];
  error?: string;
  startedAt: number;
}

export interface SelectionState {
  active: boolean;
  ids: number[];
}

export interface AppActionsValue {
  invalidate: (...keys: InvalidationKey[]) => void;
  startUpload: (files: UploadFile[], fields?: PostDocumentFields) => string;
  startMerge: (documentIds: number[], request?: MergeDocumentsRequest, title?: string) => string;
  startVersionUpload: (documentId: number, file: UploadFile, versionLabel?: string) => string;
  dismissJob: (id: string) => void;
  startSelection: (initialIds?: number[]) => void;
  toggleSelected: (id: number) => void;
  setSelection: (ids: number[]) => void;
  clearSelection: () => void;
  /** the list screen registers what the accessory's action button opens */
  registerSelectionActions: (handler: (() => void) | null) => () => void;
  openSelectionActions: () => void;
  refreshStudiumProblems: () => void;
  refreshVersionInbox: () => Promise<void>;
  markVersionRead: (documentId: number, latestVersionId: number) => void;
  markAllVersionsRead: () => void;
}

export interface JobsStateValue {
  jobs: BackgroundJob[];
  /** the job the bottom accessory shows: running first, then the newest finished */
  currentJob: BackgroundJob | null;
  runningJobCount: number;
}

export interface SelectionContextValue {
  selection: SelectionState;
  selectedSet: ReadonlySet<number>;
  hasSelectionActions: boolean;
}

export interface StudiumBadgeStateValue {
  studiumApiState: StudiumApiState;
  /** documents with a real problem plus events waiting for their number */
  studiumProblemCount: number;
}

export interface VersionInboxStateValue {
  versionInbox: VersionInboxItem[];
  versionInboxUnread: number;
  versionInboxLoading: boolean;
  versionInboxError: string | null;
}

export type DocumentUnreadChecker = (doc: Pick<PaperlessDocument, 'id' | 'versions' | 'modified'> | null | undefined) => boolean;

export interface AppStateContextValue extends AppActionsValue, JobsStateValue, StudiumBadgeStateValue, VersionInboxStateValue {
  revisions: Record<InvalidationKey, number>;
  selection: SelectionState;
  hasSelectionActions: boolean;
  isDocumentUnread: DocumentUnreadChecker;
}

// ---------------------------------------------------------------------------
// Split contexts (prevents job ticks / selection toggles from re-rendering unrelated screens)
// ---------------------------------------------------------------------------

const AppActionsContext = createContext<AppActionsValue | null>(null);
const RevisionsContext = createContext<Record<InvalidationKey, number> | null>(null);
const JobsContext = createContext<JobsStateValue | null>(null);
const SelectionContext = createContext<SelectionContextValue | null>(null);
const StudiumBadgeContext = createContext<StudiumBadgeStateValue | null>(null);
const VersionInboxContext = createContext<VersionInboxStateValue | null>(null);
const DocumentUnreadContext = createContext<DocumentUnreadChecker | null>(null);

export function useAppActions(): AppActionsValue {
  const value = useContext(AppActionsContext);
  if (!value) throw new Error('useAppActions() außerhalb von <AppStateProvider>.');
  return value;
}

/** Revision counter of one data area: subscribes only to revision bumps, never to jobs or selection. */
export function useRevision(key: InvalidationKey): number {
  const revisions = useContext(RevisionsContext);
  if (!revisions) throw new Error('useRevision() außerhalb von <AppStateProvider>.');
  return revisions[key];
}

export function useJobs(): JobsStateValue {
  const value = useContext(JobsContext);
  if (!value) throw new Error('useJobs() außerhalb von <AppStateProvider>.');
  return value;
}

export function useSelection(): SelectionContextValue {
  const value = useContext(SelectionContext);
  if (!value) throw new Error('useSelection() außerhalb von <AppStateProvider>.');
  return value;
}

export function useStudiumBadge(): StudiumBadgeStateValue {
  const value = useContext(StudiumBadgeContext);
  if (!value) throw new Error('useStudiumBadge() außerhalb von <AppStateProvider>.');
  return value;
}

export function useVersionInbox(): VersionInboxStateValue {
  const value = useContext(VersionInboxContext);
  if (!value) throw new Error('useVersionInbox() außerhalb von <AppStateProvider>.');
  return value;
}

/** Unread checker isolated from `versionInboxLoading` and list updates. */
export function useDocumentUnread(): DocumentUnreadChecker {
  const value = useContext(DocumentUnreadContext);
  if (!value) throw new Error('useDocumentUnread() außerhalb von <AppStateProvider>.');
  return value;
}

/**
 * Full combined hook (backwards compatible). Prefer the granular hooks above
 * (`useAppActions`, `useRevision`, `useJobs`, `useSelection`, `useStudiumBadge`,
 * `useVersionInbox`, `useDocumentUnread`) in screens to avoid cross-slice re-renders.
 */
export function useAppState(): AppStateContextValue {
  const actions = useAppActions();
  const revisions = useContext(RevisionsContext);
  const jobsState = useJobs();
  const selectionState = useSelection();
  const studiumState = useStudiumBadge();
  const inboxState = useVersionInbox();
  const isDocumentUnread = useDocumentUnread();
  if (!revisions) throw new Error('useAppState() außerhalb von <AppStateProvider>.');
  return useMemo<AppStateContextValue>(
    () => ({
      revisions,
      ...actions,
      ...jobsState,
      selection: selectionState.selection,
      hasSelectionActions: selectionState.hasSelectionActions,
      ...studiumState,
      ...inboxState,
      isDocumentUnread,
    }),
    [revisions, actions, jobsState, selectionState.selection, selectionState.hasSelectionActions, studiumState, inboxState, isDocumentUnread],
  );
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const FINISHED_JOB_TTL_MS = 8_000;
const STUDIUM_REFRESH_DELAY_MS = 2_000;
const STUDIUM_PROBLEM_COUNT_KEY = 'studium:problemCount';
const STUDIUM_PROBLEMS_KEY = 'studium:problems';
const STUDIUM_PENDING_KEY = 'studium:pendingEvents';
const VERSION_INBOX_CACHE_KEY = 'versions:inbox';
const BADGE_STALE_MS = 30_000;

let jobCounter = 0;
function newJobId(kind: JobKind): string {
  jobCounter += 1;
  return `${kind}-${Date.now()}-${jobCounter}`;
}

function cacheTagsForInvalidation(keys: readonly InvalidationKey[]): string[] {
  const tags = new Set<string>();
  for (const key of keys) {
    tags.add(key);
    if (key === 'documents') {
      tags.add('statistics');
      tags.add('home');
    } else if (key === 'versions') {
      tags.add('documents');
      tags.add('home');
    } else if (key === 'studium' || key === 'tasks') {
      tags.add('home');
    }
  }
  return Array.from(tags);
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

/**
 * App-wide state of one session. Keyed by server + user: signing in, out or
 * switching accounts mounts a fresh provider (and navigator), so jobs,
 * selection, badges and the version inbox never leak between sessions and
 * running polls of the old session stop (`alive`).
 */
export function AppStateProvider({ children }: { children: ReactNode }) {
  const { status, session } = useAuth();
  const sessionKey = status === 'signedIn' && session ? `${session.serverUrl}|${session.username}` : status;
  return (
    <SessionAppStateProvider key={sessionKey} sessionKey={sessionKey}>
      {children}
    </SessionAppStateProvider>
  );
}

function SessionAppStateProvider({ children, sessionKey }: { children: ReactNode; sessionKey: string }) {
  const { status, session, sessionScope, api, studiumApiState } = useAuth();
  const signedIn = status === 'signedIn';
  const alive = useRef(true);
  // constant for the lifetime of this provider (it is keyed by the session)
  const sessionKeyRef = useRef(sessionKey);
  const scopeRef = useRef(sessionScope);
  useEffect(() => {
    scopeRef.current = sessionScope;
  }, [sessionScope]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // --- invalidation ------------------------------------------------------------------
  const [revisions, setRevisions] = useState<Record<InvalidationKey, number>>({
    documents: 0,
    studium: 0,
    versions: 0,
    tasks: 0,
  });
  const invalidateRef = useRef<(...keys: InvalidationKey[]) => void>(() => {});

  // --- jobs ------------------------------------------------------------------------------
  const [jobs, setJobs] = useState<BackgroundJob[]>([]);

  const updateJob = useCallback((id: string, patch: Partial<BackgroundJob>) => {
    if (!alive.current) return;
    setJobs((prev) => {
      let changed = false;
      const next = prev.map((job) => {
        if (job.id !== id) return job;
        // Skip micro progress ticks (< 1%) when status/phase did not change
        if (
          patch.progress !== undefined &&
          patch.phaseLabel === undefined &&
          patch.status === undefined &&
          patch.error === undefined &&
          job.progress !== null &&
          patch.progress !== null &&
          Math.abs(patch.progress - job.progress) < 0.01 &&
          patch.progress < 1
        ) {
          return job;
        }
        changed = true;
        return { ...job, ...patch };
      });
      return changed ? next : prev;
    });
  }, []);

  const dismissJob = useCallback((id: string) => {
    setJobs((prev) => prev.filter((job) => job.id !== id));
  }, []);

  const finishJob = useCallback(
    (id: string, patch: Partial<BackgroundJob>) => {
      updateJob(id, patch);
      setTimeout(() => dismissJob(id), FINISHED_JOB_TTL_MS);
    },
    [dismissJob, updateJob],
  );

  const addJob = useCallback((job: BackgroundJob) => {
    setJobs((prev) => [...prev, job]);
  }, []);

  /** Polls `/api/tasks/?task_id=` until the consume task ends or the timeout hits. */
  const waitForTask = useCallback(
    async (taskId: string, owner: string): Promise<PaperlessTask | undefined> => {
      const deadline = Date.now() + UPLOAD_PROCESSING_TIMEOUT_MS;
      while (Date.now() < deadline && alive.current && sessionKeyRef.current === owner) {
        try {
          const response = await api.paperless.tasks.list({ task_id: taskId, page_size: 5 });
          const task = response.results.find((t) => t.task_id === taskId);
          if (task && uploadTaskOutcome(task).state !== 'running') return task;
        } catch {
          // transient: keep polling
        }
        await sleep(TASK_POLL_MS);
      }
      return undefined;
    },
    [api],
  );

  const startUpload = useCallback(
    (files: UploadFile[], fields: PostDocumentFields = {}) => {
      const id = newJobId('upload');
      const owner = sessionKeyRef.current;
      const total = files.length;
      const title = total === 1 ? files[0]?.name ?? 'Dokument' : `${total} Dokumente`;
      addJob({ id, kind: 'upload', title, phaseLabel: 'Wird hochgeladen …', progress: 0, status: 'running', startedAt: Date.now() });

      void (async () => {
        const taskIds: string[] = [];
        try {
          for (let i = 0; i < files.length; i++) {
            const file = files[i];
            updateJob(id, { phaseLabel: total > 1 ? `Lade ${i + 1} von ${total} hoch …` : 'Wird hochgeladen …' });
            const response = await api.paperless.documents.upload(file, total === 1 ? fields : { ...fields, title: undefined }, {
              onProgress: ({ fraction }) => {
                if (fraction !== null) updateJob(id, { progress: ((i + fraction) / total) * 0.6 });
              },
            });
            const taskId = taskIdFromUploadResponse(response);
            if (taskId) taskIds.push(taskId);
          }
          updateJob(id, { phaseLabel: 'Wird verarbeitet …', progress: 0.6 });
          const documentIds: number[] = [];
          const errors: string[] = [];
          let finished = 0;
          await Promise.all(
            taskIds.map(async (taskId) => {
              const outcome = uploadTaskOutcome(await waitForTask(taskId, owner));
              finished += 1;
              updateJob(id, { progress: 0.6 + (finished / Math.max(1, taskIds.length)) * 0.4 });
              if (outcome.state === 'done' && outcome.documentId) documentIds.push(outcome.documentId);
              if (outcome.state === 'error') errors.push(outcome.message);
            }),
          );
          invalidateRef.current('documents', 'tasks', 'versions');
          if (errors.length && !documentIds.length) {
            finishJob(id, { status: 'error', phaseLabel: 'Verarbeitung fehlgeschlagen', error: errors[0], progress: null });
          } else if (documentIds.length < taskIds.length && !errors.length) {
            finishJob(id, {
              status: 'done',
              phaseLabel: 'Hochgeladen – Verarbeitung läuft im Hintergrund weiter',
              progress: 1,
              documentIds,
              documentId: documentIds[0],
            });
          } else {
            finishJob(id, {
              status: errors.length ? 'error' : 'done',
              phaseLabel: errors.length ? `${errors.length} von ${total} fehlgeschlagen` : total === 1 ? 'Dokument hinzugefügt' : `${total} Dokumente hinzugefügt`,
              error: errors[0],
              progress: 1,
              documentIds,
              documentId: documentIds.length === 1 ? documentIds[0] : undefined,
            });
          }
        } catch (error) {
          finishJob(id, { status: 'error', phaseLabel: 'Upload fehlgeschlagen', error: describeApiError(error), progress: null });
          invalidateRef.current('tasks');
        }
      })();
      return id;
    },
    [addJob, api, finishJob, updateJob, waitForTask],
  );

  const startVersionUpload = useCallback(
    (documentId: number, file: UploadFile, versionLabel?: string) => {
      const id = newJobId('versionUpload');
      const owner = sessionKeyRef.current;
      addJob({
        id,
        kind: 'versionUpload',
        title: versionLabel || file.name,
        phaseLabel: 'Neue Version wird hochgeladen …',
        progress: 0,
        status: 'running',
        documentId,
        startedAt: Date.now(),
      });
      void (async () => {
        try {
          const response = await api.paperless.versions.upload(documentId, file, versionLabel, {
            onProgress: ({ fraction }) => {
              if (fraction !== null) updateJob(id, { progress: fraction * 0.6 });
            },
          });
          updateJob(id, { phaseLabel: 'Wird verarbeitet …', progress: 0.6 });
          const taskId = taskIdFromUploadResponse(response);
          const outcome = taskId ? uploadTaskOutcome(await waitForTask(taskId, owner)) : { state: 'running' as const };
          invalidateRef.current('documents', 'versions', 'tasks');
          if (outcome.state === 'error') {
            finishJob(id, { status: 'error', phaseLabel: 'Version fehlgeschlagen', error: outcome.message, progress: null });
          } else {
            finishJob(id, {
              status: 'done',
              phaseLabel: outcome.state === 'done' ? 'Neue Version gespeichert' : 'Hochgeladen – Verarbeitung läuft weiter',
              progress: 1,
            });
          }
        } catch (error) {
          finishJob(id, { status: 'error', phaseLabel: 'Upload fehlgeschlagen', error: describeApiError(error), progress: null });
        }
      })();
      return id;
    },
    [addJob, api, finishJob, updateJob, waitForTask],
  );

  /** Server merge with two-stage polling (merge task, then consume task). */
  const startMerge = useCallback(
    (documentIds: number[], request: MergeDocumentsRequest = {}, title?: string) => {
      const id = newJobId('merge');
      const owner = sessionKeyRef.current;
      const startedAtMs = Date.now() - 5_000;
      const expectedFilename = buildExpectedMergedFilename(documentIds);
      let progress: MergeProgress = { phase: 'merging', progress: 14 };
      addJob({
        id,
        kind: 'merge',
        title: title ?? `${documentIds.length} Dokumente zusammenführen`,
        phaseLabel: MERGE_PHASE_LABELS.merging,
        progress: 0.14,
        status: 'running',
        documentIds,
        startedAt: Date.now(),
      });
      void (async () => {
        let mergeTaskId: string | null = null;
        try {
          const response = await api.paperless.bulk.merge(documentIds, request);
          mergeTaskId = response?.task_id ?? null;
          progress = { phase: 'merging', progress: 22 };
          updateJob(id, { progress: 0.22 });
        } catch (error) {
          finishJob(id, {
            status: 'error',
            phaseLabel: 'Zusammenführen fehlgeschlagen',
            error: describeApiError(error, 'Das Zusammenführen konnte nicht gestartet werden.'),
            progress: null,
          });
          return;
        }
        let ocrStartedAtMs: number | null = null;
        const deadline = Date.now() + MERGE_TIMEOUT_MS;
        while (alive.current && sessionKeyRef.current === owner) {
          if (Date.now() > deadline) {
            finishJob(id, {
              status: 'done',
              phaseLabel: 'Dauert länger – das neue Dokument erscheint, sobald es fertig ist',
              progress: null,
            });
            invalidateRef.current('documents', 'tasks');
            return;
          }
          try {
            const tasks = await api.paperless.tasks.list({ page: 1, page_size: 25, ordering: '-date_created' });
            const step = mergeStep(progress, tasks.results ?? [], {
              mergeTaskId,
              expectedFilename,
              startedAtMs,
              ocrStartedAtMs,
              nowMs: Date.now(),
            });
            progress = step.state;
            ocrStartedAtMs = step.ocrStartedAtMs;
            if (progress.phase === 'completed') {
              finishJob(id, {
                status: 'done',
                phaseLabel: request.delete_originals ? 'Zusammengeführt, Originale gelöscht' : 'Neues Dokument erstellt',
                progress: 1,
                documentId: progress.documentId,
              });
              invalidateRef.current('documents', 'tasks', 'versions', 'studium');
              return;
            }
            if (progress.phase === 'error') {
              finishJob(id, { status: 'error', phaseLabel: 'Zusammenführen fehlgeschlagen', error: progress.errorMessage, progress: null });
              invalidateRef.current('tasks');
              return;
            }
            updateJob(id, { phaseLabel: MERGE_PHASE_LABELS[progress.phase], progress: progress.progress / 100 });
          } catch {
            // transient: keep polling until the timeout
          }
          await sleep(TASK_POLL_MS);
        }
      })();
      return id;
    },
    [addJob, api, finishJob, updateJob],
  );

  const jobsValue = useMemo<JobsStateValue>(() => {
    let runningCount = 0;
    let lastRunning: BackgroundJob | null = null;
    for (const job of jobs) {
      if (job.status === 'running') {
        runningCount += 1;
        lastRunning = job;
      }
    }
    const currentJob = lastRunning ?? (jobs.length ? jobs[jobs.length - 1] : null);
    return { jobs, currentJob, runningJobCount: runningCount };
  }, [jobs]);

  // --- selection ---------------------------------------------------------------------------
  const [selection, setSelectionState] = useState<SelectionState>({ active: false, ids: [] });
  const selectionHandler = useRef<(() => void) | null>(null);
  const [hasSelectionActions, setHasSelectionActions] = useState(false);

  const startSelection = useCallback((initialIds: number[] = []) => {
    setSelectionState({ active: true, ids: Array.from(new Set(initialIds)) });
  }, []);
  const toggleSelected = useCallback((id: number) => {
    setSelectionState((prev) => ({
      active: true,
      ids: prev.ids.includes(id) ? prev.ids.filter((x) => x !== id) : [...prev.ids, id],
    }));
  }, []);
  const setSelection = useCallback((ids: number[]) => {
    setSelectionState({ active: true, ids: Array.from(new Set(ids)) });
  }, []);
  const clearSelection = useCallback(() => setSelectionState({ active: false, ids: [] }), []);
  const registerSelectionActions = useCallback((handler: (() => void) | null) => {
    selectionHandler.current = handler;
    setHasSelectionActions(Boolean(handler));
    return () => {
      if (selectionHandler.current === handler) {
        selectionHandler.current = null;
        setHasSelectionActions(false);
      }
    };
  }, []);
  const openSelectionActions = useCallback(() => selectionHandler.current?.(), []);

  const selectionValue = useMemo<SelectionContextValue>(
    () => ({
      selection,
      selectedSet: new Set(selection.ids),
      hasSelectionActions,
    }),
    [selection, hasSelectionActions],
  );

  // --- Studium problem badge -----------------------------------------------------------------
  const [studiumProblemCount, setStudiumProblemCount] = useState<number>(() =>
    signedIn && sessionScope ? (appResponseCache.peek<number>(sessionScope, STUDIUM_PROBLEM_COUNT_KEY) ?? 0) : 0,
  );
  const studiumInFlight = useRef(false);
  const studiumDirty = useRef(false);
  const studiumUnavailable = useRef(false);
  const studiumTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleStudiumRef = useRef<() => void>(() => {});

  const refreshStudiumProblems = useCallback(() => {
    if (!signedIn || studiumUnavailable.current) return;
    if (studiumInFlight.current) {
      studiumDirty.current = true;
      return;
    }
    studiumInFlight.current = true;
    const scope = scopeRef.current;
    void (async () => {
      const [problems, pending] = await Promise.allSettled([
        scope
          ? appResponseCache.fetch(scope, STUDIUM_PROBLEMS_KEY, () => api.studium.problems(), {
              staleTimeMs: BADGE_STALE_MS,
              tags: ['studium'],
              persist: true,
              force: true,
            })
          : api.studium.problems(),
        scope
          ? appResponseCache.fetch(scope, STUDIUM_PENDING_KEY, () => api.studium.pendingEvents(), {
              staleTimeMs: BADGE_STALE_MS,
              tags: ['studium'],
              persist: true,
              force: true,
            })
          : api.studium.pendingEvents(),
      ]);
      studiumInFlight.current = false;
      if (!alive.current) return;
      if (problems.status === 'rejected') {
        const statusCode = (problems.reason as { status?: number } | null)?.status;
        if (statusCode === 403 || statusCode === 404) {
          studiumUnavailable.current = true;
          setStudiumProblemCount(0);
        }
      } else {
        const pendingCount = pending.status === 'fulfilled' && Array.isArray(pending.value) ? pending.value.length : 0;
        const total = countProblems(Array.isArray(problems.value) ? problems.value : []) + pendingCount;
        setStudiumProblemCount(total);
        if (scope) {
          appResponseCache.set(scope, STUDIUM_PROBLEM_COUNT_KEY, total, {
            staleTimeMs: BADGE_STALE_MS,
            tags: ['studium'],
            persist: true,
          });
        }
      }
      if (studiumDirty.current) {
        studiumDirty.current = false;
        scheduleStudiumRef.current();
      }
    })();
  }, [api, signedIn]);

  const scheduleStudium = useCallback(() => {
    if (studiumTimer.current) return;
    studiumTimer.current = setTimeout(() => {
      studiumTimer.current = null;
      refreshStudiumProblems();
    }, STUDIUM_REFRESH_DELAY_MS);
  }, [refreshStudiumProblems]);
  useEffect(() => {
    scheduleStudiumRef.current = scheduleStudium;
  }, [scheduleStudium]);

  const studiumBadgeValue = useMemo<StudiumBadgeStateValue>(
    () => ({ studiumApiState, studiumProblemCount }),
    [studiumApiState, studiumProblemCount],
  );

  // --- version inbox ---------------------------------------------------------------------------
  const initialCachedInbox = signedIn && sessionScope ? appResponseCache.peek<VersionInboxEntry[]>(sessionScope, VERSION_INBOX_CACHE_KEY) : undefined;
  const [inboxEntries, setInboxEntries] = useState<VersionInboxEntry[]>(() => initialCachedInbox ?? []);
  const [readState, setReadState] = useState<VersionInboxReadState>(emptyReadState);
  const [versionInboxLoading, setVersionInboxLoading] = useState(signedIn && initialCachedInbox === undefined);
  const [versionInboxError, setVersionInboxError] = useState<string | null>(null);
  const storageKey = session ? readStateKey(session.serverUrl, session.username) : null;

  const inboxEntriesRef = useRef(inboxEntries);
  const readStateRef = useRef(readState);
  useEffect(() => {
    inboxEntriesRef.current = inboxEntries;
  }, [inboxEntries]);
  useEffect(() => {
    readStateRef.current = readState;
  }, [readState]);

  useEffect(() => {
    if (!storageKey) return;
    let mounted = true;
    void loadReadState(AsyncStorage, storageKey).then((state) => {
      if (mounted) setReadState(state);
    });
    return () => {
      mounted = false;
    };
  }, [storageKey]);

  /** Loads the inbox; `versionInboxLoading` is reset at the end (set by the caller). */
  const loadVersionInbox = useCallback(async () => {
    if (!signedIn) return;
    const scope = scopeRef.current;
    try {
      const entries = scope
        ? await appResponseCache.fetch(
            scope,
            VERSION_INBOX_CACHE_KEY,
            async () => {
              const response = await api.paperless.documents.list({
                page: 1,
                page_size: VERSION_INBOX_PAGE_SIZE,
                ordering: '-modified',
                fields: VERSION_INBOX_FIELDS,
              });
              return extractVersionInboxEntries(response.results ?? []);
            },
            { staleTimeMs: BADGE_STALE_MS, tags: ['versions', 'documents'], persist: true, force: true },
          )
        : extractVersionInboxEntries(
            (
              await api.paperless.documents.list({
                page: 1,
                page_size: VERSION_INBOX_PAGE_SIZE,
                ordering: '-modified',
                fields: VERSION_INBOX_FIELDS,
              })
            ).results ?? [],
          );
      if (!alive.current) return;
      setInboxEntries(entries);
      setVersionInboxError(null);
    } catch {
      if (alive.current) setVersionInboxError('Versionsänderungen konnten nicht geladen werden.');
    } finally {
      if (alive.current) setVersionInboxLoading(false);
    }
  }, [api, signedIn]);

  const refreshVersionInbox = useCallback(async () => {
    if (!signedIn) return;
    if (inboxEntriesRef.current.length === 0) setVersionInboxLoading(true);
    await loadVersionInbox();
  }, [loadVersionInbox, signedIn]);

  const markVersionRead = useCallback(
    (documentId: number, latestVersionId: number) => {
      setReadState((prev) => {
        const next = markAsRead(prev, documentId, latestVersionId);
        if (next !== prev && storageKey) void saveReadState(AsyncStorage, next, storageKey);
        return next;
      });
    },
    [storageKey],
  );

  const markAllVersionsRead = useCallback(() => {
    const next = markAllAsRead(readStateRef.current, inboxEntriesRef.current);
    setReadState(next);
    if (storageKey) void saveReadState(AsyncStorage, next, storageKey);
  }, [storageKey]);

  const versionInbox = useMemo(() => withUnread(inboxEntries, readState), [inboxEntries, readState]);
  const versionInboxUnread = useMemo(() => versionInbox.filter((item) => item.unread).length, [versionInbox]);
  const isDocumentUnread = useCallback<DocumentUnreadChecker>(
    (doc) => isUnreadIn(readState, doc),
    [readState],
  );

  const versionInboxValue = useMemo<VersionInboxStateValue>(
    () => ({
      versionInbox,
      versionInboxUnread,
      versionInboxLoading,
      versionInboxError,
    }),
    [versionInbox, versionInboxUnread, versionInboxLoading, versionInboxError],
  );

  // --- invalidate & lifecycle ------------------------------------------------------------------
  const invalidate = useCallback(
    (...keys: InvalidationKey[]) => {
      const scope = scopeRef.current;
      if (scope && keys.length > 0) {
        appResponseCache.invalidateTags(scope, cacheTagsForInvalidation(keys), 'stale');
      }
      setRevisions((prev) => {
        const next = { ...prev };
        for (const key of keys) next[key] += 1;
        return next;
      });
      if (keys.includes('documents') || keys.includes('versions')) void refreshVersionInbox();
      if (keys.includes('documents') || keys.includes('studium')) scheduleStudium();
    },
    [refreshVersionInbox, scheduleStudium],
  );
  useEffect(() => {
    invalidateRef.current = invalidate;
  }, [invalidate]);

  // Initial background load of this session: deferred past the first painted frame
  // so cold-start frame 1 renders without contending with secondary background requests.
  useEffect(() => {
    if (!signedIn) return;
    let rafId: number | null = null;
    const timer = setTimeout(() => {
      rafId = requestAnimationFrame(() => {
        if (!alive.current) return;
        refreshStudiumProblems();
        void api.studium.loadApiState();
        void loadVersionInbox();
      });
    }, 80);
    return () => {
      clearTimeout(timer);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [signedIn, api, refreshStudiumProblems, loadVersionInbox]);

  useEffect(() => {
    if (!signedIn) return;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        refreshStudiumProblems();
        void refreshVersionInbox();
      }
    });
    return () => subscription.remove();
  }, [signedIn, refreshStudiumProblems, refreshVersionInbox]);

  useEffect(
    () => () => {
      if (studiumTimer.current) clearTimeout(studiumTimer.current);
    },
    [],
  );

  const actionsValue = useMemo<AppActionsValue>(
    () => ({
      invalidate,
      startUpload,
      startMerge,
      startVersionUpload,
      dismissJob,
      startSelection,
      toggleSelected,
      setSelection,
      clearSelection,
      registerSelectionActions,
      openSelectionActions,
      refreshStudiumProblems,
      refreshVersionInbox,
      markVersionRead,
      markAllVersionsRead,
    }),
    [
      invalidate,
      startUpload,
      startMerge,
      startVersionUpload,
      dismissJob,
      startSelection,
      toggleSelected,
      setSelection,
      clearSelection,
      registerSelectionActions,
      openSelectionActions,
      refreshStudiumProblems,
      refreshVersionInbox,
      markVersionRead,
      markAllVersionsRead,
    ],
  );

  return (
    <AppActionsContext.Provider value={actionsValue}>
      <RevisionsContext.Provider value={revisions}>
        <JobsContext.Provider value={jobsValue}>
          <SelectionContext.Provider value={selectionValue}>
            <StudiumBadgeContext.Provider value={studiumBadgeValue}>
              <VersionInboxContext.Provider value={versionInboxValue}>
                <DocumentUnreadContext.Provider value={isDocumentUnread}>{children}</DocumentUnreadContext.Provider>
              </VersionInboxContext.Provider>
            </StudiumBadgeContext.Provider>
          </SelectionContext.Provider>
        </JobsContext.Provider>
      </RevisionsContext.Provider>
    </AppActionsContext.Provider>
  );
}
