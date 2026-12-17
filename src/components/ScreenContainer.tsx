import React, { useMemo, useState, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inlineTitleOffset } from '../lib/headerLayout';
import { useTheme } from '../theme';
import { GlassGroup } from './GlassSurface';
import { ScreenHeader } from './ScreenHeader';
import { Text } from './Text';

/** Height of the pinned bar row below the status bar. */
export const NAV_BAR_HEIGHT = 44;
const BAR_FADE = [0, 12] as const;
const INLINE_TITLE_FADE = [30, 46] as const;

export interface ScreenHeaderConfig {
  title: string;
  subtitle?: string;
  /** left bar button (back) */
  leading?: ReactNode;
  /** right bar buttons, pinned in the bar */
  trailing?: ReactNode;
}

/** Horizontal gutter: 16 on phones, 24 on tablets. */
export function useScreenGutter(): number {
  const { layout } = useTheme();
  const { width } = useWindowDimensions();
  return width >= layout.tabletBreakpoint ? layout.gutterTablet : layout.gutter;
}

/**
 * Space the bar material extends below the button row, so the 44 pt glass
 * buttons do not sit on (or hang over) the bar's bottom edge.
 */
const BAR_BOTTOM_PADDING = 8;

/**
 * Pinned bar of the collapsing header: transparent at rest (bar buttons float
 * over the page), material plus small inline title once the large title has
 * scrolled away. Drawn in JS so it works the same in Expo Go and in builds.
 * Exported for FlatList screens (feed it the list's scroll offset).
 */
export function CollapsingBar({
  header,
  scrollY,
  gutter,
}: {
  header: ScreenHeaderConfig;
  /** scroll distance from the resting position (`Animated.add(offsetY, insetTop)`) */
  scrollY: Animated.AnimatedAddition;
  gutter: number;
}) {
  const { colors, isDark, layout, space } = useTheme();
  const insets = useSafeAreaInsets();
  const [rowWidth, setRowWidth] = useState(0);
  const [leadingWidth, setLeadingWidth] = useState(0);
  const [trailingWidth, setTrailingWidth] = useState(0);
  const [titleWidth, setTitleWidth] = useState(0);
  const barOpacity = scrollY.interpolate({ inputRange: [...BAR_FADE], outputRange: [0, 1], extrapolate: 'clamp' });
  const titleOpacity = scrollY.interpolate({ inputRange: [...INLINE_TITLE_FADE], outputRange: [0, 1], extrapolate: 'clamp' });

  // free region for the inline title, in row coordinates (the row has `gutter` padding)
  const regionStart = gutter + (header.leading && leadingWidth ? leadingWidth + space.xs : 0);
  const regionEnd = rowWidth - gutter - (header.trailing && trailingWidth ? trailingWidth + space.xs : 0);
  const titleShift = inlineTitleOffset(rowWidth, regionStart, regionEnd, titleWidth);

  return (
    <View pointerEvents="box-none" style={[styles.bar, { height: insets.top + NAV_BAR_HEIGHT + BAR_BOTTOM_PADDING }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: barOpacity }]}>
        <BlurView intensity={layout.glassBlurIntensity} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colors.glassBar, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
          ]}
        />
      </Animated.View>
      <View
        pointerEvents="box-none"
        onLayout={(e) => setRowWidth(Math.round(e.nativeEvent.layout.width))}
        style={[styles.barRow, { marginTop: insets.top, paddingHorizontal: gutter, maxWidth: layout.maxContentWidth + gutter * 2 }]}
      >
        {rowWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.barTitle, { left: regionStart, width: Math.max(0, regionEnd - regionStart), opacity: titleOpacity }]}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            <View
              style={[styles.barTitleText, { transform: [{ translateX: titleShift }] }]}
              onLayout={(e) => setTitleWidth(Math.ceil(e.nativeEvent.layout.width))}
            >
              <Text variant="headline" numberOfLines={1}>
                {header.title}
              </Text>
            </View>
          </Animated.View>
        ) : null}
        <View
          pointerEvents="box-none"
          style={styles.barSide}
          onLayout={(e) => setLeadingWidth(Math.ceil(e.nativeEvent.layout.width))}
        >
          {header.leading}
        </View>
        <View
          pointerEvents="box-none"
          style={styles.barSide}
          onLayout={(e) => setTrailingWidth(Math.ceil(e.nativeEvent.layout.width))}
        >
          {header.trailing ? <GlassGroup spacing={space.xs}>{header.trailing}</GlassGroup> : null}
        </View>
      </View>
    </View>
  );
}

export interface ScreenContainerProps {
  children: ReactNode;
  /** large title collapsing into a pinned glass bar while scrolling */
  header?: ScreenHeaderConfig;
  refreshing?: boolean;
  onRefresh?: () => void;
  keyboardAvoiding?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** content above the scroll view's content, e.g. a banner (scrolls along) */
  banner?: ReactNode;
}

/**
 * Tab screen container: scroll view (first subview, so NativeTabs
 * `minimizeBehavior="onScrollDown"` and scroll-to-top work), collapsing large
 * title, pull to refresh, content width limit on iPad.
 */
export function ScreenContainer({
  children,
  header,
  refreshing = false,
  onRefresh,
  keyboardAvoiding = false,
  contentStyle,
  banner,
}: ScreenContainerProps) {
  const { colors, space, layout } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useScreenGutter();
  const isIos = Platform.OS === 'ios';
  const collapsing = Boolean(header) && Platform.OS !== 'web';
  const [scrollY] = useState(() => new Animated.Value(0));

  const restOffset = isIos ? -insets.top : 0;
  const paddingTop = collapsing ? (isIos ? NAV_BAR_HEIGHT : insets.top + NAV_BAR_HEIGHT) : isIos ? space.xs : insets.top + space.sm;
  const barScroll = useMemo(() => Animated.add(scrollY, -restOffset), [scrollY, restOffset]);
  const onScroll = collapsing
    ? Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })
    : undefined;

  const scroll = (
    <Animated.ScrollView
      style={styles.flex}
      contentInsetAdjustmentBehavior={isIos ? 'automatic' : undefined}
      contentContainerStyle={{ paddingTop, paddingBottom: space.xxl }}
      onScroll={onScroll}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
            progressViewOffset={collapsing && !isIos ? insets.top + NAV_BAR_HEIGHT : undefined}
          />
        ) : undefined
      }
    >
      <View
        style={[
          styles.inner,
          { maxWidth: layout.maxContentWidth + gutter * 2, paddingHorizontal: gutter, gap: layout.sectionGap },
          contentStyle,
        ]}
      >
        {header ? (
          <ScreenHeader title={header.title} subtitle={header.subtitle} trailing={collapsing ? undefined : header.trailing} />
        ) : null}
        {banner}
        {children}
      </View>
    </Animated.ScrollView>
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.canvas }]}>
      {keyboardAvoiding ? (
        <KeyboardAvoidingView style={styles.flex} behavior={isIos ? 'padding' : undefined}>
          {scroll}
        </KeyboardAvoidingView>
      ) : (
        scroll
      )}
      {collapsing && header ? <CollapsingBar header={header} scrollY={barScroll} gutter={gutter} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inner: { width: '100%', alignSelf: 'center' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0 },
  barRow: {
    height: NAV_BAR_HEIGHT,
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  barSide: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
  barTitle: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', alignItems: 'flex-start' },
  barTitleText: { maxWidth: '100%' },
});
