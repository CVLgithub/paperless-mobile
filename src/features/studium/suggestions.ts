/**
 * Events offered as buttons for `no_event` / `ambiguous` problems (port of
 * studium-problems-suggestions.ts): one event request per module, covering
 * the ±7 day windows of its documents.
 */
import type { PaperlessApi } from '../../api/paperless';
import type { StudiumApi } from '../../api/studium';
import {
  DATE_CANDIDATE_WINDOW_DAYS,
  dateCandidates,
  dayCandidates,
  eventDayKey,
  hasSeveralNoteEvents,
  shiftDayKey,
} from '../../studium/candidates';
import type { StudiumEvent, StudiumProblemItem } from '../../studium/types';

export interface StudiumSuggestion {
  correspondentId: number;
  /** `no_event`: events the date could be set to; `ambiguous`: the events of the document's day */
  events: StudiumEvent[];
  /** `no_event`: offered events whose day has further fitting events */
  severalOnDay: ReadonlySet<number>;
}

export async function loadSuggestions(
  studium: StudiumApi,
  paperless: PaperlessApi,
  items: StudiumProblemItem[],
): Promise<Map<number, StudiumSuggestion>> {
  const wanted = items.filter((i) => i.problem === 'no_event' || i.problem === 'ambiguous');
  const result = new Map<number, StudiumSuggestion>();
  if (!wanted.length) return result;

  const [series, response] = await Promise.all([
    studium.series.list(),
    // the problem list has neither the module's id nor the tags
    paperless.documents.list({
      id__in: wanted.map((i) => i.document.id).join(','),
      fields: 'id,correspondent,document_type,tags',
      page_size: wanted.length,
    }),
  ]);
  const documents = new Map(response.results.map((d) => [d.id, d]));
  const modules = new Map<number, StudiumProblemItem[]>();
  for (const item of wanted) {
    const correspondent = documents.get(item.document.id)?.correspondent;
    if (!correspondent) continue;
    modules.set(correspondent, [...(modules.get(correspondent) ?? []), item]);
  }

  await Promise.all(
    Array.from(modules, async ([correspondent, moduleItems]) => {
      const days = moduleItems.map((i) => (i.document.created ?? '').slice(0, 10)).sort();
      const events = await studium.events({
        correspondent,
        start: shiftDayKey(days[0], -DATE_CANDIDATE_WINDOW_DAYS),
        end: shiftDayKey(days[days.length - 1], DATE_CANDIDATE_WINDOW_DAYS),
      });
      for (const item of moduleItems) {
        const doc = documents.get(item.document.id);
        const candidate = {
          id: item.document.id,
          document_type: doc?.document_type ?? null,
          tags: doc?.tags ?? [],
          created: item.document.created,
        };
        const byDate = item.problem === 'no_event';
        const offered = byDate ? dateCandidates(events, series, candidate) : dayCandidates(events, series, candidate);
        const several = byDate
          ? offered.filter((event) => hasSeveralNoteEvents(events, series, candidate, eventDayKey(event)))
          : [];
        result.set(item.document.id, {
          correspondentId: correspondent,
          events: offered,
          severalOnDay: new Set(several.map((event) => event.id)),
        });
      }
    }),
  );
  return result;
}
