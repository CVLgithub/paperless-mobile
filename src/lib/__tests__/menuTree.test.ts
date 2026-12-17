/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import { buildNativeMenu, groupMenuEntries, type MenuEntry } from '../menuTree'

const symbols: Record<string, string> = { share: 'square.and.arrow.up', trash: 'trash', select: 'checkmark.circle' }
const symbolFor = (icon: string) => symbols[icon] ?? null

const sortMenu: MenuEntry[] = [
  { label: 'Auswählen', icon: 'select' },
  { label: 'Als Liste anzeigen', icon: 'unknown' },
  { label: 'Nach Datum sortieren', checked: true },
  { label: 'Nach Name sortieren', checked: false },
  { label: 'Älteste zuerst' },
]

describe('groupMenuEntries', () => {
  it('splits plain actions, choices and destructive actions', () => {
    const groups = groupMenuEntries([...sortMenu, { label: 'Löschen', destructive: true }])
    expect(groups.map((g) => g.map((e) => e.label))).toEqual([
      ['Auswählen', 'Als Liste anzeigen'],
      ['Nach Datum sortieren', 'Nach Name sortieren'],
      ['Älteste zuerst'],
      ['Löschen'],
    ])
  })
})

describe('buildNativeMenu', () => {
  it('makes one untitled inline section per group with index ids', () => {
    const tree = buildNativeMenu(sortMenu, undefined, symbolFor)
    expect(tree.map((s) => [s.id, s.title, s.displayInline])).toEqual([
      ['group-0', '', true],
      ['group-1', '', true],
      ['group-2', '', true],
    ])
    expect(tree[0].subactions?.map((a) => [a.id, a.title, a.image])).toEqual([
      ['0', 'Auswählen', 'checkmark.circle'],
      ['1', 'Als Liste anzeigen', undefined],
    ])
    expect(tree[1].subactions?.map((a) => [a.id, a.state])).toEqual([
      ['2', 'on'],
      ['3', 'off'],
    ])
    expect(tree[2].subactions?.[0].state).toBe(undefined)
  })

  it('puts the header on the first section and marks destructive and disabled entries', () => {
    const tree = buildNativeMenu(
      [
        { label: 'Teilen', icon: 'share', disabled: true },
        { label: 'In den Papierkorb', icon: 'trash', destructive: true },
      ],
      'E1-S12',
      symbolFor,
    )
    expect(tree.map((s) => s.title)).toEqual(['E1-S12', ''])
    expect(tree[0].subactions?.[0].attributes).toEqual({ destructive: undefined, disabled: true })
    expect(tree[1].subactions?.[0]).toEqual({
      id: '1',
      title: 'In den Papierkorb',
      image: 'trash',
      state: undefined,
      attributes: { destructive: true, disabled: undefined },
    })
  })

  it('stays flat for a single group without header', () => {
    const tree = buildNativeMenu([{ label: 'Dokument öffnen' }, { label: 'Titel anpassen' }], undefined, symbolFor)
    expect(tree.map((a) => [a.id, a.title, a.subactions])).toEqual([
      ['0', 'Dokument öffnen', undefined],
      ['1', 'Titel anpassen', undefined],
    ])
  })
})
