/**
 * "Schnell zusammenfügen": merges the PDFs of several documents on the device
 * with pdf-lib (pure JS, runs in Expo Go) and writes the result to the cache.
 * Nothing is stored on the server; share or open the file afterwards.
 * Port of paperless-ngx/src-ui/src/app/services/quick-pdf-merge.service.ts.
 */
import { File, Paths } from 'expo-file-system';
import type { PaperlessApi } from '../api/paperless';
import { sanitizeFilename } from '../api/client';

export interface QuickMergeProgress {
  /** documents loaded so far */
  loaded: number;
  total: number;
  phase: 'download' | 'merge' | 'write';
}

export interface QuickMergeResult {
  uri: string;
  pageCount: number;
  filename: string;
}

/** Merges already loaded PDF bytes in the given order (pure, no I/O; lazy-loads `pdf-lib`). */
export async function mergePdfBytes(buffers: (ArrayBuffer | Uint8Array)[]): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (buffers.length === 0) throw new Error('Keine Dokumente ausgewählt.');
  const { PDFDocument } = await import('pdf-lib');
  const merged = await PDFDocument.create();
  for (const buffer of buffers) {
    const source = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) merged.addPage(page);
  }
  return { bytes: await merged.save(), pageCount: merged.getPageCount() };
}

/** `Zusammengefügt 2026-12-17 3 Dokumente.pdf` */
export function quickMergeFilename(count: number, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}`;
  return sanitizeFilename(`Zusammengefügt ${stamp} (${count} Dokumente).pdf`);
}

/**
 * Downloads the previews (archived PDFs) of `documentIds` in this order,
 * merges them and returns the cached file.
 */
export async function quickMergeDocuments(
  api: PaperlessApi,
  documentIds: number[],
  onProgress?: (progress: QuickMergeProgress) => void,
): Promise<QuickMergeResult> {
  if (documentIds.length === 0) throw new Error('Keine Dokumente ausgewählt.');
  const total = documentIds.length;
  let loaded = 0;
  onProgress?.({ loaded, total, phase: 'download' });
  const buffers = await Promise.all(
    documentIds.map(async (id) => {
      const bytes = await api.documents.previewBytes(id);
      loaded += 1;
      onProgress?.({ loaded, total, phase: 'download' });
      return bytes;
    }),
  );
  onProgress?.({ loaded, total, phase: 'merge' });
  let merged: { bytes: Uint8Array; pageCount: number };
  try {
    merged = await mergePdfBytes(buffers);
  } catch (error) {
    const reason = error instanceof Error && error.message ? ` (${error.message})` : '';
    throw new Error(`Die PDFs konnten nicht zusammengefügt werden${reason}. Nur PDF-Dokumente lassen sich schnell zusammenfügen.`);
  }
  onProgress?.({ loaded, total, phase: 'write' });
  const filename = quickMergeFilename(total);
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  await file.write(merged.bytes);
  return { uri: file.uri, pageCount: merged.pageCount, filename };
}
