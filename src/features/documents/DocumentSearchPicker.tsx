import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { DocumentThumbnail, EmptyState, InsetList, ListRow, TextField } from '../../components';
import type { PaperlessDocument } from '../../api/types';
import { formatDate } from '../../lib/format';
import { useApi } from '../../state/AuthContext';
import { useTaxonomy } from '../../state/TaxonomyContext';
import { ModalSheet } from './ModalSheet';

export interface DocumentSearchPickerProps {
  visible: boolean;
  title: string;
  /** ids that cannot be picked (the document itself) */
  excludeIds?: readonly number[];
  onPick: (doc: PaperlessDocument) => void;
  onClose: () => void;
}

const DEBOUNCE_MS = 300;

/** Searches documents by title and picks one (versions, document links). */
export function DocumentSearchPicker(props: DocumentSearchPickerProps) {
  if (!props.visible) return null;
  return <DocumentSearchPickerContent {...props} />;
}

function DocumentSearchPickerContent({ visible, title, excludeIds = [], onPick, onClose }: DocumentSearchPickerProps) {
  const { paperless } = useApi();
  const taxonomy = useTaxonomy();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ query: string; docs: PaperlessDocument[]; error: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    const term = query.trim();
    const timer = setTimeout(() => {
      paperless.documents
        .list({
          page: 1,
          page_size: 30,
          ordering: '-created',
          fields: 'id,title,created,correspondent,modified,page_count',
          ...(term ? { title_search: term } : null),
        })
        .then((response) => {
          if (alive) setResult({ query: term, docs: response.results ?? [], error: false });
        })
        .catch(() => {
          if (alive) setResult({ query: term, docs: [], error: true });
        });
    }, term ? DEBOUNCE_MS : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [paperless, query]);

  const docs = (result?.docs ?? []).filter((doc) => !excludeIds.includes(doc.id));
  const loading = !result || result.query !== query.trim();

  return (
    <ModalSheet visible={visible} title={title} onClose={onClose}>
      <TextField
        icon="search"
        placeholder="Titel suchen"
        value={query}
        onChangeText={setQuery}
        autoFocus
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
      />
      {loading && !docs.length ? (
        <View style={{ paddingVertical: 24 }}>
          <ActivityIndicator />
        </View>
      ) : null}
      {docs.length ? (
        <InsetList>
          {docs.map((doc, index) => (
            <ListRow
              key={doc.id}
              title={doc.title || `Dokument #${doc.id}`}
              subtitle={[taxonomy.correspondentById(doc.correspondent)?.name, formatDate(doc.created)].filter(Boolean).join(' · ')}
              leading={<DocumentThumbnail documentId={doc.id} cacheKey={doc.modified} width={34} height={44} radius={5} />}
              numberOfLines={2}
              onPress={() => {
                onPick(doc);
                onClose();
              }}
              isLast={index === docs.length - 1}
            />
          ))}
        </InsetList>
      ) : !loading ? (
        <EmptyState icon="search" title={result?.error ? 'Suche fehlgeschlagen' : 'Keine Dokumente gefunden'} />
      ) : null}
    </ModalSheet>
  );
}
