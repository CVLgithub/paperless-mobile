import React, { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { LoginError } from '../api/paperless';
import { Banner, Button, GlassPill, GlassSurface, Icon, Text, TextField } from '../components';
import { notifyError, notifySuccess, selection } from '../lib/haptics';
import {
  DEFAULT_SERVER_URL,
  SERVER_PRESETS,
  normalizeServerUrl,
  presetForUrl,
  serverHost,
  type ServerPreset,
} from '../lib/serverPresets';
import { useAuth } from '../state/AuthContext';
import { useTheme } from '../theme';

type ServerChoice = ServerPreset['id'] | 'custom';

function configuredDefaultUrl(): string {
  const extra = Constants.expoConfig?.extra as { defaultServerUrl?: unknown } | undefined;
  const value = typeof extra?.defaultServerUrl === 'string' ? normalizeServerUrl(extra.defaultServerUrl) : null;
  return value ?? DEFAULT_SERVER_URL;
}

function initialServer(lastUrl: string | undefined): { choice: ServerChoice; customUrl: string } {
  const url = lastUrl ?? configuredDefaultUrl();
  const preset = presetForUrl(url);
  return preset ? { choice: preset.id, customUrl: '' } : { choice: 'custom', customUrl: url };
}

interface Notice {
  tone: 'info' | 'danger';
  title: string;
  message?: string;
}

/**
 * Anmeldung: server preset or own address, username and password
 * (`POST /api/token/`); asks for the TOTP code when the account has MFA.
 */
export function LoginScreen() {
  const { colors, space, radius, layout, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { login, lastServer, sessionExpired } = useAuth();

  const [initial] = useState(() => initialServer(lastServer?.serverUrl));
  const [choice, setChoice] = useState<ServerChoice>(initial.choice);
  const [customUrl, setCustomUrl] = useState(initial.customUrl);
  const [username, setUsername] = useState(lastServer?.username ?? '');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(
    sessionExpired ? { tone: 'info', title: 'Sitzung abgelaufen', message: 'Bitte melde dich erneut an.' } : null,
  );
  const [fieldError, setFieldError] = useState<'server' | 'username' | 'password' | 'code' | null>(null);

  const passwordRef = useRef<TextInputInstance>(null);
  const codeRef = useRef<TextInputInstance>(null);

  const serverUrl = useMemo(() => {
    if (choice === 'custom') return normalizeServerUrl(customUrl);
    return SERVER_PRESETS.find((preset) => preset.id === choice)?.url ?? null;
  }, [choice, customUrl]);

  const selectServer = (next: ServerChoice) => {
    if (next === choice) return;
    selection();
    setChoice(next);
    setNeedsCode(false);
    setCode('');
    setNotice(null);
    setFieldError(null);
  };

  const fail = (field: typeof fieldError, title: string, message?: string) => {
    notifyError();
    setFieldError(field);
    setNotice({ tone: 'danger', title, message });
  };

  const submit = async () => {
    if (busy) return;
    if (!serverUrl) {
      fail('server', 'Ungültige Serveradresse', 'Bitte gib eine Adresse wie paperless.pi oder http://192.168.1.10:8000 ein.');
      return;
    }
    if (!username.trim()) {
      fail('username', 'Benutzername fehlt');
      return;
    }
    if (!password) {
      fail('password', 'Passwort fehlt');
      return;
    }
    if (needsCode && !/^\d{6,8}$/.test(code.trim())) {
      fail('code', 'Code fehlt', 'Bitte gib den sechsstelligen Code aus deiner Authenticator-App ein.');
      return;
    }

    setBusy(true);
    setFieldError(null);
    setNotice(null);
    try {
      await login(serverUrl, username.trim(), password, needsCode ? code.trim() : undefined);
      notifySuccess();
      // Stack.Protected swaps the login route for the tabs.
    } catch (error) {
      if (error instanceof LoginError) {
        if (error.kind === 'mfa_required') {
          setNeedsCode(true);
          setNotice({ tone: 'info', title: 'Bestätigungscode erforderlich', message: error.message });
          setTimeout(() => codeRef.current?.focus(), 250);
        } else if (error.kind === 'mfa_invalid') {
          setCode('');
          fail('code', 'Code ungültig', error.message);
        } else if (error.kind === 'credentials') {
          setPassword('');
          fail('password', 'Anmeldung fehlgeschlagen', error.message);
        } else {
          fail(error.kind === 'not_paperless' ? 'server' : null, 'Keine Verbindung', error.message);
        }
      } else {
        fail(null, 'Anmeldung fehlgeschlagen', error instanceof Error ? error.message : String(error));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.canvas }]}>
      <LinearGradient
        pointerEvents="none"
        colors={[colors.accentSoft, colors.canvas]}
        locations={[0, 0.55]}
        style={StyleSheet.absoluteFill}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.md },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <View style={[styles.column, { maxWidth: layout.formMaxWidth, gap: space.lg }]}>
            <View style={[styles.brand, { gap: space.xs }]}>
              <View
                style={[
                  styles.mark,
                  shadows.floating,
                  { width: layout.brandMark, height: layout.brandMark, borderRadius: radius.lg, backgroundColor: colors.accent },
                ]}
              >
                <Icon name="document" filled size={30} color="onAccent" />
              </View>
              <Text variant="largeTitle" align="center" accessibilityRole="header">
                Paperless
              </Text>
              <Text variant="subheadline" color="textSecondary" align="center">
                Melde dich mit deinem Paperless-Konto an.
              </Text>
            </View>

            {notice ? <Banner tone={notice.tone} title={notice.title} message={notice.message} onDismiss={() => setNotice(null)} /> : null}

            <GlassSurface radius={radius.sheet} style={{ padding: space.md + 4, gap: space.md }}>
              <View style={{ gap: space.xs }}>
                <Text variant="footnote" color="textSecondary" weight="600">
                  Server
                </Text>
                <View style={[styles.pills, { gap: space.xs }]}>
                  {SERVER_PRESETS.map((preset) => (
                    <GlassPill
                      key={preset.id}
                      label={preset.label}
                      selected={choice === preset.id}
                      onPress={() => selectServer(preset.id)}
                      accessibilityLabel={`${preset.label}, ${preset.description}`}
                    />
                  ))}
                  <GlassPill
                    label="Eigene"
                    icon="edit"
                    selected={choice === 'custom'}
                    onPress={() => selectServer('custom')}
                    accessibilityLabel="Eigene Serveradresse"
                  />
                </View>
                {choice === 'custom' ? (
                  <TextField
                    icon="globe"
                    value={customUrl}
                    onChangeText={(value) => {
                      setCustomUrl(value);
                      if (fieldError === 'server') setFieldError(null);
                    }}
                    placeholder="https://paperless.example"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    textContentType="URL"
                    returnKeyType="next"
                    error={fieldError === 'server'}
                    accessibilityLabel="Serveradresse"
                  />
                ) : (
                  <Text variant="footnote" color="textTertiary">
                    {serverUrl ? serverHost(serverUrl) : ''}
                  </Text>
                )}
              </View>

              <TextField
                label="Benutzername"
                testID="login-username"
                icon="user"
                value={username}
                onChangeText={(value) => {
                  setUsername(value);
                  if (needsCode) setNeedsCode(false);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
                error={fieldError === 'username'}
              />
              <TextField
                ref={passwordRef}
                label="Passwort"
                testID="login-password"
                icon="lock"
                secure
                value={password}
                onChangeText={setPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                returnKeyType={needsCode ? 'next' : 'go'}
                onSubmitEditing={() => (needsCode ? codeRef.current?.focus() : void submit())}
                error={fieldError === 'password'}
              />
              {needsCode ? (
                <TextField
                  ref={codeRef}
                  label="Bestätigungscode"
                  icon="shield"
                  value={code}
                  onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="123456"
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  returnKeyType="go"
                  onSubmitEditing={() => void submit()}
                  error={fieldError === 'code'}
                  hint="Aus deiner Authenticator-App"
                />
              ) : null}

              <Button
                label="Anmelden"
                icon="key"
                size="large"
                fullWidth
                loading={busy}
                disabled={busy}
                onPress={() => void submit()}
              />
            </GlassSurface>

            <Text variant="caption1" color="textTertiary" align="center">
              Das Passwort wird nicht gespeichert. Die App merkt sich nur das Zugriffstoken im Schlüsselbund.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  column: { width: '100%' },
  brand: { alignItems: 'center' },
  mark: { alignItems: 'center', justifyContent: 'center' },
  pills: { flexDirection: 'row', flexWrap: 'wrap' },
});
