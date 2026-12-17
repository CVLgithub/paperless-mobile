/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../../testing/expect'
import { formatCustomFieldValue, normalizeCustomFieldValue } from '../customFieldValues'

describe('normalizeCustomFieldValue', () => {
  it('converts numbers', () => {
    expect(normalizeCustomFieldValue('integer', '42')).toEqual({ ok: true, value: 42 })
    expect(normalizeCustomFieldValue('integer', '4.2').ok).toBe(false)
    expect(normalizeCustomFieldValue('float', '3,5')).toEqual({ ok: true, value: 3.5 })
  })

  it('normalizes money', () => {
    expect(normalizeCustomFieldValue('monetary', 'eur12,5')).toEqual({ ok: true, value: 'EUR12.50' })
    expect(normalizeCustomFieldValue('monetary', '7')).toEqual({ ok: true, value: '7.00' })
    expect(normalizeCustomFieldValue('monetary', 'abc').ok).toBe(false)
  })

  it('handles empty values per type', () => {
    expect(normalizeCustomFieldValue('string', '')).toEqual({ ok: true, value: null })
    expect(normalizeCustomFieldValue('boolean', null)).toEqual({ ok: true, value: false })
    expect(normalizeCustomFieldValue('documentlink', undefined)).toEqual({ ok: true, value: [] })
  })

  it('checks dates', () => {
    expect(normalizeCustomFieldValue('date', '2026-12-17')).toEqual({ ok: true, value: '2026-12-17' })
    expect(normalizeCustomFieldValue('date', '17.12.2026').ok).toBe(false)
  })
})

describe('formatCustomFieldValue', () => {
  it('formats booleans and selects', () => {
    expect(formatCustomFieldValue('boolean', true)).toBe('Ja')
    expect(formatCustomFieldValue('select', 'a1', [{ id: 'a1', label: 'Erste' }])).toBe('Erste')
    expect(formatCustomFieldValue('string', null)).toBe('–')
  })
})
