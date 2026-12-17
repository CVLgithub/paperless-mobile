/**
 * Search hit snippets (`__search_hit__.highlights`): the server marks matches
 * with `<em>` / `<span class="match">` tags. Splits them into plain and
 * highlighted segments and drops any other markup (pure, testable).
 */
export interface HighlightSegment {
  text: string;
  highlight: boolean;
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&nbsp;': ' ',
};

function decode(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|nbsp|#39|#x27);/g, (entity) => ENTITIES[entity] ?? entity);
}

export function parseHighlights(raw: string | null | undefined): HighlightSegment[] {
  if (!raw) return [];
  const segments: HighlightSegment[] = [];
  const push = (text: string, highlight: boolean) => {
    const value = decode(text.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ');
    if (!value) return;
    const last = segments[segments.length - 1];
    if (last && last.highlight === highlight) last.text += value;
    else segments.push({ text: value, highlight });
  };
  const pattern = /<(em|span class="match")>([\s\S]*?)<\/(em|span)>/gi;
  let index = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw)) !== null) {
    push(raw.slice(index, match.index), false);
    push(match[2], true);
    index = match.index + match[0].length;
  }
  push(raw.slice(index), false);
  if (segments.length) {
    segments[0].text = segments[0].text.trimStart();
    segments[segments.length - 1].text = segments[segments.length - 1].text.trimEnd();
  }
  return segments.filter((segment) => segment.text.length > 0);
}

/** Splits `text` at case-insensitive occurrences of `query` (OCR search). */
export function splitByQuery(text: string, query: string): HighlightSegment[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [{ text, highlight: false }];
  const haystack = text.toLowerCase();
  const segments: HighlightSegment[] = [];
  let index = 0;
  for (;;) {
    const found = haystack.indexOf(needle, index);
    if (found === -1) break;
    if (found > index) segments.push({ text: text.slice(index, found), highlight: false });
    segments.push({ text: text.slice(found, found + needle.length), highlight: true });
    index = found + needle.length;
  }
  if (index < text.length) segments.push({ text: text.slice(index), highlight: false });
  return segments;
}

export function countMatches(text: string, query: string): number {
  return splitByQuery(text, query).filter((segment) => segment.highlight).length;
}
