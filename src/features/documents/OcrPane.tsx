import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, EmptyState, Text, TextField, useToast } from '../../components';
import { useTheme } from '../../theme';
import { countMatches, splitByQuery } from './searchHighlight';

/** Recognised text (OCR) with in-text search and copy to clipboard. */
export function OcrPane({ content }: { content: string | undefined }) {
  const { colors, space, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const text = content ?? '';
  const matches = useMemo(() => (query.trim() ? countMatches(text, query) : 0), [text, query]);
  const segments = useMemo(() => (query.trim() ? splitByQuery(text, query) : null), [text, query]);

  const copy = async () => {
    await Clipboard.setStringAsync(text);
    showToast('Text kopiert', { tone: 'success', icon: 'copy' });
  };

  if (!text.trim()) {
    return <EmptyState icon="document" title="Kein Text" message="Für dieses Dokument wurde kein Text erkannt." />;
  }

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={{ padding: space.md, gap: space.sm, paddingBottom: space.xxl + insets.bottom }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <View style={[styles.row, { gap: space.xs }]}>
        <TextField
          icon="search"
          placeholder="Im Text suchen"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          style={styles.flex}
        />
        <Button label="Kopieren" icon="copy" variant="secondary" size="small" onPress={() => void copy()} />
      </View>
      {query.trim() ? (
        <Text variant="footnote" color={matches ? 'accent' : 'textSecondary'}>
          {matches === 1 ? '1 Treffer' : `${matches} Treffer`}
        </Text>
      ) : null}
      <View style={[styles.box, { backgroundColor: colors.surface, borderRadius: radius.md, padding: space.sm, borderColor: colors.borderSubtle }]}>
        <Text variant="mono" selectable>
          {segments
            ? segments.map((segment, index) =>
                segment.highlight ? (
                  <Text key={index} variant="mono" weight="700" rawColor={colors.accent} style={{ backgroundColor: colors.accentSoft }}>
                    {segment.text}
                  </Text>
                ) : (
                  segment.text
                ),
              )
            : text}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center' },
  box: { borderWidth: StyleSheet.hairlineWidth },
});
