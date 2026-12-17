/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import {
  DEFAULT_SAVED_VIEW_ICON,
  ICONS,
  SAVED_VIEW_ICONS,
  isSavedViewIcon,
  resolveIcon,
  resolveMciName,
  resolveSfSymbol,
  savedViewIconName,
} from '../sfSymbols'

/** `SavedView.Icon` of the backend (documents/models.py), in order. */
const BACKEND_ICONS = [
  'archive', 'bank', 'basket', 'bell', 'bookmark', 'boxes', 'briefcase', 'building', 'calculator', 'calendar',
  'camera', 'card-checklist', 'cash', 'chat-left-text', 'check-circle', 'clipboard', 'clock-history',
  'credit-card', 'download', 'envelope', 'exclamation-triangle', 'file-earmark', 'file-earmark-check',
  'file-earmark-lock', 'file-earmark-medical', 'file-earmark-person', 'file-earmark-spreadsheet', 'file-text',
  'files', 'folder', 'funnel', 'gear', 'globe2', 'hash', 'heart', 'house', 'inbox', 'journals', 'list-task',
  'newspaper', 'paperclip', 'people', 'person', 'printer', 'receipt', 'safe', 'search', 'send', 'shop', 'stack',
  'stars', 'tag', 'tags', 'telephone', 'truck', 'upc-scan', 'wallet2',
]

describe('saved view icons', () => {
  it('cover the icons of the backend', () => {
    expect(SAVED_VIEW_ICONS.map((option) => option.id)).toEqual(BACKEND_ICONS)
    expect(new Set(SAVED_VIEW_ICONS.map((option) => option.label)).size).toBe(SAVED_VIEW_ICONS.length)
  })

  it('resolve to their own symbols, not to semantic names of the same id', () => {
    expect(resolveSfSymbol(savedViewIconName('clock-history'))).toBe('clock.arrow.circlepath')
    expect(resolveSfSymbol(savedViewIconName('archive'))).toBe('archivebox')
    expect(resolveMciName(savedViewIconName('paperclip'))).toBe('paperclip')
    expect(resolveMciName(savedViewIconName('journals'))).toBe('notebook-multiple')
  })

  it('fall back to the funnel, which looks like the generic saved view icon', () => {
    expect(savedViewIconName(null)).toBe(savedViewIconName(DEFAULT_SAVED_VIEW_ICON))
    expect(savedViewIconName(undefined)).toBe(savedViewIconName(DEFAULT_SAVED_VIEW_ICON))
    expect(savedViewIconName('rocket')).toBe(savedViewIconName(DEFAULT_SAVED_VIEW_ICON))
    expect(resolveIcon(savedViewIconName(DEFAULT_SAVED_VIEW_ICON))?.sf).toBe(ICONS.savedView.sf)
    expect(isSavedViewIcon('rocket')).toBe(false)
    expect(isSavedViewIcon('')).toBe(false)
  })
})
