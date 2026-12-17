/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import { MENU_EDGE, MENU_GAP, placeMenu } from '../menuPlacement'

const phone = { width: 393, height: 852, safeTop: 59, safeBottom: 34 }
const menu = { width: 290, height: 300 }

describe('placeMenu', () => {
  it('drops down under a header button and lines up with its right edge', () => {
    const p = placeMenu({ x: 280, y: 70, width: 44, height: 44 }, menu, phone)
    expect(p.top).toBe(70 + 44 + MENU_GAP)
    expect(p.left).toBe(280 + 44 - 290)
    expect(p.originX).toBe('right')
    expect(p.originY).toBe('top')
  })

  it('lines up with the left edge for buttons in the left half', () => {
    const p = placeMenu({ x: 20, y: 300, width: 36, height: 36 }, menu, phone)
    expect(p.left).toBe(20)
    expect(p.originX).toBe('left')
  })

  it('opens upwards when the space under the button is too small', () => {
    const anchor = { x: 340, y: 700, width: 36, height: 36 }
    const p = placeMenu(anchor, menu, phone)
    expect(p.originY).toBe('bottom')
    expect(p.top).toBe(700 - MENU_GAP - 300)
  })

  it('takes the larger side and scrolls when neither side fits', () => {
    const tall = { width: 290, height: 900 }
    const p = placeMenu({ x: 340, y: 600, width: 36, height: 36 }, tall, phone)
    const above = 600 - MENU_GAP - phone.safeTop - MENU_EDGE
    expect(p.originY).toBe('bottom')
    expect(p.maxHeight).toBe(above)
    expect(p.top).toBe(phone.safeTop + MENU_EDGE)
  })

  it('stays on screen on narrow phones', () => {
    const p = placeMenu({ x: 4, y: 70, width: 36, height: 36 }, { width: 304, height: 200 }, { ...phone, width: 320 })
    expect(p.left).toBe(MENU_EDGE)
    const q = placeMenu({ x: 300, y: 70, width: 36, height: 36 }, { width: 304, height: 200 }, { ...phone, width: 320 })
    expect(q.left).toBe(320 - MENU_EDGE - 304)
  })
})
