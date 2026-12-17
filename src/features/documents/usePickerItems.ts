import { useMemo } from 'react';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { correspondentColor } from '../../theme';
import type { PickerItem } from './PickerSheet';

export interface TaxonomyPickerItems {
  tags: PickerItem[];
  correspondents: PickerItem[];
  documentTypes: PickerItem[];
  storagePaths: PickerItem[];
}

/** Taxonomy lists as picker items (tag colours, module dots). */
export function usePickerItems(): TaxonomyPickerItems {
  const { tags, correspondents, document_types, storage_paths } = useTaxonomy();
  return useMemo(
    () => ({
      tags: tags.map((tag) => ({ id: tag.id, label: tag.name, color: tag.color ?? null, subtitle: tag.is_inbox_tag ? 'Posteingangs-Tag' : undefined })),
      correspondents: correspondents.map((c) => ({ id: c.id, label: c.name, dotColor: correspondentColor(c.id) })),
      documentTypes: document_types.map((t) => ({ id: t.id, label: t.name })),
      storagePaths: storage_paths.map((p) => ({ id: p.id, label: p.name, subtitle: p.path })),
    }),
    [tags, correspondents, document_types, storage_paths],
  );
}
