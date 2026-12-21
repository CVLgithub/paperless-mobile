import React, { useState } from 'react';
import { Alert, Switch } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import {
  ConfirmModal,
  GlassCircleButton,
  InsetList,
  ListRow,
  ScreenContainer,
  Section,
  SegmentedControl,
  type SegmentedOption,
} from '../components';
import { presetForUrl, serverHost } from '../lib/serverPresets';
import { useAuth } from '../state/AuthContext';
import { useTheme, type ThemeModePreference } from '../theme';

const THEME_OPTIONS: readonly SegmentedOption<ThemeModePreference>[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
];

function studiumStatusLabel(status: 'unknown' | 'outdated' | 'ok', level: number | null): string {
  if (status === 'ok') return `Aktuell (Level ${level ?? '?'})`;
  if (status === 'outdated') return `Veraltet (Level ${level ?? 1})`;
  return 'Unbekannt';
}

/** Einstellungen: server and account, appearance, haptics, sign out. */
export function SettingsScreen() {
  const { colors, preference, setPreference, hapticsEnabled, setHapticsEnabled } = useTheme();
  const { session, uiSettings, studiumApiState, logout } = useAuth();
  const [confirmLogout, setConfirmLogout] = useState(false);

  const preset = presetForUrl(session?.serverUrl);
  const user = uiSettings?.user;
  const fullName = [user?.first_name, user?.last_name].filter(Boolean).join(' ');
  const version = Constants.expoConfig?.version ?? '–';

  return (
    <ScreenContainer
      header={{
        title: 'Einstellungen',
        leading: (
          <GlassCircleButton
            icon="chevronLeft"
            accessibilityLabel="Zurück"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
        ),
      }}
    >
      <Section title="Server" footer="Um den Server zu wechseln, meldest du dich ab und wählst bei der Anmeldung einen anderen.">
        <InsetList>
          <ListRow title="Server" icon="server" value={preset?.label ?? 'Eigene Adresse'} />
          <ListRow title="Adresse" icon="globe" value={session ? serverHost(session.serverUrl) : '–'} numberOfLines={1} />
          <ListRow
            title="Studium-API"
            icon="studium"
            value={studiumStatusLabel(studiumApiState.status, studiumApiState.apiLevel)}
            valueColor={studiumApiState.status === 'outdated' ? 'warn' : 'textSecondary'}
            isLast
          />
        </InsetList>
      </Section>

      <Section title="Konto">
        <InsetList>
          <ListRow title="Benutzer" icon="user" value={session?.username ?? '–'} subtitle={fullName || undefined} />
          <ListRow
            title="Abmelden"
            icon="logout"
            destructive
            isLast
            onPress={() => setConfirmLogout(true)}
          />
        </InsetList>
      </Section>

      <Section title="Darstellung">
        <SegmentedControl options={THEME_OPTIONS} value={preference} onChange={setPreference} />
      </Section>

      <Section footer={`Paperless ${version}`}>
        <InsetList>
          <ListRow
            title="Haptisches Feedback"
            icon="hint"
            isLast
            accessory={
              <Switch
                value={hapticsEnabled}
                onValueChange={setHapticsEnabled}
                trackColor={{ true: colors.success, false: colors.subtle }}
                accessibilityLabel="Haptisches Feedback"
              />
            }
          />
        </InsetList>
      </Section>

      <ConfirmModal
        visible={confirmLogout}
        title="Abmelden?"
        message="Das Token wird von diesem Gerät gelöscht. Hochgeladene Dokumente bleiben auf dem Server."
        confirmLabel="Abmelden"
        destructive
        onCancel={() => setConfirmLogout(false)}
        onConfirm={async () => {
          try {
            await logout();
          } catch (error) {
            Alert.alert('Abmelden fehlgeschlagen', error instanceof Error ? error.message : String(error));
          } finally {
            setConfirmLogout(false);
          }
        }}
      />
    </ScreenContainer>
  );
}
