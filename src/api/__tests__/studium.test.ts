/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import type { ApiClient } from '../client'
import { apiStateFromMeta, chunk, createStudiumApi, type StudiumApiState } from '../studium'

interface Call {
  path: string
  method: string
  query?: Record<string, unknown>
}

/** Fake client: `meta/` answers as given, every other request is recorded. */
function fakeClient(meta: { status: number; contentType: string; body: unknown } | 'offline') {
  const calls: Call[] = []
  const client = {
    async fetchRaw(path: string) {
      calls.push({ path, method: 'GET' })
      if (meta === 'offline') throw new Error('network')
      return {
        ok: meta.status >= 200 && meta.status < 300,
        status: meta.status,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? meta.contentType : null) },
        json: async () => meta.body,
      }
    },
    async request(path: string, options: { method?: string; query?: Record<string, unknown> } = {}) {
      calls.push({ path, method: options.method ?? 'GET', query: options.query })
      return path.includes('dry_run') || options.query?.dry_run ? { preview: { renumbered: [] } } : []
    },
    async get(path: string, query?: Record<string, unknown>) {
      calls.push({ path, method: 'GET', query })
      return []
    },
    async patch(path: string) {
      calls.push({ path, method: 'PATCH' })
      return {}
    },
  }
  return { client: client as unknown as ApiClient, calls }
}

const JSON_TYPE = 'application/json'

describe('Studium API level gate', () => {
  it('needs a JSON answer with a numeric api_level', () => {
    expect(apiStateFromMeta({ ok: true, status: 200, contentType: JSON_TYPE, body: { api_level: 2 } })).toEqual({
      status: 'ok',
      apiLevel: 2,
    })
    expect(apiStateFromMeta({ ok: true, status: 200, contentType: JSON_TYPE, body: { api_level: 3 } }).status).toBe('ok')
    // old server: the frontend answers with HTML and status 200
    expect(apiStateFromMeta({ ok: true, status: 200, contentType: 'text/html; charset=utf-8', body: null })).toEqual({
      status: 'outdated',
      apiLevel: 1,
    })
    expect(apiStateFromMeta({ ok: true, status: 200, contentType: JSON_TYPE, body: { api_level: '2' } }).status).toBe(
      'outdated',
    )
    expect(apiStateFromMeta({ ok: false, status: 404, contentType: JSON_TYPE, body: { detail: 'x' } }).status).toBe(
      'outdated',
    )
    expect(apiStateFromMeta({ ok: true, status: 200, contentType: JSON_TYPE, body: { api_level: 1 } })).toEqual({
      status: 'outdated',
      apiLevel: 1,
    })
  })

  it('keeps errors unknown instead of guessing', () => {
    expect(apiStateFromMeta({ ok: false, status: 502, contentType: 'text/html', body: null }).status).toBe('unknown')
    expect(apiStateFromMeta({ ok: false, status: 401, contentType: JSON_TYPE, body: null }).status).toBe('unknown')
  })

  for (const [label, meta, expected] of [
    ['an old server (HTML)', { status: 200, contentType: 'text/html', body: null }, 'outdated'],
    ['an unreachable server', 'offline', 'unknown'],
  ] as const) {
    it(`never sends level 2 requests to ${label}`, async () => {
      const states: StudiumApiState[] = []
      const { client, calls } = fakeClient(meta)
      const api = createStudiumApi(client, (s) => states.push(s))
      expect(await api.series.previewCreate({} as never)).toBeNull()
      expect(await api.lectureFreePeriods.previewDelete(4)).toBeNull()
      expect(await api.manualAssignments()).toEqual([])
      expect(await api.dismissedHints()).toEqual([])
      let rejected = false
      try {
        await api.documentAssignment.setDismissedHints(1, ['duplicate'])
      } catch {
        rejected = true
      }
      expect(rejected).toBe(true)
      const sent = calls.filter((c) => !c.path.endsWith('meta/'))
      expect(sent).toEqual([])
      expect(api.apiState.status).toBe(expected)
      expect(states[states.length - 1].status).toBe(expected)
    })
  }

  it('sends dry runs and level 2 requests to a level 2 server', async () => {
    const { client, calls } = fakeClient({ status: 200, contentType: JSON_TYPE, body: { api_level: 2 } })
    const api = createStudiumApi(client)
    const preview = await api.series.previewUpdate(3, { name: 'VL' })
    expect(preview).toEqual({ renumbered: [] })
    await api.manualAssignments()
    await api.dismissedHints()
    expect(calls.filter((c) => c.path.endsWith('meta/')).length).toBe(1)
    expect(calls.find((c) => c.path === '/api/studium/series/3/')).toMatchObject({
      method: 'PATCH',
      query: { dry_run: '1' },
    })
    expect(calls.some((c) => c.path === '/api/studium/assignments/manual/')).toBe(true)
    expect(calls.find((c) => c.path === '/api/studium/problems/')?.query).toEqual({ dismissed: '1' })
  })

  it('batches badge requests by 200 ids', async () => {
    const { client, calls } = fakeClient({ status: 200, contentType: JSON_TYPE, body: { api_level: 2 } })
    const api = createStudiumApi(client)
    await api.assignments(Array.from({ length: 450 }, (_, i) => i + 1))
    const batches = calls.filter((c) => c.path === '/api/studium/assignments/')
    expect(batches.length).toBe(3)
    expect(String(batches[2].query?.documents).split(',').length).toBe(50)
    expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]])
  })
})
