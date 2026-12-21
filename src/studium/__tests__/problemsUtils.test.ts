/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
// Ported from paperless-ngx/src-ui (studium-problems-utils.spec.ts).
import type { StudiumProblemItem } from '../types'
import {
  groupProblemsByModule,
  splitProblemItems,
  STUDIUM_NO_MODULE_LABEL,
} from '../problemsUtils'

function item(
  id: number,
  module: string | null,
  problem: StudiumProblemItem['problem'],
  hints: StudiumProblemItem['hints'] = [],
  created = '2026-11-17'
): StudiumProblemItem {
  return {
    document: {
      id,
      title: `doc ${id}`,
      created,
      correspondent_name: module,
      document_type: null,
    },
    problem,
    hints,
    event: null,
  }
}

describe('splitProblemItems', () => {
  it('separates problems from items that only have hints', () => {
    const a = item(1, 'E1', 'no_event')
    const b = item(2, 'E1', null, ['duplicate'])
    const c = item(3, 'E2', 'ambiguous', ['date_mismatch'])
    const d = item(4, 'E2', null, [])
    const { problems, hints } = splitProblemItems([a, b, c, d])
    expect(problems).toEqual([a, c])
    expect(hints).toEqual([b])
  })
})

describe('groupProblemsByModule', () => {
  it('groups by module, sorted, without module last', () => {
    const groups = groupProblemsByModule([
      item(1, 'E2', 'no_event'),
      item(2, null, 'no_event'),
      item(3, 'E1', 'no_event', [], '2026-11-20'),
      item(4, 'E1', 'no_event', [], '2026-11-10'),
    ])
    expect(groups.map((g) => g.title)).toEqual([
      'E1',
      'E2',
      STUDIUM_NO_MODULE_LABEL,
    ])
    expect(groups[0].items.map((i) => i.document.id)).toEqual([4, 3])
  })

  it('returns no groups for no items', () => {
    expect(groupProblemsByModule([])).toEqual([])
  })
})
