// Port of paperless-ngx/src-ui/src/app/components/studium/studium-problems/studium-problems-utils.ts (Angular-free).
import type {
  StudiumDocumentSummary,
  StudiumManualAssignment,
  StudiumProblemItem,
} from './types'
import { activeHints } from './utils'

export type StudiumProblemTab = 'problems' | 'hints' | 'manual'

export interface StudiumProblemGroup<
  T extends { document: StudiumDocumentSummary } = StudiumProblemItem,
> {
  key: string
  /** module (correspondent) name */
  title: string
  items: T[]
}

export const STUDIUM_NO_MODULE_LABEL = 'Ohne Modul'

/**
 * Splits the items of `GET problems/`: "Probleme" are the items with a
 * `problem`, "Hinweise" the items that only carry hints (not dismissed ones).
 */
export function splitProblemItems(items: StudiumProblemItem[]): {
  problems: StudiumProblemItem[]
  hints: StudiumProblemItem[]
} {
  const problems: StudiumProblemItem[] = []
  const hints: StudiumProblemItem[] = []
  for (const item of items) {
    if (item.problem) problems.push(item)
    else if (activeHints(item).length) hints.push(item)
  }
  return { problems, hints }
}

/** Groups by module name (sorted, "Ohne Modul" last), items by date. */
export function groupProblemsByModule<
  T extends { document: StudiumDocumentSummary },
>(items: T[]): StudiumProblemGroup<T>[] {
  const groups = new Map<string, StudiumProblemGroup<T>>()
  for (const item of items) {
    const name = item.document.correspondent_name?.trim() || ''
    const key = name || '\u0000'
    let group = groups.get(key)
    if (!group) {
      group = { key, title: name || STUDIUM_NO_MODULE_LABEL, items: [] }
      groups.set(key, group)
    }
    group.items.push(item)
  }
  for (const group of groups.values()) {
    group.items.sort(
      (a, b) =>
        (a.document.created ?? '').localeCompare(b.document.created ?? '') ||
        a.document.id - b.document.id
    )
  }
  return Array.from(groups.values()).sort((a, b) => {
    if (a.key === '\u0000') return 1
    if (b.key === '\u0000') return -1
    return a.title.localeCompare(b.title, 'de')
  })
}

/** What "Zurück auf automatisch" would result in. */
export function automaticText(item: StudiumManualAssignment): string {
  const { event_id, label, problem } = item.automatic
  const problemText =
    problem === 'no_event'
      ? 'kein Termin am Tag (Problem)'
      : problem === 'ambiguous'
        ? 'mehrere Termine am Tag (Problem)'
        : ''
  if (event_id !== null) {
    const event = label ?? 'ein Termin ohne Nummer'
    return problemText ? `${event}, ${problemText}` : event
  }
  return problemText || 'kein Termin'
}
