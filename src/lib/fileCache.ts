/**
 * Disk-backed LRU cache for authenticated document previews (PDFs & images).
 *
 * - Reuses existing cached files for matching `(scope, docId, versionId, original, revision)`
 *   so reopening a document or switching detail tabs has 0 ms network latency.
 * - Deduplicates concurrent downloads (e.g. background prefetch + user opening the next doc).
 * - Enforces byte & file-count LRU limits inside a dedicated `paperless-previews/` directory.
 */
import { Directory, File, Paths } from 'expo-file-system';
import type { ApiClient } from '../api/client';
import { PaperlessApiError } from '../api/http';
import {
  DEFAULT_PREVIEW_CACHE_MAX_BYTES,
  DEFAULT_PREVIEW_CACHE_MAX_FILES,
  FileCacheIndex,
  previewCacheFilename,
  type FileCacheEntry,
  type PreviewCacheKeyOptions,
} from './fileCacheIndex';

const PREVIEW_DIR_NAME = 'paperless-previews';

const index = new FileCacheIndex({
  maxBytes: DEFAULT_PREVIEW_CACHE_MAX_BYTES,
  maxFiles: DEFAULT_PREVIEW_CACHE_MAX_FILES,
});
const inFlight = new Map<string, Promise<string>>();
let dirReady = false;
let cacheGeneration = 0;

function previewDir(): Directory {
  return new Directory(Paths.cache, PREVIEW_DIR_NAME);
}

function ensurePreviewDir(): Directory {
  const dir = previewDir();
  if (!dirReady) {
    try {
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      syncIndexFromDisk(dir);
    } catch {
      // Directory creation may fail on web or constrained environments; fallback handled below.
    }
    dirReady = true;
  }
  return dir;
}

function syncIndexFromDisk(dir: Directory): void {
  try {
    const items = dir.list();
    const entries: FileCacheEntry[] = [];
    for (const item of items) {
      if (!(item instanceof File)) continue;
      const size = typeof item.size === 'number' ? item.size : 0;
      if (size <= 0) {
        try {
          item.delete();
        } catch {
          // ignore
        }
        continue;
      }
      const mtime = typeof item.modificationTime === 'number' ? item.modificationTime : Date.now();
      entries.push({ filename: item.name, uri: item.uri, sizeBytes: size, lastAccessedAt: mtime });
    }
    const evicted = index.hydrate(entries);
    deleteEvicted(evicted);
  } catch {
    // ignore listing errors
  }
}

function deleteEvicted(entries: readonly FileCacheEntry[]): void {
  for (const entry of entries) {
    try {
      const file = new File(entry.uri);
      if (file.exists) file.delete();
    } catch {
      // ignore cleanup failures
    }
  }
}

/**
 * Synchronously checks whether the preview file already exists in the cache.
 * Returns its `file://` URI on hit, or `null` on miss.
 */
export function peekCachedPreviewUri(scope: string, docId: number, options: PreviewCacheKeyOptions = {}): string | null {
  const filename = previewCacheFilename(scope, docId, options);
  const indexed = index.touch(filename);
  if (indexed) {
    try {
      const file = new File(indexed.uri);
      if (file.exists && (typeof file.size !== 'number' || file.size > 0)) {
        return indexed.uri;
      }
      index.remove(filename);
    } catch {
      index.remove(filename);
    }
  }
  try {
    const dir = ensurePreviewDir();
    const file = new File(dir, filename);
    if (file.exists && (typeof file.size !== 'number' || file.size > 0)) {
      const size = typeof file.size === 'number' ? file.size : 0;
      deleteEvicted(index.put(filename, file.uri, size));
      return file.uri;
    }
  } catch {
    // ignore
  }
  return null;
}

export interface PreviewDownloadOptions extends PreviewCacheKeyOptions {
  /** Force a fresh download even if cached (e.g. after a viewer error). */
  force?: boolean;
}

/**
 * Returns a cached preview file URI or downloads it once into the LRU preview
 * cache directory, deduplicating concurrent requests for the same document.
 */
export async function getOrDownloadPreview(
  client: ApiClient,
  scope: string,
  docId: number,
  options: PreviewDownloadOptions = {},
): Promise<string> {
  const filename = previewCacheFilename(scope, docId, options);
  if (!options.force) {
    const hit = peekCachedPreviewUri(scope, docId, options);
    if (hit) return hit;
    const existing = inFlight.get(filename);
    if (existing) return existing;
  }

  const gen = cacheGeneration;
  const query = {
    original: options.original ? 'true' : undefined,
    version: options.versionId ?? undefined,
  };
  const path = `/api/documents/${docId}/preview/`;

  const task = (async () => {
    const dir = ensurePreviewDir();
    const destination = new File(dir, filename);
    const url = client.url(path, query);
    try {
      if (options.force && destination.exists) {
        destination.delete();
        index.remove(filename);
      }
      const downloaded = await File.downloadFileAsync(url, destination, {
        headers: client.headers({ Accept: '*/*; version=10' }),
        idempotent: true,
      });
      const size = typeof downloaded.size === 'number' ? downloaded.size : 0;
      if (gen === cacheGeneration) {
        deleteEvicted(index.put(filename, downloaded.uri, size));
      } else {
        // Cache was cleared while download was running (e.g. logout)
        try {
          if (downloaded.exists) downloaded.delete();
        } catch {
          // ignore
        }
      }
      return downloaded.uri;
    } catch (error) {
      // Remove any partial/empty file on error
      try {
        if (destination.exists) destination.delete();
      } catch {
        // ignore
      }
      index.remove(filename);
      const message = error instanceof Error ? error.message : '';
      if (/401/.test(message)) {
        // Let ApiClient's unauthorized handling trigger if needed by probing/relying on session
      }
      throw new PaperlessApiError('network', 'Die Vorschau konnte nicht geladen werden.', { url, body: message });
    }
  })();

  inFlight.set(filename, task);
  try {
    return await task;
  } finally {
    if (inFlight.get(filename) === task) {
      inFlight.delete(filename);
    }
  }
}

/** Fire-and-forget background prefetch of a document preview into the disk LRU cache. */
export function prefetchPreview(
  client: ApiClient,
  scope: string,
  docId: number,
  options: PreviewCacheKeyOptions = {},
): void {
  if (peekCachedPreviewUri(scope, docId, options)) return;
  void getOrDownloadPreview(client, scope, docId, options).catch(() => {
    // Background prefetch failures are silent
  });
}

/** Clears all cached preview files from disk and resets the LRU index (e.g. on logout). */
export function clearPreviewCache(): void {
  cacheGeneration += 1;
  inFlight.clear();
  index.clear();
  dirReady = false;
  try {
    const dir = previewDir();
    if (dir.exists) dir.delete();
  } catch {
    // ignore cleanup failures
  }
}

/** Root URI allowed for WKWebView file access (covers both `Paths.cache` and `paperless-previews`). */
export function previewCacheRootUri(): string {
  return Paths.cache.uri;
}
