/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import type { PaperlessDocument } from '../../api/types'
import { groupDocumentsByRecency, isDateSortField } from '../documentGroups'

// Ported from redesign-document-groups.spec.ts (dates as ISO strings, like the API delivers them).
describe('groupDocumentsByRecency', () => {
  it('groups documents into Heute hinzugefügt, Diese Woche, and Älter', () => {
    const now = new Date('2026-11-20T14:00:00Z')
    const docs: PaperlessDocument[] = [
      { id: 1, title: 'Heute', added: '2026-11-20T09:00:00Z' },
      { id: 2, title: 'Diese Woche', added: '2026-11-17T09:00:00Z' },
      { id: 3, title: 'Älter', added: '2026-09-01T09:00:00Z' },
    ]

    const groups = groupDocumentsByRecency(docs, 'created', now)
    expect(groups.map((g) => g.key)).toEqual(['today', 'week', 'older'])
    expect(groups.map((g) => g.label)).toEqual(['Heute hinzugefügt', 'Diese Woche', 'Älter'])
    expect(groups[0].documents.map((d) => d.id)).toEqual([1])
    expect(groups[1].documents.map((d) => d.id)).toEqual([2])
    expect(groups[2].documents.map((d) => d.id)).toEqual([3])
  })

  it('omits empty groups', () => {
    const now = new Date('2026-11-20T14:00:00Z')
    const docs: PaperlessDocument[] = [{ id: 10, title: 'Alt', added: '2025-01-01T00:00:00Z' }]
    const groups = groupDocumentsByRecency(docs, 'created', now)
    expect(groups.length).toBe(1)
    expect(groups[0].key).toBe('older')
  })

  it('returns flat group when sorting by non-date field', () => {
    const docs: PaperlessDocument[] = [
      { id: 1, title: 'Alpha' },
      { id: 2, title: 'Beta' },
    ]
    const groups = groupDocumentsByRecency(docs, 'title')
    expect(groups.length).toBe(1)
    expect(groups[0].key).toBe('all')
    expect(groups[0].documents).toBe(docs)
  })

  it('falls back to created and treats reversed date fields as date sorts', () => {
    const now = new Date('2026-11-20T14:00:00Z')
    const groups = groupDocumentsByRecency([{ id: 1, created: '2026-11-20' }], '-created', now)
    expect(groups.map((g) => g.key)).toEqual(['today'])
    expect(isDateSortField('-modified')).toBe(true)
    expect(isDateSortField(null)).toBe(true)
    expect(isDateSortField('correspondent__name')).toBe(false)
  })
})
