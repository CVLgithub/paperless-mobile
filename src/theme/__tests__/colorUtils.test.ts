/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import {
  contrastTextForBg,
  correspondentColor,
  hexWithAlpha,
  mixHex,
  parseHex,
  studiumTileColors,
} from '../colorUtils'
import { colors, MODULE_COLOR_PALETTE } from '../tokens'
import { resolveIcon, resolveMciName, resolveSfSymbol } from '../sfSymbols'

describe('colorUtils', () => {
  it('parses short and long hex', () => {
    expect(parseHex('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 })
    expect(parseHex('0671E3')).toEqual({ r: 6, g: 113, b: 227, a: 1 })
    expect(parseHex('#00000080')?.a).toBeCloseTo(0.5, 2)
    expect(parseHex('nope')).toBeNull()
  })

  it('mixes like color-mix in srgb', () => {
    expect(mixHex('#ffffff', '#000000', 0.5)).toBe('#808080')
    expect(mixHex('#ffffff', '#0671e3', 0)).toBe('#ffffff')
    expect(mixHex('#ffffff', '#0671e3', 1)).toBe('#0671e3')
  })

  it('builds rgba strings', () => {
    expect(hexWithAlpha('#0671e3', 0.14)).toBe('rgba(6, 113, 227, 0.14)')
  })

  it('picks readable text', () => {
    expect(contrastTextForBg('#ffffff')).toBe(colors.light.text)
    expect(contrastTextForBg('#1c4e80')).toBe('#ffffff')
  })

  it('uses the web palette rule for correspondents', () => {
    expect(correspondentColor(0)).toBe(MODULE_COLOR_PALETTE[0])
    expect(correspondentColor(9)).toBe(MODULE_COLOR_PALETTE[1])
    expect(correspondentColor(-3)).toBe(MODULE_COLOR_PALETTE[3])
    expect(correspondentColor(null)).toBe(colors.light.neutralSeries)
  })

  it('derives calendar tile colours per status', () => {
    const normal = studiumTileColors('#1c4e80', false, 'documented')
    expect(normal.background).toBe(mixHex('#ffffff', '#1c4e80', 0.17))
    expect(normal.stripe).toBe('#1c4e80')
    expect(studiumTileColors('#1c4e80', false, 'gap').border).toBe(colors.light.warnBorder)
    expect(studiumTileColors('#1c4e80', true, 'done').background).toBe(mixHex(colors.dark.surface, '#1c4e80', 0.07))
    expect(studiumTileColors('#1c4e80', false, 'cancelled').strikeThrough).toBe(true)
    expect(studiumTileColors(null, false, 'neutral').dashed).toBe(true)
  })
})

describe('sfSymbols', () => {
  it('maps semantic names, aliases and raw MCI names', () => {
    expect(resolveSfSymbol('studium')).toBe('graduationcap')
    expect(resolveSfSymbol('studium', true)).toBe('graduationcap.fill')
    expect(resolveIcon('check-circle-fill')?.sf).toBe('checkmark.circle.fill')
    expect(resolveMciName('mdi:account')).toBe('account')
    expect(resolveSfSymbol('account')).toBeNull()
  })
})
