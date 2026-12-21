/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import type { PaperlessTask } from '../../api/types'
import {
  advance,
  buildExpectedMergedFilename,
  matchesConsumeTask,
  mergeStep,
  uploadTaskOutcome,
  type MergeProgress,
} from '../taskTracking'

let nextId = 1
function task(overrides: Partial<PaperlessTask>): PaperlessTask {
  return {
    id: nextId++,
    task_id: `t${nextId}`,
    task_type: 'consume_file',
    status: 'pending',
    date_created: '2026-12-17T10:00:10Z',
    acknowledged: false,
    ...overrides,
  }
}

const START = Date.parse('2026-12-17T10:00:00Z')
const base: MergeProgress = { phase: 'merging', progress: 22 }
const expectedFilename = buildExpectedMergedFilename([4, 7])

describe('taskTracking', () => {
  it('builds the merged file name like the server', () => {
    expect(expectedFilename).toBe('4_7_merged.pdf')
    expect(buildExpectedMergedFilename(Array.from({ length: 60 }, (_, i) => i + 100)).length).toBe(100 + '_merged.pdf'.length)
  })

  it('never lowers the progress', () => {
    expect(advance({ phase: 'ocr', progress: 58 }, { phase: 'ocr', progress: 48 }).progress).toBe(58)
  })

  it('matches only the consume task of the merged file created after the start', () => {
    const ok = task({ input_data: { filename: expectedFilename } })
    expect(matchesConsumeTask(ok, expectedFilename, START)).toBe(true)
    expect(matchesConsumeTask(task({ input_data: { filename: 'x.pdf' } }), expectedFilename, START)).toBe(false)
    expect(
      matchesConsumeTask(task({ input_data: { filename: expectedFilename }, date_created: '2026-12-17T09:00:00Z' }), expectedFilename, START),
    ).toBe(false)
    expect(matchesConsumeTask(task({ task_file_name: expectedFilename }), expectedFilename, START)).toBe(true)
  })

  it('walks the two stages: merge task, then consume task', () => {
    const opts = { mergeTaskId: 'm1', expectedFilename, startedAtMs: START, ocrStartedAtMs: null, nowMs: START + 3000 }
    const merge = task({ task_id: 'm1', task_type: 'bulk_update', status: 'success' })
    let step = mergeStep(base, [merge], opts)
    expect(step.state).toMatchObject({ phase: 'ocr', progress: 48 })
    expect(step.ocrStartedAtMs).toBe(START + 3000)

    const consumeRunning = task({ status: 'started', input_data: { filename: expectedFilename } })
    step = mergeStep(step.state, [merge, consumeRunning], { ...opts, ocrStartedAtMs: step.ocrStartedAtMs, nowMs: START + 6000 })
    expect(step.state).toMatchObject({ phase: 'archiving', progress: 80 })

    const consumeDone = task({ status: 'success', input_data: { filename: expectedFilename }, related_document_ids: [99] })
    step = mergeStep(step.state, [merge, consumeDone], { ...opts, ocrStartedAtMs: step.ocrStartedAtMs, nowMs: START + 9000 })
    expect(step.state).toMatchObject({ phase: 'completed', progress: 100, documentId: 99 })
  })

  it('completes directly when the merge task names the document and reports failures', () => {
    const opts = { mergeTaskId: 'm2', expectedFilename, startedAtMs: START, ocrStartedAtMs: null, nowMs: START }
    expect(
      mergeStep(base, [task({ task_id: 'm2', status: 'success', related_document_ids: [5] })], opts).state,
    ).toMatchObject({ phase: 'completed', documentId: 5 })
    expect(
      mergeStep(base, [task({ task_id: 'm2', status: 'failure', result_data: { error: 'kaputt' } })], opts).state,
    ).toMatchObject({ phase: 'error', errorMessage: 'kaputt' })
  })

  it('reads the outcome of an upload task', () => {
    expect(uploadTaskOutcome(undefined).state).toBe('running')
    expect(uploadTaskOutcome(task({ status: 'success', related_document_ids: [12] }))).toEqual({
      state: 'done',
      documentId: 12,
      duplicate: false,
    })
    expect(uploadTaskOutcome(task({ status: 'failure', result: 'Not consuming x: It is a duplicate of y' }))).toEqual({
      state: 'error',
      message: 'Dieses Dokument ist bereits vorhanden.',
    })
  })
})
