/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import type { PaperlessDocument } from '../../api/types'
import {
  countUnread,
  evaluateUnread,
  extractVersionInboxEntries,
  isDocumentUnread,
  loadReadState,
  markAllAsRead,
  markAsRead,
  parseReadState,
  saveReadState,
  withUnread,
  type KeyValueStorage,
  type VersionInboxReadState,
} from '../versionInbox'

// Behaviour ported from version-inbox.service.spec.ts.
function makeDoc(doc: Partial<PaperlessDocument> & { id: number }): PaperlessDocument {
  return { title: `Dokument ${doc.id}`, modified: '2026-11-25T12:00:00Z', ...doc }
}

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value)
    },
  }
}

const empty: VersionInboxReadState = { seenVersionIds: {} }

describe('versionInbox', () => {
  it('extracts only documents with more than one version and sorts by latest version added timestamp', () => {
    const entries = extractVersionInboxEntries([
      makeDoc({ id: 1, title: 'Nur eine Version', versions: [{ id: 1, added: '2026-11-25T12:00:00Z', is_root: true }] }),
      makeDoc({
        id: 2,
        title: 'Ältere neue Version',
        modified: '2026-11-25T13:00:00Z',
        versions: [
          { id: 21, added: '2026-11-24T09:00:00Z', version_label: ' Korrektur ', is_root: false },
          { id: 2, added: '2026-11-01T09:00:00Z', is_root: true },
        ],
      }),
      makeDoc({
        id: 3,
        title: 'Neueste Version',
        modified: '2026-11-25T11:00:00Z',
        versions: [
          { id: 32, added: '2026-11-25T10:30:00Z', version_label: 'v3 Final', is_root: false },
          { id: 31, added: '2026-11-20T08:00:00Z', is_root: false },
          { id: 3, added: '2026-11-10T08:00:00Z', is_root: true },
        ],
      }),
    ])

    expect(entries.map((e) => e.documentId)).toEqual([3, 2])
    expect(entries[0]).toMatchObject({ documentId: 3, versionCount: 3, latestVersionId: 32, latestVersionLabel: 'v3 Final' })
    expect(entries[1]).toMatchObject({ documentId: 2, versionCount: 2, latestVersionId: 21, latestVersionLabel: 'Korrektur' })
  })

  it('marks a document read and unread again when a newer version arrives', () => {
    const first = extractVersionInboxEntries([
      makeDoc({
        id: 42,
        versions: [
          { id: 200, added: '2026-11-24T12:00:00Z', is_root: false },
          { id: 42, added: '2026-01-01T12:00:00Z', is_root: true },
        ],
      }),
    ])
    expect(countUnread(first, empty)).toBe(1)

    const state = markAsRead(empty, 42, 200)
    expect(countUnread(first, state)).toBe(0)
    expect(withUnread(first, state)[0].unread).toBe(false)
    expect(state.seenVersionIds['42']).toBe(200)
    // unchanged state keeps its identity
    expect(markAsRead(state, 42, 200)).toBe(state)

    const second = extractVersionInboxEntries([
      makeDoc({
        id: 42,
        versions: [
          { id: 201, added: '2026-11-25T14:00:00Z', version_label: 'Auto-Update', is_root: false },
          { id: 200, added: '2026-11-24T12:00:00Z', is_root: false },
          { id: 42, added: '2026-01-01T12:00:00Z', is_root: true },
        ],
      }),
    ])
    const items = withUnread(second, state)
    expect(countUnread(second, state)).toBe(1)
    expect(items[0].unread).toBe(true)
    expect(items[0].versionCount).toBe(3)
  })

  it('marks all loaded items read and keeps newer future items unread', () => {
    const entries = extractVersionInboxEntries([
      makeDoc({
        id: 5,
        versions: [
          { id: 51, added: '2026-11-20T10:00:00Z', is_root: false },
          { id: 5, added: '2026-01-01T10:00:00Z', is_root: true },
        ],
      }),
      makeDoc({
        id: 6,
        versions: [
          { id: 61, added: '2026-11-22T10:00:00Z', is_root: false },
          { id: 6, added: '2026-01-01T10:00:00Z', is_root: true },
        ],
      }),
    ])
    expect(countUnread(entries, empty)).toBe(2)
    const state = markAllAsRead(empty, entries)
    expect(countUnread(entries, state)).toBe(0)
    expect(state.readAllBeforeMs).toBe(Date.parse('2026-11-22T10:00:00Z'))

    const olderUnseen = makeDoc({
      id: 99,
      versions: [
        { id: 991, added: '2026-11-21T10:00:00Z', is_root: false },
        { id: 99, added: '2026-01-01T10:00:00Z', is_root: true },
      ],
    })
    expect(isDocumentUnread(state, olderUnseen)).toBe(false)

    const newer = makeDoc({
      id: 100,
      versions: [
        { id: 1001, added: '2026-11-25T15:00:00Z', is_root: false },
        { id: 100, added: '2026-01-01T10:00:00Z', is_root: true },
      ],
    })
    expect(isDocumentUnread(state, newer)).toBe(true)
  })

  it('evaluates the four unread steps in order', () => {
    const state: VersionInboxReadState = { seenVersionIds: { '1': 10, '2': 20 }, readAllBeforeMs: 1000 }
    // 1. exactly this version seen
    expect(evaluateUnread(state, 1, 10, 5000)).toBe(false)
    // 2. an older version seen: a newer one wins even before the cutoff
    expect(evaluateUnread(state, 2, 21, 500)).toBe(true)
    // 3. never seen, added before the cutoff
    expect(evaluateUnread(state, 3, 30, 900)).toBe(false)
    // 4. never seen, after the cutoff or without a timestamp
    expect(evaluateUnread(state, 3, 30, 1500)).toBe(true)
    expect(evaluateUnread(state, 3, 30, 0)).toBe(true)
  })

  it('ignores documents without versions', () => {
    expect(isDocumentUnread(empty, makeDoc({ id: 1 }))).toBe(false)
    expect(isDocumentUnread(empty, makeDoc({ id: 1, versions: [{ id: 1, is_root: true }] }))).toBe(false)
  })

  it('round-trips the read state through storage and drops invalid parts', async () => {
    const storage = memoryStorage()
    expect(await loadReadState(storage)).toEqual(empty)
    await saveReadState(storage, { seenVersionIds: { '4': 40 }, readAllBeforeMs: 123 })
    expect(await loadReadState(storage)).toEqual({ seenVersionIds: { '4': 40 }, readAllBeforeMs: 123 })
    expect(parseReadState('{"seenVersionIds":{"1":"x","2":7},"readAllBeforeMs":"no"}')).toEqual({
      seenVersionIds: { '2': 7 },
    })
    expect(parseReadState('not json')).toEqual(empty)
  })
})
