/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import { inlineTitleOffset } from '../headerLayout'

describe('inlineTitleOffset', () => {
  it('centres the title on the bar when it fits between the buttons', () => {
    // 393 wide bar, back button 44 left (region starts at 16 + 44 + 8), one button right
    const offset = inlineTitleOffset(393, 68, 325, 80)
    expect(68 + offset).toBe(393 / 2 - 40)
  })

  it('shifts the title away from wide trailing buttons instead of overlapping them', () => {
    // Übersicht: no leading button, three 44 pt buttons (148 + 8 gap) on the right
    const regionStart = 16
    const regionEnd = 393 - 16 - 156
    const offset = inlineTitleOffset(393, regionStart, regionEnd, 80)
    expect(regionStart + offset + 80).toBe(regionEnd)
  })

  it('never moves the title left of the region start', () => {
    expect(inlineTitleOffset(393, 200, 377, 100)).toBe(0)
  })

  it('keeps an overlong (truncated) title at the region start', () => {
    expect(inlineTitleOffset(393, 16, 221, 205)).toBe(0)
    expect(inlineTitleOffset(393, 16, 221, 400)).toBe(0)
  })

  it('returns 0 before anything is measured', () => {
    expect(inlineTitleOffset(0, 16, -16, 0)).toBe(0)
    expect(inlineTitleOffset(393, 16, 377, 0)).toBe(0)
  })
})
