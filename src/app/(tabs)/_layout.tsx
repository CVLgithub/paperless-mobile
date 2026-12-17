import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeTabs } from 'expo-router/native-tabs';
import { BottomAccessoryBar, useHasBottomAccessory } from '../../components';
import { useStudiumBadge } from '../../state/AppStateContext';
import { useTheme } from '../../theme';

/**
 * Five native tabs (Liquid Glass tab bar on iOS 26, sidebar on iPad).
 * Studium carries the live problem count as badge; while an upload/merge job
 * runs or multi-select is active, iOS shows the bottom accessory above the
 * tab bar, other platforms a floating bar.
 */
export default function TabsLayout() {
  const { colors, space, layout } = useTheme();
  const insets = useSafeAreaInsets();
  const { studiumProblemCount } = useStudiumBadge();
  const hasAccessory = useHasBottomAccessory();
  const isIos = Platform.OS === 'ios';
  const content = { backgroundColor: colors.canvas };

  return (
    <View style={styles.root}>
      <NativeTabs
        tintColor={colors.accent}
        minimizeBehavior="onScrollDown"
        sidebarAdaptable
        backgroundColor={isIos ? undefined : colors.glassSolid}
        indicatorColor={colors.accentSoft}
        badgeBackgroundColor={colors.badge}
        badgeTextColor={colors.onAccent}
        iconColor={isIos ? undefined : { default: colors.textSecondary, selected: colors.accent }}
        labelStyle={isIos ? undefined : { default: { color: colors.textSecondary }, selected: { color: colors.accent } }}
      >
        {isIos && hasAccessory ? (
          <NativeTabs.BottomAccessory>
            <BottomAccessoryBar />
          </NativeTabs.BottomAccessory>
        ) : null}

        <NativeTabs.Trigger name="(home)" contentStyle={content}>
          <NativeTabs.Trigger.Label>Übersicht</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md={{ default: 'home', selected: 'home_filled' }} />
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="dokumente" contentStyle={content}>
          <NativeTabs.Trigger.Label>Dokumente</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'doc.on.doc', selected: 'doc.on.doc.fill' }} md="description" />
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="studium" contentStyle={content}>
          <NativeTabs.Trigger.Label>Studium</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'graduationcap', selected: 'graduationcap.fill' }} md="school" />
          {studiumProblemCount > 0 ? (
            <NativeTabs.Trigger.Badge>{studiumProblemCount > 99 ? '99+' : String(studiumProblemCount)}</NativeTabs.Trigger.Badge>
          ) : null}
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="mehr" contentStyle={content}>
          <NativeTabs.Trigger.Label>Ablage</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'archivebox', selected: 'archivebox.fill' }} md="inventory_2" />
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="suche" role="search" contentStyle={content}>
          <NativeTabs.Trigger.Label>Suche</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        </NativeTabs.Trigger>
      </NativeTabs>

      {!isIos && hasAccessory ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.floating,
            { left: space.md, right: space.md, bottom: Platform.OS === 'android' ? insets.bottom + 88 : space.md },
          ]}
        >
          <View style={[styles.floatingInner, { maxWidth: layout.maxContentWidth }]}>
            <BottomAccessoryBar />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  floating: { position: 'absolute', alignItems: 'center' },
  floatingInner: { width: '100%' },
});
