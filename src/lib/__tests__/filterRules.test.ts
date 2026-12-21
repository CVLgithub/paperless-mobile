/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../testing/expect'
import type { FilterRule } from '../../api/types'
import {
  CUSTOM_FIELD_QUERY_AND,
  CUSTOM_FIELD_QUERY_OR,
  FILTER_CORRESPONDENT,
  FILTER_CUSTOM_FIELDS_QUERY,
  FILTER_HAS_ANY_TAG,
  FILTER_HAS_CUSTOM_FIELDS_ALL,
  FILTER_HAS_CUSTOM_FIELDS_ANY,
  FILTER_HAS_DUPLICATES,
  FILTER_HAS_TAGS_ALL,
  FILTER_SIMPLE_TEXT,
  FILTER_SIMPLE_TITLE,
  FILTER_TITLE,
  FILTER_TITLE_CONTENT,
  FILTER_IS_IN_INBOX,
  NEGATIVE_NULL_FILTER_VALUE,
  filterRulesFromQueryParams,
  paramSource,
  queryParamsFromFilterRules,
  savedViewListParams,
  transformLegacyFilterRules,
} from '../filterRules'

// Ported from paperless-ngx/src-ui/src/app/utils/query-params.spec.ts (filter part).
const CustomFieldQueryLogicalOperator = { And: CUSTOM_FIELD_QUERY_AND, Or: CUSTOM_FIELD_QUERY_OR }
const convertToParamMap = paramSource

const tags__id__all = '9'
const filterRules: FilterRule[] = [
  {
    rule_type: FILTER_HAS_TAGS_ALL,
    value: tags__id__all,
  },
]

describe('filterRules (query params)', () => {
  it('should convert params to filter rules', () => {
    let params = queryParamsFromFilterRules(filterRules)
    expect(params).toEqual({
      tags__id__all,
    })

    params = queryParamsFromFilterRules([
      {
        rule_type: FILTER_CORRESPONDENT,
        value: null,
      },
    ])
    expect(params).toEqual({
      correspondent__isnull: 1,
    })

    params = queryParamsFromFilterRules([
      {
        rule_type: FILTER_CORRESPONDENT,
        value: NEGATIVE_NULL_FILTER_VALUE.toString(),
      },
    ])
    expect(params).toEqual({
      correspondent__isnull: 0,
    })

    params = queryParamsFromFilterRules([
      {
        rule_type: FILTER_HAS_ANY_TAG,
        value: 'true',
      },
    ])
    expect(params).toEqual({
      is_tagged: 1,
    })

    params = queryParamsFromFilterRules([
      {
        rule_type: FILTER_HAS_ANY_TAG,
        value: 'false',
      },
    ])
    expect(params).toEqual({
      is_tagged: 0,
    })

    params = queryParamsFromFilterRules([
      {
        rule_type: FILTER_HAS_DUPLICATES,
        value: 'false',
      },
    ])
    expect(params).toEqual({
      has_duplicates: 0,
    })

    params = queryParamsFromFilterRules([
      {
        rule_type: FILTER_TITLE_CONTENT,
        value: 'bank statement',
      },
    ])
    expect(params).toEqual({
      text: 'bank statement',
    })

    params = queryParamsFromFilterRules([
      {
        rule_type: FILTER_TITLE,
        value: 'invoice',
      },
    ])
    expect(params).toEqual({
      title_search: 'invoice',
    })

    params = queryParamsFromFilterRules([
      {
        rule_type: FILTER_HAS_TAGS_ALL,
        value: tags__id__all,
      },
      {
        rule_type: FILTER_HAS_TAGS_ALL,
        value: '14',
      },
    ])
    expect(params).toEqual({
      tags__id__all: tags__id__all + ',14',
    })

    params = queryParamsFromFilterRules(null)
    expect(params).toBeNull()
  })

  it('should convert filter rules to query params', () => {
    let rules = filterRulesFromQueryParams(
      convertToParamMap({
        text: 'bank statement',
      })
    )
    expect(rules).toEqual([
      {
        rule_type: FILTER_SIMPLE_TEXT,
        value: 'bank statement',
      },
    ])

    rules = filterRulesFromQueryParams(
      convertToParamMap({
        title_search: 'invoice',
      })
    )
    expect(rules).toEqual([
      {
        rule_type: FILTER_SIMPLE_TITLE,
        value: 'invoice',
      },
    ])

    rules = filterRulesFromQueryParams(
      convertToParamMap({
        tags__id__all,
      })
    )
    expect(rules).toEqual([
      {
        rule_type: FILTER_HAS_TAGS_ALL,
        value: tags__id__all,
      },
    ])

    rules = filterRulesFromQueryParams(
      convertToParamMap({
        tags__id__all: tags__id__all + ',13',
      })
    )
    expect(rules).toEqual([
      {
        rule_type: FILTER_HAS_TAGS_ALL,
        value: tags__id__all,
      },
      {
        rule_type: FILTER_HAS_TAGS_ALL,
        value: '13',
      },
    ])

    rules = filterRulesFromQueryParams(
      convertToParamMap({
        correspondent__id: '12',
      })
    )
    expect(rules).toEqual([
      {
        rule_type: FILTER_CORRESPONDENT,
        value: '12',
      },
    ])

    rules = filterRulesFromQueryParams(
      convertToParamMap({
        is_tagged: 'true',
      })
    )
    expect(rules).toEqual([
      {
        rule_type: FILTER_HAS_ANY_TAG,
        value: 'true',
      },
    ])

    rules = filterRulesFromQueryParams(
      convertToParamMap({
        has_duplicates: 'true',
      })
    )
    expect(rules).toEqual([
      {
        rule_type: FILTER_HAS_DUPLICATES,
        value: 'true',
      },
    ])

    rules = filterRulesFromQueryParams(
      convertToParamMap({
        correspondent__isnull: '1',
      })
    )
    expect(rules).toEqual([
      {
        rule_type: FILTER_CORRESPONDENT,
        value: null,
      },
    ])
  })

  it('should transform legacy filter rules', () => {
    let filterRules: FilterRule[] = [
      {
        rule_type: FILTER_HAS_CUSTOM_FIELDS_ANY,
        value: '1',
      },
      {
        rule_type: FILTER_HAS_CUSTOM_FIELDS_ANY,
        value: '2',
      },
    ]

    let transformedFilterRules = transformLegacyFilterRules(filterRules)

    expect(transformedFilterRules).toEqual([
      {
        rule_type: FILTER_CUSTOM_FIELDS_QUERY,
        value: JSON.stringify([
          CustomFieldQueryLogicalOperator.Or,
          [
            [1, 'exists', true],
            [2, 'exists', true],
          ],
        ]),
      },
    ])

    filterRules = [
      {
        rule_type: FILTER_HAS_CUSTOM_FIELDS_ALL,
        value: '3',
      },
      {
        rule_type: FILTER_HAS_CUSTOM_FIELDS_ALL,
        value: '4',
      },
    ]

    transformedFilterRules = transformLegacyFilterRules(filterRules)

    expect(transformedFilterRules).toEqual([
      {
        rule_type: FILTER_CUSTOM_FIELDS_QUERY,
        value: JSON.stringify([
          CustomFieldQueryLogicalOperator.And,
          [
            [3, 'exists', true],
            [4, 'exists', true],
          ],
        ]),
      },
    ])
  })

  it('builds the list parameters of a saved view', () => {
    expect(
      savedViewListParams({
        filter_rules: [
          { rule_type: FILTER_IS_IN_INBOX, value: 'true' },
          { rule_type: FILTER_CORRESPONDENT, value: '3' },
        ],
        sort_field: 'added',
        sort_reverse: true,
      })
    ).toEqual({ is_in_inbox: 1, correspondent__id: '3', ordering: '-added' })
    expect(savedViewListParams({ filter_rules: [], sort_field: null, sort_reverse: false })).toEqual({
      ordering: 'created',
    })
  })
})
