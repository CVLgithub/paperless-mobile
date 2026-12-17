/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import { classifyTokenError } from '../paperless'
import { encodeQuery, messagesFromBody } from '../http'
import { normalizeServerUrl } from '../../lib/serverPresets'

describe('login helpers', () => {
  it('detects the MFA states of POST /api/token/', () => {
    expect(classifyTokenError({ non_field_errors: ['MFA code is required'] }).kind).toBe('mfa_required')
    expect(classifyTokenError({ non_field_errors: ['Invalid MFA code'] }).kind).toBe('mfa_invalid')
    expect(classifyTokenError({ non_field_errors: ['Unable to log in with provided credentials.'] }).kind).toBe(
      'credentials',
    )
  })

  it('collects DRF error messages', () => {
    expect(messagesFromBody({ detail: 'Nope' })).toEqual(['Nope'])
    expect(messagesFromBody({ title: ['too long'], non_field_errors: ['x'] })).toEqual(['title: too long', 'x'])
    expect(messagesFromBody('<!DOCTYPE html><html></html>')).toEqual([])
  })

  it('encodes queries with repeated keys and skips empty values', () => {
    expect(encodeQuery({ status: ['pending', 'started'], a: undefined, b: null, q: 'ä b' })).toBe(
      '?status=pending&status=started&q=%C3%A4%20b',
    )
    expect(encodeQuery({})).toBe('')
  })

  it('normalises server URLs', () => {
    expect(normalizeServerUrl('paperless.pi')).toBe('https://paperless.pi')
    expect(normalizeServerUrl('http://100.120.88.96:8091/api/')).toBe('http://100.120.88.96:8091')
    expect(normalizeServerUrl('HTTPS://paperless-r.pi///')).toBe('https://paperless-r.pi')
    expect(normalizeServerUrl('ftp://x')).toBeNull()
    expect(normalizeServerUrl('  ')).toBeNull()
  })
})
