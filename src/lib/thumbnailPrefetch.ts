/**
 * Thumbnail prefetching backed by `expo-image` native memory+disk cache.
 *
 * Deduplicates already-prefetched URLs per session so scrolling up/down or
 * paginating only prefetches unseen thumbnails.
 */
import { Image } from 'expo-image';
import type { ApiBundle } from '../state/AuthContext';

export interface ThumbnailPrefetchItem {
  id: number;
  modified?: string | null;
  versionId?: number | null;
}

const MAX_TRACKED_URIS = 600;
const prefetchedUris = new Set<string>();
let activeScope = '';

/** Resets tracked prefetches when switching sessions or signing out. */
export function resetThumbnailPrefetch(clearDisk = false): void {
  prefetchedUris.clear();
  activeScope = '';
  if (clearDisk) {
    void Image.clearMemoryCache().catch(() => {});
    void Image.clearDiskCache().catch(() => {});
  }
}

/**
 * Prefetches thumbnails into `expo-image`'s memory-disk cache.
 * Silently skips already-prefetched items and ignores network errors.
 */
export function prefetchThumbnails(
  api: Pick<ApiBundle, 'client' | 'paperless'>,
  scope: string,
  items: readonly ThumbnailPrefetchItem[],
  limit = 16,
): void {
  if (!items.length || !api.client.session?.token) return;
  if (activeScope !== scope) {
    prefetchedUris.clear();
    activeScope = scope;
  }

  const headers = api.client.authHeaders();
  const urls: string[] = [];

  for (const item of items) {
    if (urls.length >= limit) break;
    let uri: string;
    try {
      uri = api.paperless.documents.thumbUrl(item.id, item.versionId, item.modified);
    } catch {
      continue;
    }
    if (prefetchedUris.has(uri)) continue;
    prefetchedUris.add(uri);
    urls.push(uri);
  }

  // Bound memory of the deduplication set.
  if (prefetchedUris.size > MAX_TRACKED_URIS) {
    const excess = prefetchedUris.size - MAX_TRACKED_URIS;
    let removed = 0;
    for (const uri of prefetchedUris) {
      prefetchedUris.delete(uri);
      removed += 1;
      if (removed >= excess) break;
    }
  }

  if (!urls.length) return;
  void Image.prefetch(urls, { cachePolicy: 'memory-disk', headers }).catch(() => {
    // Remove failed URIs so they can retry later? Keep simple: Image component itself still loads them.
  });
}
