/**
 * Paperless-ngx REST API, version 10 (header `Accept: application/json; version=10`).
 * Shapes follow `paperless-ngx/src-ui/src/app/data/*` of the Redesign fork.
 * Dates are ISO strings as delivered by the server; never parse a bare
 * `YYYY-MM-DD` with `new Date()` (see `src/lib/format.ts`).
 */

export interface Results<T> {
  count: number;
  next?: string | null;
  previous?: string | null;
  display_count?: number;
  /** ids of all matching objects (documents list) */
  all?: number[];
  results: T[];
}

export interface ObjectWithId {
  id: number;
}

export interface PermissionSet {
  users: number[];
  groups: number[];
}

export interface ObjectPermissions {
  view: PermissionSet;
  change: PermissionSet;
}

export interface ObjectWithPermissions extends ObjectWithId {
  owner?: number | null;
  user_can_change?: boolean;
  is_shared_by_requester?: boolean;
  permissions?: ObjectPermissions;
}

// ---------------------------------------------------------------------------
// Auth & settings
// ---------------------------------------------------------------------------

export interface TokenResponse {
  token: string;
}

export interface PaperlessUser {
  id: number;
  username: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  is_staff?: boolean;
  is_superuser?: boolean;
  groups?: number[];
  user_permissions?: string[];
  inherited_permissions?: string[];
  is_mfa_enabled?: boolean;
}

export interface UiSettings {
  user: {
    id: number;
    username: string;
    is_staff?: boolean;
    is_superuser?: boolean;
    groups?: number[];
    first_name?: string;
    last_name?: string;
  };
  settings: Record<string, unknown>;
  permissions: string[];
}

export interface Statistics {
  documents_total?: number;
  documents_inbox?: number | null;
  inbox_tag?: number | null;
  inbox_tags?: number[] | null;
  document_file_type_counts?: { mime_type: string; mime_type_count: number }[];
  character_count?: number;
  tag_count?: number;
  correspondent_count?: number;
  document_type_count?: number;
  storage_path_count?: number;
  current_asn?: number;
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

export interface DocumentVersionInfo {
  id: number;
  /** ISO date time */
  added?: string | null;
  version_label?: string | null;
  checksum?: string | null;
  is_root: boolean;
}

export interface CustomFieldInstance {
  field: number;
  value: unknown;
  document?: number;
  created?: string;
}

export type NoteFormat = 'plain' | 'markdown';

export interface DocumentNote extends ObjectWithId {
  created?: string;
  note?: string;
  user?: { id: number; username: string; first_name?: string; last_name?: string } | number | null;
  format?: NoteFormat;
}

export interface SearchHit {
  score?: number;
  rank?: number;
  highlights?: string;
  note_highlights?: string;
}

export interface PaperlessDocument extends ObjectWithPermissions {
  correspondent?: number | null;
  document_type?: number | null;
  storage_path?: number | null;
  title?: string;
  content?: string;
  tags?: number[];
  checksum?: string;
  /** ISO date (`YYYY-MM-DD`) since API v9 */
  created?: string;
  created_date?: string;
  modified?: string;
  added?: string;
  mime_type?: string;
  deleted_at?: string | null;
  original_file_name?: string;
  archived_file_name?: string | null;
  archive_serial_number?: number | null;
  notes?: DocumentNote[];
  __search_hit__?: SearchHit;
  custom_fields?: CustomFieldInstance[];
  /** write-only */
  remove_inbox_tags?: boolean;
  page_count?: number | null;
  duplicate_documents?: PaperlessDocument[];
  root_document?: number | null;
  versions?: DocumentVersionInfo[];
}

/** Writable fields of `PATCH /api/documents/{id}/`. */
export type DocumentPatch = Partial<
  Pick<
    PaperlessDocument,
    | 'title'
    | 'correspondent'
    | 'document_type'
    | 'storage_path'
    | 'tags'
    | 'created'
    | 'archive_serial_number'
    | 'custom_fields'
    | 'owner'
    | 'remove_inbox_tags'
    | 'content'
  >
> & { set_permissions?: { view: PermissionSet; change: PermissionSet } };

export interface DocumentBarcode {
  page: number;
  value: string;
}

export interface DocumentMetadataEntry {
  namespace: string;
  prefix: string;
  key: string;
  value: string;
}

export interface DocumentMetadata {
  original_checksum?: string;
  archived_checksum?: string | null;
  original_mime_type?: string;
  media_filename?: string;
  archive_media_filename?: string | null;
  original_filename?: string;
  original_size?: number;
  archive_size?: number | null;
  original_metadata?: DocumentMetadataEntry[];
  archive_metadata?: DocumentMetadataEntry[] | null;
  has_archive_version?: boolean;
  lang?: string;
  barcodes?: DocumentBarcode[];
}

export interface DocumentSuggestions {
  title?: string;
  tags?: number[];
  suggested_tags?: string[];
  correspondents?: number[];
  suggested_correspondents?: string[];
  document_types?: number[];
  suggested_document_types?: string[];
  storage_paths?: number[];
  suggested_storage_paths?: string[];
  /** ISO dates (`YYYY-MM-DD`) */
  dates?: string[];
}

export interface AuditLogEntry {
  id: number;
  timestamp: string;
  action: 'create' | 'update' | 'delete' | string;
  changes: Record<string, unknown>;
  actor?: { id: number; username: string } | null;
}

export interface DocumentListParams {
  page?: number;
  page_size?: number;
  /** e.g. `-created`, `title` */
  ordering?: string;
  /** comma separated field list */
  fields?: string;
  truncate_content?: boolean;
  /** further filter parameters (see `src/lib/filterRules.ts`) */
  [key: string]: string | number | boolean | undefined;
}

// ---------------------------------------------------------------------------
// Uploads, bulk operations
// ---------------------------------------------------------------------------

export interface PostDocumentFields {
  title?: string;
  /** ISO date or date time */
  created?: string;
  correspondent?: number;
  document_type?: number;
  storage_path?: number;
  tags?: number[];
  archive_serial_number?: number;
  custom_fields?: number[];
}

export interface UploadFile {
  uri: string;
  name: string;
  mimeType?: string | null;
}

export interface BulkOperationResponse {
  result: string;
  task_id?: string;
}

export type DocumentBulkEditMethod =
  | 'set_correspondent'
  | 'set_document_type'
  | 'set_storage_path'
  | 'add_tag'
  | 'remove_tag'
  | 'modify_tags'
  | 'modify_custom_fields'
  | 'set_permissions'
  | 'run_workflow';

export type BulkEditSourceMode = 'latest_version' | 'explicit_selection';

export interface DocumentSelectionQuery {
  documents?: number[];
  all?: boolean;
  filters?: Record<string, unknown>;
  excluded_documents?: number[];
}

export interface MergeDocumentsRequest {
  metadata_document_id?: number;
  delete_originals?: boolean;
  archive_fallback?: boolean;
  source_mode?: BulkEditSourceMode;
}

export interface SelectionDataItem {
  id: number;
  document_count: number;
}

export interface SelectionData {
  selected_storage_paths: SelectionDataItem[];
  selected_correspondents: SelectionDataItem[];
  selected_tags: SelectionDataItem[];
  selected_document_types: SelectionDataItem[];
  selected_custom_fields: SelectionDataItem[];
}

export interface VersionDeleteResponse {
  result: string;
  current_version_id: number;
}

// ---------------------------------------------------------------------------
// Taxonomies
// ---------------------------------------------------------------------------

/** 0 none, 1 any, 2 all, 3 literal, 4 regex, 5 fuzzy, 6 auto */
export type MatchingAlgorithm = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface MatchingModel extends ObjectWithPermissions {
  name: string;
  slug?: string;
  match?: string;
  matching_algorithm?: MatchingAlgorithm;
  is_insensitive?: boolean;
  document_count?: number;
}

export interface Tag extends MatchingModel {
  /** hex colour */
  color?: string;
  text_color?: string;
  is_inbox_tag?: boolean;
  parent?: number | null;
  children?: Tag[];
}

export interface Correspondent extends MatchingModel {
  last_correspondence?: string | null;
}

export type DocumentType = MatchingModel;

export interface StoragePath extends MatchingModel {
  path: string;
}

export type CustomFieldDataType =
  | 'string'
  | 'url'
  | 'date'
  | 'boolean'
  | 'integer'
  | 'float'
  | 'monetary'
  | 'documentlink'
  | 'select'
  | 'longtext';

export interface CustomField extends ObjectWithPermissions {
  name: string;
  data_type: CustomFieldDataType;
  extra_data?: {
    select_options?: { id: string; label: string }[];
    default_currency?: string;
  } | null;
  document_count?: number;
}

export interface FilterRule {
  rule_type: number;
  value: string | null;
}

export interface SavedView extends ObjectWithPermissions {
  name: string;
  /** Bootstrap icon name (`SAVED_VIEW_ICONS`), missing on older servers */
  icon?: string | null;
  show_on_dashboard: boolean;
  show_in_sidebar: boolean;
  sort_field?: string | null;
  sort_reverse: boolean;
  filter_rules: FilterRule[];
  page_size?: number | null;
  display_mode?: string | null;
  display_fields?: string[] | null;
}

export type TaxonomyKind = 'tags' | 'correspondents' | 'document_types' | 'storage_paths' | 'custom_fields';

export interface TaxonomyTypes {
  tags: Tag;
  correspondents: Correspondent;
  document_types: DocumentType;
  storage_paths: StoragePath;
  custom_fields: CustomField;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export type PaperlessTaskStatus = 'pending' | 'started' | 'success' | 'failure' | 'revoked';

export type PaperlessTaskType =
  | 'consume_file'
  | 'train_classifier'
  | 'sanity_check'
  | 'mail_fetch'
  | 'llm_index'
  | 'empty_trash'
  | 'check_workflows'
  | 'bulk_update'
  | 'reprocess_document'
  | 'build_share_link'
  | 'bulk_delete'
  | 'apply_ai_suggestions'
  | string;

export interface PaperlessTask extends ObjectWithId {
  task_id: string;
  task_type: PaperlessTaskType;
  task_type_display?: string;
  trigger_source?: string;
  trigger_source_display?: string;
  status: PaperlessTaskStatus;
  status_display?: string;
  date_created: string;
  date_started?: string | null;
  date_done?: string | null;
  duration_seconds?: number | null;
  wait_time_seconds?: number | null;
  input_data?: Record<string, unknown>;
  result_data?: Record<string, unknown> | null;
  related_document_ids?: number[];
  acknowledged: boolean;
  owner?: number | null;
  /** older servers */
  task_file_name?: string;
  related_document?: string | number | null;
  result?: string | null;
}

export interface PaperlessTaskStatusCounts {
  all: number;
  needs_attention: number;
  in_progress: number;
  completed: number;
}

// ---------------------------------------------------------------------------
// Trash & search
// ---------------------------------------------------------------------------

export interface TrashActionResponse {
  result: string;
  doc_ids?: number[] | null;
}

export interface GlobalSearchResult {
  total: number;
  documents: PaperlessDocument[];
  saved_views: SavedView[];
  tags: Tag[];
  correspondents: Correspondent[];
  document_types: DocumentType[];
  storage_paths: StoragePath[];
  custom_fields: CustomField[];
  [key: string]: unknown;
}
