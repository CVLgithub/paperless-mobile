/**
 * Jobs the user sent to the background from a sheet (merge, upload). An
 * always mounted screen announces their end with a toast (`useBackgroundJobToasts`).
 * Module state: lives as long as the JS runtime, like the jobs themselves.
 */
const backgrounded = new Set<string>();

export function markJobBackgrounded(jobId: string): void {
  backgrounded.add(jobId);
}

export function isJobBackgrounded(jobId: string): boolean {
  return backgrounded.has(jobId);
}

/** `true` once per backgrounded job. */
export function consumeBackgroundedJob(jobId: string): boolean {
  return backgrounded.delete(jobId);
}
