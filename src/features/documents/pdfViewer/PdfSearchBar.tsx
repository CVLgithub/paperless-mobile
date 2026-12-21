import React from 'react';
import { Pressable, StyleSheet, TextInput, type StyleProp, type ViewStyle } from 'react-native';
import { GlassCircleButton, GlassGroup, GlassSurface, Icon, Text } from '../../../components';
import { useTheme } from '../../../theme';

export const PDF_SEARCH_BAR_HEIGHT = 48;

export interface PdfSearchBarProps {
  query: string;
  onQueryChange: (query: string) => void;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
  /** "3 von 12", "Keine Treffer", "…" or empty */
  counter: string;
  /** there are hits to step through */
  canStep: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Find bar over the bottom of the PDF, like Safari's "Auf der Seite suchen":
 * field, hit counter, previous/next, close. Return jumps to the next hit.
 */
export function PdfSearchBar({ query, onQueryChange, onNext, onPrevious, onClose, counter, canStep, style }: PdfSearchBarProps) {
  const { colors, typography, space, radius, motion } = useTheme();

  const stepButton = (icon: 'chevronUp' | 'chevronDown', label: string, onPress: () => void) => (
    <Pressable
      onPress={onPress}
      disabled={!canStep}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !canStep }}
      style={[styles.step, { opacity: canStep ? 1 : motion.disabledOpacity }]}
    >
      <Icon name={icon} size={17} weight="semibold" color="text" />
    </Pressable>
  );

  return (
    <GlassGroup spacing={space.xs} style={style}>
      <GlassSurface
        radius={radius.pill}
        style={[styles.field, { height: PDF_SEARCH_BAR_HEIGHT, paddingLeft: space.sm, paddingRight: space.xxs, gap: space.xxs }]}
      >
        <Icon name="search" size={16} color="textSecondary" />
        <TextInput
          value={query}
          onChangeText={onQueryChange}
          onSubmitEditing={onNext}
          submitBehavior="submit"
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          placeholder="Im Dokument suchen"
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.accent}
          accessibilityLabel="Im Dokument suchen"
          style={[styles.input, typography.body, { color: colors.text }]}
        />
        {counter ? (
          <Text variant="footnote" color="textSecondary" tabular numberOfLines={1}>
            {counter}
          </Text>
        ) : null}
        {stepButton('chevronUp', 'Vorheriger Treffer', onPrevious)}
        {stepButton('chevronDown', 'Nächster Treffer', onNext)}
      </GlassSurface>
      <GlassCircleButton icon="close" onPress={onClose} accessibilityLabel="Suche schließen" />
    </GlassGroup>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minWidth: 0, paddingVertical: 0 },
  step: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
