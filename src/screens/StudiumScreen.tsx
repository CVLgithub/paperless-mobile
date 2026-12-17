import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { GlassCircleButton, ScreenContainer, SegmentedControl } from '../components';
import { CalendarTab } from '../features/studium/CalendarTab';
import { ServerLevelBanner } from '../features/studium/gate';
import { numberParam, openStudiumSettings } from '../features/studium/navigation';
import { ProblemsTab } from '../features/studium/ProblemsTab';
import { TermineTab } from '../features/studium/TermineTab';
import { useAppActions, useStudiumBadge } from '../state/AppStateContext';
import { useApi } from '../state/AuthContext';
import { useTheme } from '../theme';

type StudiumTab = 'kalender' | 'termine' | 'probleme';

function tabParam(value: string | string[] | undefined): StudiumTab | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === 'kalender' || raw === 'termine' || raw === 'probleme' ? raw : null;
}

/** Studium tab: Kalender · Termine · Probleme. Params: `tab`, `seriesId` (opens "Termine" of that series). */
export function StudiumScreen() {
  const params = useLocalSearchParams<{ tab?: string; seriesId?: string }>();
  const api = useApi();
  const { invalidate, refreshStudiumProblems } = useAppActions();
  const { studiumProblemCount } = useStudiumBadge();
  const { space } = useTheme();
  const [refreshing, setRefreshing] = useState(false);

  const paramTab = tabParam(params.tab);
  const paramSeries = numberParam(params.seriesId);
  const paramKey = `${paramTab ?? ''}|${paramSeries ?? ''}`;
  const [seenParams, setSeenParams] = useState(paramKey);
  const [tab, setTab] = useState<StudiumTab>(paramSeries ? 'termine' : (paramTab ?? 'kalender'));
  const [termine, setTermine] = useState({ seriesId: paramSeries, seed: 0 });
  const [visited, setVisited] = useState<ReadonlySet<StudiumTab>>(() => new Set([tab]));

  const show = (next: StudiumTab) => {
    setTab(next);
    if (!visited.has(next)) setVisited(new Set([...visited, next]));
  };

  // links into the tab (event panel → "Alle Termine der Veranstaltung")
  if (paramKey !== seenParams) {
    setSeenParams(paramKey);
    const next: StudiumTab | null = paramSeries ? 'termine' : paramTab;
    if (next) {
      setTab(next);
      if (!visited.has(next)) setVisited(new Set([...visited, next]));
    }
    if (paramSeries) setTermine((prev) => ({ seriesId: paramSeries, seed: prev.seed + 1 }));
  }

  // consume the params so the same link works again later
  useEffect(() => {
    if (paramTab || paramSeries) router.setParams({ tab: '', seriesId: '' });
  }, [paramTab, paramSeries]);

  const refresh = () => {
    setRefreshing(true);
    void api.studium.meta();
    invalidate('studium');
    refreshStudiumProblems();
    setTimeout(() => setRefreshing(false), 700);
  };

  const options = [
    { value: 'kalender' as const, label: 'Kalender' },
    { value: 'termine' as const, label: 'Termine' },
    { value: 'probleme' as const, label: studiumProblemCount > 0 ? `Probleme (${studiumProblemCount})` : 'Probleme' },
  ];

  return (
    <ScreenContainer
      header={{
        title: 'Studium',
        trailing: (
          <>
            <GlassCircleButton icon="settings" onPress={() => openStudiumSettings()} accessibilityLabel="Veranstaltungen & Kalender" />
            <GlassCircleButton icon="refresh" onPress={refresh} accessibilityLabel="Aktualisieren" />
          </>
        ),
      }}
      refreshing={refreshing}
      onRefresh={refresh}
      contentStyle={{ gap: space.md }}
    >
      <ServerLevelBanner />
      <SegmentedControl options={options} value={tab} onChange={show} />
      {visited.has('kalender') ? (
        <View style={tab === 'kalender' ? null : { display: 'none' }}>
          <CalendarTab />
        </View>
      ) : null}
      {visited.has('termine') ? (
        <View style={tab === 'termine' ? null : { display: 'none' }}>
          <TermineTab key={`${termine.seriesId ?? 'alle'}-${termine.seed}`} initialSeriesId={termine.seriesId} />
        </View>
      ) : null}
      {visited.has('probleme') ? (
        <View style={tab === 'probleme' ? null : { display: 'none' }}>
          <ProblemsTab />
        </View>
      ) : null}
    </ScreenContainer>
  );
}
