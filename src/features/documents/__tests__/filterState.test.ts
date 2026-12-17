/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../../testing/expect'
import {
  activeFilterCount,
  chunkRows,
  emptyFilterState,
  excludeQuickFilter,
  filterQueryParams,
  filterStateFromRouteParams,
  gridColumns,
  orderedSavedViewIds,
  parseIdList,
  quickFilterState,
  toggleQuickFilter,
  visibleTagIds,
} from '../filterState'

describe('toggleQuickFilter', () => {
  it('adds an include on tap', () => {
    expect(toggleQuickFilter({ include: [], exclude: [] }, 3)).toEqual({ include: [3], exclude: [] })
    expect(toggleQuickFilter({ include: [1], exclude: [] }, 3)).toEqual({ include: [1, 3], exclude: [] })
  })

  it('flips the only include to exclude', () => {
    expect(toggleQuickFilter({ include: [3], exclude: [] }, 3)).toEqual({ include: [], exclude: [3] })
  })

  it('removes one of several includes', () => {
    expect(toggleQuickFilter({ include: [1, 3], exclude: [] }, 3)).toEqual({ include: [1], exclude: [] })
  })

  it('clears an excluded item', () => {
    expect(toggleQuickFilter({ include: [], exclude: [3] }, 3)).toEqual({ include: [], exclude: [] })
  })

  it('adds excludes while only excludes exist', () => {
    expect(toggleQuickFilter({ include: [], exclude: [3] }, 4)).toEqual({ include: [], exclude: [3, 4] })
  })

  it('cycles include -> exclude -> none', () => {
    let filter = toggleQuickFilter({ include: [], exclude: [] }, 7)
    expect(quickFilterState(filter, 7)).toBe('include')
    filter = toggleQuickFilter(filter, 7)
    expect(quickFilterState(filter, 7)).toBe('exclude')
    filter = toggleQuickFilter(filter, 7)
    expect(quickFilterState(filter, 7)).toBe('none')
  })
})

describe('excludeQuickFilter', () => {
  it('excludes directly and moves an include', () => {
    expect(excludeQuickFilter({ include: [2, 5], exclude: [] }, 5)).toEqual({ include: [2], exclude: [5] })
  })

  it('clears an existing exclude', () => {
    expect(excludeQuickFilter({ include: [], exclude: [5] }, 5)).toEqual({ include: [], exclude: [] })
  })
})

describe('filterQueryParams', () => {
  it('maps includes, excludes and dates to API parameters', () => {
    const state = {
      ...emptyFilterState(),
      tags: { include: [1, 2], exclude: [9] },
      correspondents: { include: [4], exclude: [] },
      documentTypes: { include: [], exclude: [6] },
      storagePaths: { include: [8], exclude: [] },
      createdFrom: '2026-01-01',
      createdTo: '2026-12-31',
    }
    expect(filterQueryParams(state)).toEqual({
      tags__id__all: '1,2',
      tags__id__none: '9',
      correspondent__id__in: '4',
      document_type__id__none: '6',
      storage_path__id__in: '8',
      created__date__gte: '2026-01-01',
      created__date__lte: '2026-12-31',
    })
    expect(activeFilterCount(state)).toBe(8)
  })

  it('is empty without filters', () => {
    expect(filterQueryParams(emptyFilterState())).toEqual({})
  })
})

describe('route parameters', () => {
  it('reads single ids', () => {
    const state = filterStateFromRouteParams({ tagId: '3', correspondentId: 'x', documentTypeId: '0' })
    expect(state.tags).toEqual({ include: [3], exclude: [] })
    expect(state.correspondents).toEqual({ include: [], exclude: [] })
    expect(state.documentTypes).toEqual({ include: [], exclude: [] })
  })

  it('parses id lists', () => {
    expect(parseIdList('3,1, 2,3,abc,-1')).toEqual([3, 1, 2])
    expect(parseIdList(undefined)).toEqual([])
  })
})

describe('helpers', () => {
  it('drops inbox tags and limits tag dots', () => {
    expect(visibleTagIds({ tags: [1, 2, 3, 4, 5, 6, 7] }, [2])).toEqual([1, 3, 4, 5, 6])
  })

  it('chunks rows', () => {
    expect(chunkRows([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })

  it('picks grid columns by width', () => {
    expect(gridColumns(390)).toBe(2)
    expect(gridColumns(820)).toBe(3)
    expect(gridColumns(1366)).toBe(4)
  })

  it('orders saved views by the sidebar settings', () => {
    const settings = { saved_views: { sidebar_views_visible_ids: [3, 1], sidebar_views_sort_order: [3, 2, 1] } }
    expect(orderedSavedViewIds(settings, [1, 2, 3])).toEqual([3, 1])
    expect(orderedSavedViewIds({}, [1, 2, 3])).toEqual([1, 2, 3])
    expect(orderedSavedViewIds({ 'saved_views.sidebar_views_sort_order': [2, 1] }, [1, 2])).toEqual([2, 1])
  })
})

describe('mergeListParams', () => {
  it('joins id lists and overrides scalars', async () => {
    const { mergeListParams, neighbourIds } = await import('../filterState')
    expect(mergeListParams({ tags__id__all: '1,2', ordering: '-created' }, { tags__id__all: '2,3', ordering: 'title' })).toEqual({
      tags__id__all: '1,2,3',
      ordering: 'title',
    })
    expect(neighbourIds([1, 2, 3, 4, 5], 4, 3)).toEqual([3, 4, 5])
    expect(neighbourIds([1, 2, 3], 1, 3)).toEqual([1, 2, 3])
  })
})
