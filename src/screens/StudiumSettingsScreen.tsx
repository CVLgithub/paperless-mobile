import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Banner,
  Button,
  EmptyState,
  GlassCircleButton,
  Icon,
  InsetList,
  ScreenContainer,
  Section,
  SegmentedControl,
  StatusBadge,
  Text,
  TextField,
  useToast,
} from '../components';
import { describeApiError } from '../api/client';
import { useConfirmChange } from '../features/studium/DryRunPreviewModal';
import { ServerLevelBanner, useStudiumGate } from '../features/studium/gate';
import { relativeTime } from '../features/studium/logic';
import { SeriesEditorSheet, type EditorState } from '../features/studium/SeriesEditorSheet';
import { Card, ColorDot, DateField, InfoLine, OptionSheet, PageModal, Row, WrapButton, type PickerOption } from '../features/studium/ui';
import { formatDate, formatNumber } from '../lib/format';
import { impactLight, notifyError, notifySuccess } from '../lib/haptics';
import { appResponseCache } from '../lib/responseCache';
import { useAppActions, useRevision } from '../state/AppStateContext';
import { useApi, useSessionScope } from '../state/AuthContext';
import { useTaxonomy } from '../state/TaxonomyContext';
import {
  calendarNames,
  emptySeries,
  extractErrorMessage,
  seriesFromCalendarName,
  seriesToForm,
  slotLabel,
  toggleWholeName,
  type CalendarName,
} from '../studium/settingsUtils';
import type {
  StudiumEvent,
  StudiumLectureFreePeriod,
  StudiumSeries,
  StudiumSyncState,
} from '../studium/types';
import { seriesColor, seriesShort } from '../studium/utils';
import { useTheme } from '../theme';

type SettingsTab = 'series' | 'unmapped' | 'calendar';

interface PeriodEditorState {
  id: number | null;
  startDate: string;
  endDate: string;
  label: string;
}

interface SettingsData {
  series: StudiumSeries[];
  events: StudiumEvent[];
  periods: StudiumLectureFreePeriod[];
  sync: StudiumSyncState | null;
}

const EMPTY_DATA: SettingsData = { series: [], events: [], periods: [], sync: null };

const KIND_ORDER: Record<string, number> = {
  lecture: 0,
  tutorial: 1,
  central_exercise: 2,
  exam: 3,
  other: 4,
};

/** Page „Veranstaltungen & Kalender“: Serien, unzugeordnete iCal-Namen, Sync & Vorlesungsfreie Zeit. */
export function StudiumSettingsScreen() {
  const params = useLocalSearchParams<{ seriesId?: string }>();
  const { colors, space, radius } = useTheme();
  const { studium } = useApi();
  const scope = useSessionScope();
  const { correspondents } = useTaxonomy();
  const { invalidate } = useAppActions();
  const studiumRevision = useRevision('studium');
  const { isStaff } = useStudiumGate();
  const { showToast } = useToast();
  const { confirm: confirmChange, modal: previewModal } = useConfirmChange();

  const [tab, setTab] = useState<SettingsTab>('series');
  const initialCached = scope ? appResponseCache.peek<SettingsData>(scope, 'studium:settings') : undefined;
  const [data, setData] = useState<SettingsData>(() => initialCached ?? EMPTY_DATA);
  const [loading, setLoading] = useState(() => initialCached === undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const [editor, setEditor] = useState<EditorState | null>(null);
  const [assignName, setAssignName] = useState<CalendarName | null>(null);
  const [periodEditor, setPeriodEditor] = useState<PeriodEditorState | null>(null);
  const [periodBusy, setPeriodBusy] = useState(false);
  const [periodError, setPeriodError] = useState<string | null>(null);

  const [openedParamSeries, setOpenedParamSeries] = useState<string | null>(null);

  const fetchSettings = useCallback(
    async (force = false): Promise<SettingsData> => {
      const [series, events, periods, sync] = await Promise.all([
        scope
          ? appResponseCache.fetch(scope, 'studium:series', () => studium.series.list(), {
              staleTimeMs: 5 * 60_000,
              tags: ['studium'],
              persist: true,
              force,
            })
          : studium.series.list(),
        scope
          ? appResponseCache.fetch(scope, 'studium:events:allWithLectureFree', () => studium.events({ include_lecture_free: true }), {
              staleTimeMs: 60_000,
              tags: ['studium'],
              force,
            })
          : studium.events({ include_lecture_free: true }),
        scope
          ? appResponseCache.fetch(scope, 'studium:lectureFreePeriods', () => studium.lectureFreePeriods.list(), {
              staleTimeMs: 60_000,
              tags: ['studium'],
              force,
            })
          : studium.lectureFreePeriods.list(),
        scope
          ? appResponseCache.fetch(scope, 'studium:sync', () => studium.sync.get(), {
              staleTimeMs: 30_000,
              tags: ['studium'],
              force,
            })
          : studium.sync.get(),
      ]);
      const next: SettingsData = {
        series: Array.isArray(series) ? series : [],
        events: Array.isArray(events) ? events : [],
        periods: Array.isArray(periods) ? periods : [],
        sync: sync ?? null,
      };
      if (scope) {
        appResponseCache.set(scope, 'studium:settings', next, { staleTimeMs: 60_000, tags: ['studium'] });
      }
      return next;
    },
    [studium, scope],
  );

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const next = await fetchSettings(true);
        setData(next);
        setError(null);
      } catch (err) {
        setError(describeApiError(err, 'Studium-Einstellungen konnten nicht geladen werden.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchSettings],
  );

  useEffect(() => {
    let alive = true;
    fetchSettings()
      .then((next) => {
        if (!alive) return;
        setData(next);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        setError(describeApiError(err, 'Studium-Einstellungen konnten nicht geladen werden.'));
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [fetchSettings, studiumRevision]);

  // Open series editor directly when navigated with ?seriesId=...
  if (params.seriesId && openedParamSeries !== params.seriesId && data.series.length > 0) {
    const id = Number(params.seriesId);
    const target = Number.isInteger(id) ? data.series.find((s) => s.id === id) : undefined;
    setOpenedParamSeries(params.seriesId);
    if (target) {
      const form = seriesToForm(target);
      setEditor({ mode: { kind: 'series', id: target.id }, form, baseline: form });
    }
  }

  const names = useMemo(() => calendarNames(data.events), [data.events]);

  const unmapped = useMemo(
    () => names.filter((n) => n.slots.some((slot) => slot.seriesIds.length === 0)),
    [names],
  );

  const eventCountBySeries = useMemo(() => {
    const counts = new Map<number, number>();
    for (const ev of data.events) {
      if (ev.series && !ev.lecture_free && !ev.duplicate) {
        counts.set(ev.series.id, (counts.get(ev.series.id) ?? 0) + 1);
      }
    }
    return counts;
  }, [data.events]);

  const seriesByModule = useMemo(() => {
    const groups = new Map<string, StudiumSeries[]>();
    for (const item of data.series) {
      const moduleName = item.correspondent_name || 'Ohne Modul';
      const list = groups.get(moduleName) ?? [];
      list.push(item);
      groups.set(moduleName, list);
    }
    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b, 'de'))
      .map(([moduleName, items]) => ({
        moduleName,
        items: [...items].sort(
          (a, b) =>
            (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) ||
            a.order - b.order ||
            a.name.localeCompare(b.name, 'de'),
        ),
      }));
  }, [data.series]);

  const seriesPickerOptions = useMemo<PickerOption<number>[]>(() => {
    const options: PickerOption<number>[] = [];
    for (const group of seriesByModule) {
      for (const s of group.items) {
        const short = seriesShort(s);
        options.push({
          value: s.id,
          label: short ? `${short} – ${s.name}` : s.name,
          section: group.moduleName,
          dotColor: seriesColor(s),
        });
      }
    }
    return options;
  }, [seriesByModule]);

  const openNewSeries = useCallback((initial?: ReturnType<typeof emptySeries>) => {
    impactLight();
    const form = initial ?? emptySeries();
    const baseline = initial ? emptySeries() : form;
    setEditor({ mode: { kind: 'new' }, form, baseline });
  }, []);

  const openEditSeries = useCallback((item: StudiumSeries) => {
    const form = seriesToForm(item);
    setEditor({ mode: { kind: 'series', id: item.id }, form, baseline: form });
  }, []);

  const assignNameToSeries = useCallback(
    (seriesId: number) => {
      if (!assignName) return;
      const target = data.series.find((s) => s.id === seriesId);
      setAssignName(null);
      if (!target) return;
      const baseline = seriesToForm(target);
      const nextRules = baseline.rules.some((r) => r.summary === assignName.summary)
        ? baseline.rules
        : toggleWholeName(baseline.rules, assignName.summary);
      setEditor({
        mode: { kind: 'series', id: target.id },
        form: { ...baseline, rules: nextRules },
        baseline,
      });
    },
    [assignName, data.series],
  );

  const handleSync = useCallback(async () => {
    if (!isStaff || syncing) return;
    impactLight();
    setSyncing(true);
    try {
      const next = await studium.sync.run();
      setData((prev) => ({ ...prev, sync: next }));
      invalidate('studium', 'documents');
      if (next.last_error) {
        notifyError();
        showToast(`Abgleich mit Fehler: ${next.last_error}`, { tone: 'error' });
      } else {
        notifySuccess();
        showToast(`Kalender abgeglichen (${formatNumber(next.event_count)} Termine).`, { tone: 'success' });
      }
      void load(true);
    } catch (err) {
      notifyError();
      showToast(describeApiError(err, 'Kalenderabgleich fehlgeschlagen.'), { tone: 'error' });
    } finally {
      setSyncing(false);
    }
  }, [invalidate, isStaff, load, showToast, studium, syncing]);

  const openNewPeriod = useCallback(() => {
    impactLight();
    setPeriodError(null);
    setPeriodEditor({ id: null, startDate: '', endDate: '', label: '' });
  }, []);

  const openEditPeriod = useCallback((period: StudiumLectureFreePeriod) => {
    setPeriodError(null);
    setPeriodEditor({
      id: period.id,
      startDate: period.start_date,
      endDate: period.end_date,
      label: period.label ?? '',
    });
  }, []);

  const savePeriod = useCallback(async () => {
    if (!periodEditor || !isStaff || periodBusy) return;
    if (!periodEditor.startDate || !periodEditor.endDate) {
      setPeriodError('Bitte Start- und Enddatum im Format TT.MM.JJJJ angeben.');
      return;
    }
    if (periodEditor.endDate < periodEditor.startDate) {
      setPeriodError('Das Enddatum darf nicht vor dem Startdatum liegen.');
      return;
    }
    const payload = {
      start_date: periodEditor.startDate,
      end_date: periodEditor.endDate,
      label: periodEditor.label.trim(),
    };
    setPeriodBusy(true);
    setPeriodError(null);
    try {
      const periodId = periodEditor.id;
      const confirmed = await confirmChange(
        periodId !== null ? 'PATCH' : 'POST',
        periodId !== null ? `lecture_free_periods/${periodId}/` : 'lecture_free_periods/',
        payload,
        'Speichern',
      );
      if (!confirmed) {
        setPeriodBusy(false);
        return;
      }
      if (periodId !== null) {
        await studium.lectureFreePeriods.update(periodId, payload);
      } else {
        await studium.lectureFreePeriods.create(payload);
      }
      notifySuccess();
      showToast('Vorlesungsfreie Zeit gespeichert.', { tone: 'success' });
      setPeriodEditor(null);
      invalidate('studium');
      void load(true);
    } catch (err) {
      notifyError();
      setPeriodError(extractErrorMessage(err));
    } finally {
      setPeriodBusy(false);
    }
  }, [confirmChange, invalidate, isStaff, load, periodBusy, periodEditor, showToast, studium]);

  const deletePeriod = useCallback(async () => {
    if (!periodEditor || periodEditor.id === null || !isStaff || periodBusy) return;
    setPeriodBusy(true);
    setPeriodError(null);
    try {
      const confirmed = await confirmChange(
        'DELETE',
        `lecture_free_periods/${periodEditor.id}/`,
        null,
        'Löschen',
      );
      if (!confirmed) {
        setPeriodBusy(false);
        return;
      }
      await studium.lectureFreePeriods.delete(periodEditor.id);
      notifySuccess();
      showToast('Zeitraum gelöscht.', { tone: 'success' });
      setPeriodEditor(null);
      invalidate('studium');
      void load(true);
    } catch (err) {
      notifyError();
      setPeriodError(extractErrorMessage(err));
    } finally {
      setPeriodBusy(false);
    }
  }, [confirmChange, invalidate, isStaff, load, periodBusy, periodEditor, showToast, studium]);

  const sortedPeriods = useMemo(
    () => [...data.periods].sort((a, b) => b.start_date.localeCompare(a.start_date)),
    [data.periods],
  );

  const tabOptions = useMemo(
    () => [
      { value: 'series' as const, label: 'Veranstaltungen' },
      { value: 'unmapped' as const, label: unmapped.length > 0 ? `Ohne (${unmapped.length})` : 'Ohne' },
      { value: 'calendar' as const, label: data.sync?.last_error ? 'Kalender !' : 'Kalender' },
    ],
    [data.sync?.last_error, unmapped.length],
  );

  return (
    <ScreenContainer
      header={{
        title: 'Veranstaltungen & Kalender',
        leading: (
          <GlassCircleButton
            icon="back"
            onPress={() => router.back()}
            accessibilityLabel="Zurück"
          />
        ),
        trailing:
          isStaff && tab === 'series' ? (
            <GlassCircleButton
              icon="add"
              onPress={() => openNewSeries()}
              accessibilityLabel="Neue Veranstaltung"
            />
          ) : isStaff && tab === 'calendar' ? (
            <GlassCircleButton
              icon="add"
              onPress={openNewPeriod}
              accessibilityLabel="Vorlesungsfreie Zeit hinzufügen"
            />
          ) : undefined,
      }}
      refreshing={refreshing}
      onRefresh={() => void load(true)}
    >
      <ServerLevelBanner />

      {!isStaff ? (
        <Banner
          tone="info"
          icon="info"
          title="Nur Lesezugriff"
          message="Veranstaltungen, Regeln, Abgleich und vorlesungsfreie Zeiten können nur von Staff-Benutzern bearbeitet werden."
        />
      ) : null}

      {error ? (
        <Banner
          tone="danger"
          icon="error"
          title="Fehler beim Laden"
          message={error}
          actionLabel="Erneut versuchen"
          onAction={() => void load(false)}
        />
      ) : null}

      <SegmentedControl<SettingsTab> options={tabOptions} value={tab} onChange={setTab} />

      {loading && data.series.length === 0 && !data.sync ? (
        <EmptyState loading title="Einstellungen werden geladen …" />
      ) : tab === 'series' ? (
        <>
          {seriesByModule.length === 0 ? (
            <EmptyState
              icon="studium"
              title="Keine Veranstaltungen"
              message="Lege eine Veranstaltung an, um Kalender-Termine automatisch zu nummerieren und Mitschriften zuzuordnen."
              actionLabel={isStaff ? 'Neue Veranstaltung' : undefined}
              onAction={isStaff ? () => openNewSeries() : undefined}
            />
          ) : (
            seriesByModule.map((group) => (
              <Section key={group.moduleName} title={group.moduleName}>
                <InsetList>
                  {group.items.map((item, idx) => {
                    const short = seriesShort(item);
                    const count = eventCountBySeries.get(item.id) ?? 0;
                    const isLast = idx === group.items.length - 1;
                    return (
                      <View key={item.id}>
                        <Pressable
                          onPress={() => openEditSeries(item)}
                          accessibilityRole="button"
                          accessibilityLabel={`${short ? `${short} – ` : ''}${item.name}, ${count} Termine`}
                          style={({ pressed }) => [
                            styles.seriesRow,
                            {
                              paddingHorizontal: space.md,
                              paddingVertical: space.sm,
                              gap: space.sm,
                              backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                            },
                          ]}
                        >
                          <ColorDot color={seriesColor(item)} size={12} />
                          <View style={styles.flex}>
                            <Row gap={space.xs} style={styles.wrap}>
                              {short ? (
                                <Text variant="subheadline" weight="700" color="text">
                                  {short}
                                </Text>
                              ) : null}
                              <Text variant="subheadline" color="text" numberOfLines={1} style={styles.shrink}>
                                {item.name}
                              </Text>
                            </Row>
                            <Text variant="caption1" color="textSecondary" tabular>
                              {count === 1 ? '1 Termin' : `${formatNumber(count)} Termine`}
                              {item.assign_by === 'title' ? ' · Titel-Nummer' : ''}
                              {!item.requires_document ? ' · optional' : ''}
                            </Text>
                          </View>
                          <Icon name="chevronRight" size={14} color="textTertiary" />
                        </Pressable>
                        {!isLast ? (
                          <View
                            style={[
                              styles.separator,
                              { backgroundColor: colors.borderSubtle, marginLeft: space.md + 12 + space.sm },
                            ]}
                          />
                        ) : null}
                      </View>
                    );
                  })}
                </InsetList>
              </Section>
            ))
          )}
          {isStaff && seriesByModule.length > 0 ? (
            <Button
              label="Neue Veranstaltung"
              icon="add"
              variant="secondary"
              onPress={() => openNewSeries()}
            />
          ) : null}
        </>
      ) : tab === 'unmapped' ? (
        unmapped.length === 0 ? (
          <EmptyState
            icon="check"
            title="Alles zugeordnet"
            message="Alle Termine aus dem Kalender gehören bereits zu einer Veranstaltung."
          />
        ) : (
          <Section
            title="Ohne Veranstaltung"
            footer="Kalendernamen mit freien Zeitfenstern, die noch keiner Veranstaltung zugeordnet sind."
          >
            <View style={{ gap: space.sm }}>
              {unmapped.map((item) => {
                const freeSlots = item.slots.filter((s) => s.seriesIds.length === 0);
                return (
                  <Card key={item.summary} style={{ gap: space.sm }}>
                    <Row gap={space.xs} style={styles.spaceBetween}>
                      <Text variant="subheadline" weight="600" style={styles.flex}>
                        {item.summary}
                      </Text>
                      <StatusBadge
                        label={`${freeSlots.reduce((sum, s) => sum + s.count, 0)}×`}
                        tone="warn"
                      />
                    </Row>
                    <View style={[styles.wrap, { flexDirection: 'row', gap: space.xs }]}>
                      {freeSlots.map((slot) => (
                        <View
                          key={`${slot.weekday}-${slot.time ?? 'all'}`}
                          style={[
                            styles.slotChip,
                            {
                              backgroundColor: colors.pill,
                              borderRadius: radius.pill,
                              paddingHorizontal: space.xs,
                            },
                          ]}
                        >
                          <Text variant="caption1" color="textSecondary" tabular>
                            {`${slotLabel(slot)} · ${slot.count}×`}
                          </Text>
                        </View>
                      ))}
                    </View>
                    {isStaff ? (
                      <Row gap={space.xs} style={styles.wrap}>
                        <WrapButton
                          label="Neue Veranstaltung"
                          primary
                          onPress={() => openNewSeries(seriesFromCalendarName(item, correspondents))}
                        />
                        {data.series.length > 0 ? (
                          <WrapButton
                            label="zu Veranstaltung …"
                            onPress={() => setAssignName(item)}
                          />
                        ) : null}
                      </Row>
                    ) : null}
                  </Card>
                );
              })}
            </View>
          </Section>
        )
      ) : (
        <>
          <Section title="Abgleich">
            <Card style={{ gap: space.sm }}>
              <Row gap={space.xs} style={styles.spaceBetween}>
                <Text variant="headline">Kalender-Feed</Text>
                {data.sync ? (
                  !data.sync.enabled ? (
                    <StatusBadge label="nicht konfiguriert" tone="neutral" />
                  ) : data.sync.last_error ? (
                    <StatusBadge label="Fehler" tone="danger" />
                  ) : (
                    <StatusBadge label="aktiv" tone="success" />
                  )
                ) : null}
              </Row>

              {data.sync && !data.sync.enabled ? (
                <Text variant="footnote" color="textSecondary">
                  keine Kalender-URL konfiguriert
                </Text>
              ) : null}

              {data.sync ? (
                <View style={{ gap: space.xxs }}>
                  <InfoLine
                    label="Letzter Abgleich"
                    value={data.sync.last_success ? relativeTime(data.sync.last_success, new Date()) : 'noch nie'}
                  />
                  <InfoLine
                    label="Termine"
                    value={data.sync.event_count === 1 ? '1 Termin' : `${formatNumber(data.sync.event_count)} Termine`}
                  />
                </View>
              ) : null}

              {data.sync?.last_error ? (
                <Banner tone="danger" title="Letzter Fehler" message={data.sync.last_error} />
              ) : null}

              {isStaff ? (
                <Button
                  label={syncing ? 'Wird abgeglichen …' : 'Jetzt abgleichen'}
                  icon="refresh"
                  loading={syncing}
                  disabled={syncing || (data.sync !== null && !data.sync.enabled)}
                  onPress={() => void handleSync()}
                />
              ) : null}
            </Card>
          </Section>

          <Section
            title="Vorlesungsfreie Zeit"
            footer="Termine darin werden ausgeblendet und nicht gezählt."
          >
            {sortedPeriods.length === 0 ? (
              <Card>
                <Text variant="footnote" color="textSecondary">
                  Keine vorlesungsfreien Zeiträume eingetragen.
                </Text>
              </Card>
            ) : (
              <InsetList>
                {sortedPeriods.map((period, idx) => {
                  const isLast = idx === sortedPeriods.length - 1;
                  return (
                    <View key={period.id}>
                      <Pressable
                        onPress={() => openEditPeriod(period)}
                        accessibilityRole="button"
                        accessibilityLabel={`${period.label || 'Vorlesungsfreie Zeit'}, ${formatDate(period.start_date)} bis ${formatDate(period.end_date)}`}
                        style={({ pressed }) => [
                          styles.seriesRow,
                          {
                            paddingHorizontal: space.md,
                            paddingVertical: space.sm,
                            gap: space.sm,
                            backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                          },
                        ]}
                      >
                        <View style={styles.flex}>
                          <Text variant="subheadline" weight="600" color="text">
                            {period.label || 'Vorlesungsfreie Zeit'}
                          </Text>
                          <Text variant="footnote" color="textSecondary" tabular>
                            {`${formatDate(period.start_date)} – ${formatDate(period.end_date)}`}
                          </Text>
                        </View>
                        <Icon name="chevronRight" size={14} color="textTertiary" />
                      </Pressable>
                      {!isLast ? (
                        <View
                          style={[
                            styles.separator,
                            { backgroundColor: colors.borderSubtle, marginLeft: space.md },
                          ]}
                        />
                      ) : null}
                    </View>
                  );
                })}
              </InsetList>
            )}

            {isStaff ? (
              <Button
                label="Zeitraum hinzufügen"
                icon="add"
                variant="secondary"
                onPress={openNewPeriod}
                style={{ marginTop: space.sm }}
              />
            ) : null}
          </Section>
        </>
      )}

      <SeriesEditorSheet
        state={editor}
        names={names}
        series={data.series}
        canEdit={isStaff}
        onClose={() => setEditor(null)}
        onSaved={() => {
          setEditor(null);
          void load(true);
        }}
      />

      <OptionSheet<number>
        visible={assignName !== null}
        title={assignName ? `„${assignName.summary}“ zuordnen` : 'Veranstaltung wählen'}
        options={seriesPickerOptions}
        selected={null}
        onSelect={assignNameToSeries}
        onClose={() => setAssignName(null)}
        emptyText="Keine Veranstaltungen vorhanden."
      />

      <PageModal
        visible={periodEditor !== null}
        title={periodEditor?.id ? 'Vorlesungsfreie Zeit' : 'Neuer Zeitraum'}
        onClose={() => {
          if (!periodBusy) setPeriodEditor(null);
        }}
        closeLabel="Abbrechen"
        footer={
          isStaff && periodEditor ? (
            <View style={{ gap: space.xs }}>
              <Button
                label="Speichern"
                loading={periodBusy}
                disabled={periodBusy}
                onPress={() => void savePeriod()}
              />
              {periodEditor.id !== null ? (
                <Button
                  label="Löschen"
                  variant="destructive"
                  disabled={periodBusy}
                  onPress={() => void deletePeriod()}
                />
              ) : null}
            </View>
          ) : undefined
        }
      >
        {periodEditor ? (
          <View style={{ gap: space.md }}>
            {periodError ? <Banner tone="danger" title="Fehler" message={periodError} /> : null}
            <TextField
              label="Bezeichnung"
              value={periodEditor.label}
              editable={isStaff && !periodBusy}
              placeholder="z. B. Weihnachtsferien"
              onChangeText={(label) => setPeriodEditor((prev) => (prev ? { ...prev, label } : prev))}
            />
            <DateField
              label="Von (einschließlich)"
              value={periodEditor.startDate}
              disabled={!isStaff || periodBusy}
              allowEmpty={false}
              onChange={(startDate) => setPeriodEditor((prev) => (prev ? { ...prev, startDate } : prev))}
            />
            <DateField
              label="Bis (einschließlich)"
              value={periodEditor.endDate}
              disabled={!isStaff || periodBusy}
              allowEmpty={false}
              onChange={(endDate) => setPeriodEditor((prev) => (prev ? { ...prev, endDate } : prev))}
            />
          </View>
        ) : null}
      </PageModal>

      {previewModal}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  wrap: { flexWrap: 'wrap' },
  spaceBetween: { justifyContent: 'space-between' },
  seriesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
  },
  slotChip: {
    paddingVertical: 3,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
});
