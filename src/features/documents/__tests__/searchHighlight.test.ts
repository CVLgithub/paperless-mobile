/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../../testing/expect'
import { countMatches, parseHighlights, splitByQuery } from '../searchHighlight'

describe('parseHighlights', () => {
  it('splits em tags into highlighted segments', () => {
    expect(parseHighlights('Die <em>Rechnung</em> vom &amp; Mai')).toEqual([
      { text: 'Die ', highlight: false },
      { text: 'Rechnung', highlight: true },
      { text: ' vom & Mai', highlight: false },
    ])
  })

  it('supports span.match and strips other markup', () => {
    expect(parseHighlights('<b>a</b> <span class="match">b</span>')).toEqual([
      { text: 'a ', highlight: false },
      { text: 'b', highlight: true },
    ])
  })

  it('is empty without input', () => {
    expect(parseHighlights(null)).toEqual([])
  })
})

describe('splitByQuery', () => {
  it('finds case-insensitive matches', () => {
    expect(splitByQuery('Abc abc', 'ABC')).toEqual([
      { text: 'Abc', highlight: true },
      { text: ' ', highlight: false },
      { text: 'abc', highlight: true },
    ])
    expect(countMatches('Abc abc', 'b')).toBe(2)
    expect(splitByQuery('x', '')).toEqual([{ text: 'x', highlight: false }])
  })
})

describe('versionDisplayLabel', () => {
  it('labels newest first', async () => {
    const { versionDisplayLabel } = await import('../versionLabels')
    const versions = [{ is_root: false }, { is_root: false }, { is_root: true }]
    expect(versionDisplayLabel(versions, 0)).toBe('v3 · Aktuell')
    expect(versionDisplayLabel(versions, 1)).toBe('v2')
    expect(versionDisplayLabel(versions, 2)).toBe('v1 · Original')
  })
})
