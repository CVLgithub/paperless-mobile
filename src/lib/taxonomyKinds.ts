import type { TaxonomyKind } from '../api/types';

/** Stammdaten kinds with German labels and semantic icons (`/stammdaten/[kind]`). */
export interface TaxonomyKindInfo {
  kind: TaxonomyKind;
  /** plural, list title */
  label: string;
  /** singular */
  singular: string;
  icon: string;
}

export const TAXONOMY_KINDS: readonly TaxonomyKindInfo[] = [
  { kind: 'correspondents', label: 'Korrespondenten', singular: 'Korrespondent', icon: 'correspondent' },
  { kind: 'document_types', label: 'Dokumenttypen', singular: 'Dokumenttyp', icon: 'documentType' },
  { kind: 'tags', label: 'Tags', singular: 'Tag', icon: 'tag' },
  { kind: 'storage_paths', label: 'Speicherpfade', singular: 'Speicherpfad', icon: 'storagePath' },
  { kind: 'custom_fields', label: 'Eigene Felder', singular: 'Feld', icon: 'customField' },
];

export function isTaxonomyKind(value: unknown): value is TaxonomyKind {
  return typeof value === 'string' && TAXONOMY_KINDS.some((info) => info.kind === value);
}

export function taxonomyKindInfo(kind: TaxonomyKind): TaxonomyKindInfo {
  return TAXONOMY_KINDS.find((info) => info.kind === kind) ?? TAXONOMY_KINDS[0];
}
