/**
 * Pure helpers for the pdf.js WebView: builds the page and parses what it sends.
 * No react-native imports (used by `node --test`).
 */

/**
 * Origin of the viewer page. Nothing is loaded from it: the page is a small
 * inline shell, pdf.js and the PDF arrive afterwards through `injectJavaScript`.
 */
export const PDF_VIEWER_BASE_URL = 'https://pdf-viewer.paperless.invalid/';

/** Larger files are shown by the system viewer (no search) to keep the WebView's memory in check. */
export const PDF_VIEWER_MAX_BYTES = 40 * 1024 * 1024;

/**
 * Characters per injected script. The page itself must stay small: Android's
 * WebView silently refuses HTML of more than ~2 MB (it becomes a data: URL),
 * so the code (~2 MB) and the PDF (base64) go in as many short scripts.
 */
export const PDF_VIEWER_CHUNK_CHARS = 512 * 1024;

export interface PdfViewerInsets {
  /** room above page 1 (floating buttons in full screen) */
  top: number;
  /** room below the last page (search button, search bar, keyboard) */
  bottom: number;
}

export interface PdfViewerConfig {
  colors: { canvas: string; highlight: string; highlightActive: string };
  insets: PdfViewerInsets;
  /** cap per page canvas; above it pdf.js scales the canvas by CSS */
  maxCanvasPixels?: number;
}

/** What the page collects before it starts: pdf.js' three scripts and the PDF as base64. */
export type PdfViewerPart = 'lib' | 'worker' | 'viewer' | 'pdf';

/**
 * JSON that is safe inside an inline `<script>`: every `<` becomes `\u003c`, so
 * neither `</script>` nor `<!--` in the embedded code can end the element.
 * Valid because JSON puts `<` only inside string literals.
 */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** CSS text inside `<style>`: only `</style` could end it early. */
function styleText(css: string): string {
  return css.replace(/<\/style/gi, '<\\/style');
}

const VIEWER_CSS = `
html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; background: var(--pv-canvas); -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
#viewerContainer { position: absolute; inset: 0; overflow: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-x pan-y; }
.pdfViewer { padding-top: var(--pv-top, 0px); padding-bottom: var(--pv-bottom, 0px); }
.pdfViewer.removePageBorders .page { margin: 0 auto 8px; }
.pdfViewer.removePageBorders .page:last-child { margin-bottom: 0; }
.pdfViewer .textLayer .highlight { --highlight-bg-color: var(--pv-hl); --highlight-selected-bg-color: var(--pv-hl-active); }
`;

const EARLY_ERROR_SCRIPT =
  "window.onerror = function (message) { try { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: String(message) })); } catch (e) {} };";

/** The page: pdf.js' CSS and the runtime, which reports `boot` and waits for its parts. */
export function buildPdfViewerShell({ css, runtime }: { css: string; runtime: string }): string {
  if (/<\/script/i.test(runtime)) throw new Error('viewer runtime must not contain </script');
  return [
    '<!DOCTYPE html>',
    '<html lang="de"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">',
    `<style>${styleText(css)}</style>`,
    `<style>${VIEWER_CSS}</style>`,
    '</head><body>',
    '<div id="viewerContainer"><div id="viewer" class="pdfViewer"></div></div>',
    // reports errors that happen before the runtime has its own handlers (e.g. a syntax error)
    `<script>${EARLY_ERROR_SCRIPT}</script>`,
    `<script>${runtime}</script>`,
    '</body></html>',
  ].join('\n');
}

/** Scripts that hand `text` to the page in pieces of at most `size` characters. */
export function partScripts(part: PdfViewerPart, text: string, size = PDF_VIEWER_CHUNK_CHARS): string[] {
  const scripts: string[] = [];
  for (let offset = 0; offset < text.length; offset += size) {
    scripts.push(`window.__pvPut && window.__pvPut(${JSON.stringify(part)}, ${JSON.stringify(text.slice(offset, offset + size))}); true;`);
  }
  return scripts;
}

/** Script that starts pdf.js once every part is in. */
export function startScript(config: PdfViewerConfig): string {
  return `window.__pvStart && window.__pvStart(${JSON.stringify(config)}); true;`;
}

export type PdfFindState = 'found' | 'notFound' | 'wrapped' | 'pending';

export interface PdfFindResult {
  state: PdfFindState | null;
  current: number;
  total: number;
  query: string;
}

export type PdfViewerMessage =
  /** the runtime runs and waits for its parts */
  | { type: 'boot' }
  | { type: 'ready'; pages: number }
  | { type: 'rendered' }
  | { type: 'page'; page: number; pages: number }
  | ({ type: 'find' } & PdfFindResult)
  | { type: 'interact' }
  | { type: 'error'; message: string };

export type PdfViewerCommand =
  | { type: 'find'; query: string; again?: boolean; previous?: boolean }
  | { type: 'findClose' }
  | ({ type: 'insets' } & PdfViewerInsets);

const FIND_STATES: readonly PdfFindState[] = ['found', 'notFound', 'wrapped', 'pending'];

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

/** Validates a message from the WebView; anything unexpected becomes `null`. */
export function parsePdfViewerMessage(raw: string): PdfViewerMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const message = data as Record<string, unknown>;
  switch (message.type) {
    case 'boot':
      return { type: 'boot' };
    case 'ready':
      return { type: 'ready', pages: count(message.pages) };
    case 'rendered':
      return { type: 'rendered' };
    case 'interact':
      return { type: 'interact' };
    case 'page':
      return { type: 'page', page: count(message.page), pages: count(message.pages) };
    case 'find': {
      const state = FIND_STATES.find((s) => s === message.state) ?? null;
      return {
        type: 'find',
        state,
        current: count(message.current),
        total: count(message.total),
        query: typeof message.query === 'string' ? message.query : '',
      };
    }
    case 'error':
      return { type: 'error', message: typeof message.message === 'string' ? message.message : 'Unbekannter Fehler' };
    default:
      return null;
  }
}

/** JavaScript for `WebView.injectJavaScript` that hands a command to the page. */
export function commandScript(command: PdfViewerCommand): string {
  return `window.__pv && window.__pv.cmd(${scriptJson(command)}); true;`;
}

/**
 * Label next to the search field: nothing before typing, "…" while the first
 * pages are searched, then "3 von 12" or "Keine Treffer".
 */
export function findCounterLabel(query: string, result: PdfFindResult | null): string {
  if (query.trim() === '') return '';
  if (!result || result.query !== query) return '…';
  if (result.total > 0) return `${Math.max(1, result.current)} von ${result.total}`;
  return result.state === 'pending' ? '…' : 'Keine Treffer';
}
