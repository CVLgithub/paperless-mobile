/**
 * Filter rules of saved views and document lists.
 * Port of paperless-ngx/src-ui/src/app/data/filter-rule-type.ts and the
 * filter part of src/app/utils/query-params.ts (Angular-free; DataType enum
 * replaced by its string values).
 */
import type { FilterRule } from '../api/types'

export const NEGATIVE_NULL_FILTER_VALUE = -1

// These correspond to src/documents/models.py and changes here require a DB migration (and vice versa)
export const FILTER_TITLE = 0 // Deprecated in favor of Tantivy-backed `title_search`. Keep for now for existing saved views
export const FILTER_CONTENT = 1

export const FILTER_ASN = 2
export const FILTER_ASN_ISNULL = 18
export const FILTER_ASN_GT = 23
export const FILTER_ASN_LT = 24

export const FILTER_CORRESPONDENT = 3
export const FILTER_HAS_CORRESPONDENT_ANY = 26
export const FILTER_DOES_NOT_HAVE_CORRESPONDENT = 27

export const FILTER_DOCUMENT_TYPE = 4
export const FILTER_HAS_DOCUMENT_TYPE_ANY = 28
export const FILTER_DOES_NOT_HAVE_DOCUMENT_TYPE = 29

export const FILTER_IS_IN_INBOX = 5
export const FILTER_HAS_TAGS_ALL = 6
export const FILTER_HAS_ANY_TAG = 7
export const FILTER_DOES_NOT_HAVE_TAG = 17
export const FILTER_HAS_TAGS_ANY = 22

export const FILTER_STORAGE_PATH = 25
export const FILTER_HAS_STORAGE_PATH_ANY = 30
export const FILTER_DOES_NOT_HAVE_STORAGE_PATH = 31

export const FILTER_CREATED_BEFORE = 8
export const FILTER_CREATED_AFTER = 9
export const FILTER_CREATED_YEAR = 10
export const FILTER_CREATED_MONTH = 11
export const FILTER_CREATED_DAY = 12

export const FILTER_ADDED_BEFORE = 13
export const FILTER_ADDED_AFTER = 14

export const FILTER_CREATED_TO = 43
export const FILTER_CREATED_FROM = 44
export const FILTER_ADDED_TO = 45
export const FILTER_ADDED_FROM = 46

export const FILTER_MODIFIED_BEFORE = 15
export const FILTER_MODIFIED_AFTER = 16

export const FILTER_TITLE_CONTENT = 19 // Deprecated in favor of Tantivy-backed `text` filtervar. Keep for now for existing saved views
export const FILTER_SIMPLE_TITLE = 48
export const FILTER_SIMPLE_TEXT = 49
export const FILTER_HAS_DUPLICATES = 50
export const FILTER_FULLTEXT_QUERY = 20
export const FILTER_FULLTEXT_MORELIKE = 21

export const FILTER_OWNER = 32
export const FILTER_OWNER_ANY = 33
export const FILTER_OWNER_ISNULL = 34
export const FILTER_OWNER_DOES_NOT_INCLUDE = 35
export const FILTER_SHARED_BY_USER = 37

export const FILTER_CUSTOM_FIELDS_TEXT = 36 // Deprecated. UI no longer includes CF text-search mode. Keep for now for existing saved views
export const FILTER_HAS_CUSTOM_FIELDS_ALL = 38
export const FILTER_HAS_CUSTOM_FIELDS_ANY = 39
export const FILTER_DOES_NOT_HAVE_CUSTOM_FIELDS = 40
export const FILTER_HAS_ANY_CUSTOM_FIELDS = 41

export const FILTER_CUSTOM_FIELDS_QUERY = 42

export const FILTER_MIME_TYPE = 47

export const SIMPLE_TEXT_PARAMETER = 'text'
export const SIMPLE_TITLE_PARAMETER = 'title_search'

export const FILTER_RULE_TYPES: FilterRuleType[] = [
  {
    id: FILTER_TITLE,
    filtervar: 'title__icontains',
    datatype: 'string',
    multi: false,
    default: '',
  },
  {
    id: FILTER_SIMPLE_TITLE,
    filtervar: SIMPLE_TITLE_PARAMETER,
    datatype: 'string',
    multi: false,
    default: '',
  },
  {
    id: FILTER_CONTENT,
    filtervar: 'content__icontains',
    datatype: 'string',
    multi: false,
    default: '',
  },
  {
    id: FILTER_ASN,
    filtervar: 'archive_serial_number',
    datatype: 'number',
    multi: false,
  },
  {
    id: FILTER_CORRESPONDENT,
    filtervar: 'correspondent__id',
    isnull_filtervar: 'correspondent__isnull',
    datatype: 'correspondent',
    multi: false,
  },
  {
    id: FILTER_HAS_CORRESPONDENT_ANY,
    filtervar: 'correspondent__id__in',
    datatype: 'correspondent',
    multi: true,
  },
  {
    id: FILTER_DOES_NOT_HAVE_CORRESPONDENT,
    filtervar: 'correspondent__id__none',
    datatype: 'correspondent',
    multi: true,
  },
  {
    id: FILTER_STORAGE_PATH,
    filtervar: 'storage_path__id',
    isnull_filtervar: 'storage_path__isnull',
    datatype: 'storage_path',
    multi: false,
  },
  {
    id: FILTER_HAS_STORAGE_PATH_ANY,
    filtervar: 'storage_path__id__in',
    datatype: 'storage_path',
    multi: true,
  },
  {
    id: FILTER_DOES_NOT_HAVE_STORAGE_PATH,
    filtervar: 'storage_path__id__none',
    datatype: 'storage_path',
    multi: true,
  },
  {
    id: FILTER_DOCUMENT_TYPE,
    filtervar: 'document_type__id',
    isnull_filtervar: 'document_type__isnull',
    datatype: 'document_type',
    multi: false,
  },
  {
    id: FILTER_HAS_DOCUMENT_TYPE_ANY,
    filtervar: 'document_type__id__in',
    datatype: 'document_type',
    multi: true,
  },
  {
    id: FILTER_DOES_NOT_HAVE_DOCUMENT_TYPE,
    filtervar: 'document_type__id__none',
    datatype: 'document_type',
    multi: true,
  },
  {
    id: FILTER_IS_IN_INBOX,
    filtervar: 'is_in_inbox',
    datatype: 'boolean',
    multi: false,
    default: true,
  },
  {
    id: FILTER_HAS_TAGS_ALL,
    filtervar: 'tags__id__all',
    datatype: 'tag',
    multi: true,
  },
  {
    id: FILTER_HAS_TAGS_ANY,
    filtervar: 'tags__id__in',
    datatype: 'tag',
    multi: true,
  },
  {
    id: FILTER_DOES_NOT_HAVE_TAG,
    filtervar: 'tags__id__none',
    datatype: 'tag',
    multi: true,
  },
  {
    id: FILTER_HAS_ANY_TAG,
    filtervar: 'is_tagged',
    datatype: 'boolean',
    multi: false,
    default: true,
  },
  {
    id: FILTER_CREATED_BEFORE,
    filtervar: 'created__date__lt',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_CREATED_AFTER,
    filtervar: 'created__date__gt',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_CREATED_TO,
    filtervar: 'created__date__lte',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_CREATED_FROM,
    filtervar: 'created__date__gte',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_CREATED_YEAR,
    filtervar: 'created__year',
    datatype: 'number',
    multi: false,
  },
  {
    id: FILTER_CREATED_MONTH,
    filtervar: 'created__month',
    datatype: 'number',
    multi: false,
  },
  {
    id: FILTER_CREATED_DAY,
    filtervar: 'created__day',
    datatype: 'number',
    multi: false,
  },

  {
    id: FILTER_ADDED_BEFORE,
    filtervar: 'added__date__lt',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_ADDED_AFTER,
    filtervar: 'added__date__gt',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_ADDED_TO,
    filtervar: 'added__date__lte',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_ADDED_FROM,
    filtervar: 'added__date__gte',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_MODIFIED_BEFORE,
    filtervar: 'modified__date__lt',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_MODIFIED_AFTER,
    filtervar: 'modified__date__gt',
    datatype: 'date',
    multi: false,
  },
  {
    id: FILTER_ASN_ISNULL,
    filtervar: 'archive_serial_number__isnull',
    datatype: 'boolean',
    multi: false,
  },
  {
    id: FILTER_ASN_GT,
    filtervar: 'archive_serial_number__gt',
    datatype: 'number',
    multi: false,
  },
  {
    id: FILTER_ASN_LT,
    filtervar: 'archive_serial_number__lt',
    datatype: 'number',
    multi: false,
  },
  {
    id: FILTER_TITLE_CONTENT,
    filtervar: 'title_content',
    datatype: 'string',
    multi: false,
  },
  {
    id: FILTER_SIMPLE_TEXT,
    filtervar: SIMPLE_TEXT_PARAMETER,
    datatype: 'string',
    multi: false,
  },
  {
    id: FILTER_FULLTEXT_QUERY,
    filtervar: 'query',
    datatype: 'string',
    multi: false,
  },
  {
    id: FILTER_FULLTEXT_MORELIKE,
    filtervar: 'more_like_id',
    datatype: 'number',
    multi: false,
  },
  {
    id: FILTER_OWNER,
    filtervar: 'owner__id',
    datatype: 'number',
    multi: false,
  },
  {
    id: FILTER_OWNER_ANY,
    filtervar: 'owner__id__in',
    datatype: 'number',
    multi: true,
  },
  {
    id: FILTER_OWNER_ISNULL,
    filtervar: 'owner__isnull',
    datatype: 'boolean',
    multi: false,
  },
  {
    id: FILTER_OWNER_DOES_NOT_INCLUDE,
    filtervar: 'owner__id__none',
    datatype: 'number',
    multi: true,
  },
  {
    id: FILTER_SHARED_BY_USER,
    filtervar: 'shared_by__id',
    datatype: 'number',
    multi: true,
  },
  {
    id: FILTER_CUSTOM_FIELDS_TEXT,
    filtervar: 'custom_fields__icontains',
    datatype: 'string',
    multi: false,
  },
  {
    id: FILTER_HAS_CUSTOM_FIELDS_ALL,
    filtervar: 'custom_fields__id__all',
    datatype: 'number',
    multi: true,
  },
  {
    id: FILTER_HAS_CUSTOM_FIELDS_ANY,
    filtervar: 'custom_fields__id__in',
    datatype: 'number',
    multi: true,
  },
  {
    id: FILTER_DOES_NOT_HAVE_CUSTOM_FIELDS,
    filtervar: 'custom_fields__id__none',
    datatype: 'number',
    multi: true,
  },
  {
    id: FILTER_HAS_ANY_CUSTOM_FIELDS,
    filtervar: 'has_custom_fields',
    datatype: 'boolean',
    multi: false,
    default: true,
  },
  {
    id: FILTER_CUSTOM_FIELDS_QUERY,
    filtervar: 'custom_field_query',
    datatype: 'string',
    multi: false,
  },
  {
    id: FILTER_MIME_TYPE,
    filtervar: 'mime_type',
    datatype: 'string',
    multi: false,
  },
  {
    id: FILTER_HAS_DUPLICATES,
    filtervar: 'has_duplicates',
    datatype: 'boolean',
    multi: false,
    default: true,
  },
]

export interface FilterRuleType {
  id: number
  filtervar: string
  isnull_filtervar?: string
  /** number, string, boolean, date or a taxonomy (`tag`, `correspondent` ...) */
  datatype: string
  multi: boolean
  default?: string | number | boolean
}

// ---------------------------------------------------------------------------
// Query parameters (port of utils/query-params.ts)
// ---------------------------------------------------------------------------

export const SORT_FIELD_PARAMETER = 'sort'
export const SORT_REVERSE_PARAMETER = 'reverse'
export const PAGE_PARAMETER = 'page'

/** `custom-field-query.ts` operators used by the legacy transform. */
export const CUSTOM_FIELD_QUERY_AND = 'AND'
export const CUSTOM_FIELD_QUERY_OR = 'OR'
export const CUSTOM_FIELD_QUERY_EXISTS = 'exists'

export type QueryParams = Record<string, string | number>

/** What `filterRulesFromQueryParams` reads (Angular ParamMap or a plain record). */
export interface QueryParamSource {
  has(name: string): boolean
  get(name: string): string | null
}

export function paramSource(
  record: Record<string, string | number | string[] | null | undefined>
): QueryParamSource {
  const value = (name: string): string | null => {
    const raw = record[name]
    if (raw === undefined || raw === null) return null
    if (Array.isArray(raw)) return raw[0] ?? null
    return String(raw)
  }
  return {
    has: (name) => value(name) !== null,
    get: value,
  }
}

export function findFilterRuleType(ruleType: number): FilterRuleType | undefined {
  return FILTER_RULE_TYPES.find((t) => t.id === ruleType)
}

/**
 * Turns the legacy "has custom fields any/all" rules into a
 * `custom_field_query` rule, like the web UI does.
 */
export function transformLegacyFilterRules(filterRules: FilterRule[]): FilterRule[] {
  const legacy = [FILTER_HAS_CUSTOM_FIELDS_ANY, FILTER_HAS_CUSTOM_FIELDS_ALL]
  const rules = [...filterRules]
  if (rules.some((rule) => legacy.includes(rule.rule_type))) {
    const anyRules = rules.filter((rule) => rule.rule_type === FILTER_HAS_CUSTOM_FIELDS_ANY)
    const allRules = rules.filter((rule) => rule.rule_type === FILTER_HAS_CUSTOM_FIELDS_ALL)
    const operator = allRules.length ? CUSTOM_FIELD_QUERY_AND : CUSTOM_FIELD_QUERY_OR
    const valueRules = allRules.length ? allRules : anyRules
    const expression = [
      operator,
      [...valueRules.map((rule) => [parseInt(rule.value ?? '', 10), CUSTOM_FIELD_QUERY_EXISTS, true])],
    ]
    rules.push({
      rule_type: FILTER_CUSTOM_FIELDS_QUERY,
      value: JSON.stringify(expression),
    })
  }
  return rules.filter((rule) => !legacy.includes(rule.rule_type))
}

/** Filter rules encoded in URL parameters. */
export function filterRulesFromQueryParams(queryParams: QueryParamSource): FilterRule[] {
  let result: FilterRule[] = []
  const names = FILTER_RULE_TYPES.map((rt) => rt.filtervar)
    .concat(FILTER_RULE_TYPES.map((rt) => rt.isnull_filtervar ?? ''))
    .filter((name) => name !== '')

  names
    .filter((name) => queryParams.has(name))
    .forEach((name) => {
      const ruleType = FILTER_RULE_TYPES.find(
        (rt) => rt.filtervar === name || rt.isnull_filtervar === name
      )
      if (!ruleType) return
      const isNullRuleType = ruleType.isnull_filtervar === name
      const raw = queryParams.get(name) ?? ''
      const nullRuleValue = raw === '1' ? null : NEGATIVE_NULL_FILTER_VALUE.toString()
      const values = ruleType.multi ? raw.split(',') : [raw]
      result = result.concat(
        values.map((val) => {
          let value = val
          if (ruleType.datatype === 'boolean') {
            value = value.replace('1', 'true').replace('0', 'false')
          }
          return {
            rule_type: ruleType.id,
            value: isNullRuleType ? nullRuleValue : value,
          }
        })
      )
    })
  return transformLegacyFilterRules(result)
}

/** API query parameters of filter rules (`/api/documents/?...`). */
export function queryParamsFromFilterRules(
  filterRules: FilterRule[] | null | undefined
): QueryParams | null {
  if (!filterRules) return null
  const params: QueryParams = {}
  for (const rule of filterRules) {
    const ruleType = findFilterRuleType(rule.rule_type)
    if (
      rule.rule_type === FILTER_TITLE_CONTENT ||
      rule.rule_type === FILTER_SIMPLE_TEXT
    ) {
      params[SIMPLE_TEXT_PARAMETER] = rule.value ?? ''
    } else if (
      rule.rule_type === FILTER_TITLE ||
      rule.rule_type === FILTER_SIMPLE_TITLE
    ) {
      params[SIMPLE_TITLE_PARAMETER] = rule.value ?? ''
    } else if (!ruleType) {
      continue
    } else if (ruleType.isnull_filtervar && rule.value == null) {
      params[ruleType.isnull_filtervar] = 1
    } else if (
      ruleType.isnull_filtervar &&
      rule.value === NEGATIVE_NULL_FILTER_VALUE.toString()
    ) {
      params[ruleType.isnull_filtervar] = 0
    } else if (ruleType.multi) {
      const previous = params[ruleType.filtervar]
      params[ruleType.filtervar] =
        previous !== undefined && previous !== ''
          ? `${previous},${rule.value ?? ''}`
          : (rule.value ?? '')
    } else if (ruleType.datatype === 'boolean') {
      params[ruleType.filtervar] = rule.value === 'true' || rule.value === '1' ? 1 : 0
    } else {
      params[ruleType.filtervar] = rule.value ?? ''
    }
  }
  return params
}

/** `ordering` value of the documents endpoint (`-created`). */
export function orderingParam(
  sortField: string | null | undefined,
  sortReverse: boolean
): string {
  const field = sortField || 'created'
  return sortReverse ? `-${field}` : field
}

/** Everything a saved view contributes to `GET /api/documents/`. */
export function savedViewListParams(view: {
  filter_rules: FilterRule[]
  sort_field?: string | null
  sort_reverse: boolean
}): QueryParams {
  return {
    ...(queryParamsFromFilterRules(view.filter_rules) ?? {}),
    ordering: orderingParam(view.sort_field, view.sort_reverse),
  }
}
