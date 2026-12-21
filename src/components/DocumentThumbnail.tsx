import React, { memo, useMemo, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useApi } from '../state/AuthContext';
import { useTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

export interface DocumentThumbnailProps {
  documentId: number;
  /** checksum or modified timestamp: lets the disk/memory cache keep or bust the thumbnail */
  cacheKey?: string | null;
  versionId?: number | null;
  /** width in pt; height follows the A4 aspect unless `height` is given */
  width?: number;
  height?: number;
  pageCount?: number | null;
  radius?: number;
  /** dim + check mark (multi-select) */
  selected?: boolean;
  /** blue dot (unread version) */
  unread?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Authenticated thumbnail (`/api/documents/{id}/thumb/` with
 * `Authorization: Token …`) rendered via `expo-image` (native SDWebImage
 * memory + disk caching and background decoding on iOS). The paper stays white
 * in dark mode like the web Redesign; while loading or on errors a calm page
 * glyph is shown.
 */
export const DocumentThumbnail = memo(function DocumentThumbnail({
  documentId,
  cacheKey,
  versionId,
  width = 72,
  height,
  pageCount,
  radius,
  selected = false,
  unread = false,
  style,
}: DocumentThumbnailProps) {
  const { colors, layout, radius: radii, shadows } = useTheme();
  const { paperless, client } = useApi();
  const resolvedHeight = height ?? Math.round(width * layout.paperAspect);
  const borderRadius = radius ?? (width < 60 ? radii.xs : radii.sm);

  const source = useMemo(() => {
    try {
      return { uri: paperless.documents.thumbUrl(documentId, versionId, cacheKey), headers: client.authHeaders() };
    } catch {
      return null;
    }
  }, [client, paperless, documentId, versionId, cacheKey]);

  const uri = source?.uri ?? '';
  const [loadState, setLoadState] = useState<{ uri: string; status: 'loaded' | 'error' }>({ uri: '', status: 'loaded' });
  const loaded = loadState.uri === uri && loadState.status === 'loaded';
  const failed = loadState.uri === uri && loadState.status === 'error';

  return (
    <View
      style={[
        styles.paper,
        shadows.paper,
        {
          width,
          height: resolvedHeight,
          borderRadius,
          backgroundColor: colors.paper,
          borderColor: colors.paperBorder,
        },
        style,
      ]}
      accessibilityIgnoresInvertColors
    >
      <View style={[StyleSheet.absoluteFill, styles.clip, { borderRadius }]}>
        {!loaded || failed ? (
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <Icon name="document" size={Math.max(14, Math.min(34, width * 0.32))} rawColor={colors.paperGlyph} />
          </View>
        ) : null}
        {source && !failed ? (
          <Image
            source={source}
            cachePolicy="memory-disk"
            contentFit="cover"
            transition={100}
            recyclingKey={uri}
            style={StyleSheet.absoluteFill}
            onLoad={() => setLoadState({ uri, status: 'loaded' })}
            onError={() => setLoadState({ uri, status: 'error' })}
            accessibilityIgnoresInvertColors
          />
        ) : null}
        {selected ? <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.accentSoft }]} /> : null}
      </View>
      {pageCount && pageCount > 1 && width >= 56 ? (
        <View style={[styles.pageBadge, { backgroundColor: colors.pageBadge, borderRadius: radii.xs }]}>
          <Text variant="caption2" rawColor={colors.pageBadgeText} weight="600" tabular>
            {pageCount}
          </Text>
        </View>
      ) : null}
      {selected ? (
        <View style={[styles.check, { backgroundColor: colors.accent, borderColor: colors.paper }]}>
          <Icon name="check" size={11} color="onAccent" weight="bold" />
        </View>
      ) : null}
      {unread ? <View style={[styles.unread, { backgroundColor: colors.accent, borderColor: colors.paper }]} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  paper: { borderWidth: StyleSheet.hairlineWidth, borderCurve: 'continuous' },
  clip: { overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  pageBadge: { position: 'absolute', right: 4, bottom: 4, paddingHorizontal: 5, paddingVertical: 1 },
  check: {
    position: 'absolute',
    right: -5,
    top: -5,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unread: { position: 'absolute', left: -4, top: -4, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
});
