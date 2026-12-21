import { useEffect } from 'react';
import { router } from 'expo-router';
import { useToast } from '../../components';
import { useAppActions, useJobs } from '../../state/AppStateContext';
import { consumeBackgroundedJob, isJobBackgrounded } from './backgroundJobs';

/**
 * Shows a toast with „Öffnen“ when a job that was sent to the background
 * (merge sheet: „Im Hintergrund fortsetzen“) has finished.
 */
export function useBackgroundJobToasts(): void {
  const { jobs } = useJobs();
  const { dismissJob } = useAppActions();
  const { showToast } = useToast();

  useEffect(() => {
    for (const job of jobs) {
      if (job.status === 'running' || !isJobBackgrounded(job.id) || !consumeBackgroundedJob(job.id)) continue;
      if (job.status === 'done') {
        const documentId = job.documentId;
        showToast(job.phaseLabel, {
          tone: 'success',
          actionLabel: documentId ? 'Öffnen' : undefined,
          onAction: documentId
            ? () => {
                dismissJob(job.id);
                router.push({ pathname: '/dokument/[id]', params: { id: String(documentId) } });
              }
            : undefined,
        });
      } else {
        showToast(job.error ?? job.phaseLabel, { tone: 'error' });
      }
    }
  }, [jobs, showToast, dismissJob]);
}
