import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiClient, type ApiSession } from '../api/client';
import { createPaperlessApi, obtainToken, type PaperlessApi } from '../api/paperless';
import { createStudiumApi, STUDIUM_API_UNKNOWN, type StudiumApi, type StudiumApiState } from '../api/studium';
import type { UiSettings } from '../api/types';
import { clearSession, loadLastServer, loadSession, saveSession, type StoredSession } from '../lib/authStorage';
import { clearPreviewCache } from '../lib/fileCache';
import { appResponseCache, cacheScopeKey } from '../lib/responseCache';
import { appStudiumBadgeCache } from '../lib/studiumBadgeCache';
import { resetThumbnailPrefetch } from '../lib/thumbnailPrefetch';

appResponseCache.bindStorage(AsyncStorage);

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

export interface ApiBundle {
  client: ApiClient;
  paperless: PaperlessApi;
  studium: StudiumApi;
}

export interface AuthContextValue {
  status: AuthStatus;
  session: StoredSession | null;
  /** Stable cache namespace for the signed-in account (`serverUrl|username`), or `''` when signed out. */
  sessionScope: string;
  /** `GET /api/ui_settings/` of the signed in user */
  uiSettings: UiSettings | null;
  /** last server/user for the login form */
  lastServer: { serverUrl: string; username: string } | null;
  /** set when the server rejected the token (401): login shows a hint */
  sessionExpired: boolean;
  /** `ok` / `outdated` / `unknown` of the Studium API (see src/api/studium.ts) */
  studiumApiState: StudiumApiState;
  api: ApiBundle;
  /** throws `LoginError` (German message, `kind === 'mfa_required'` asks for the TOTP code) */
  login: (serverUrl: string, username: string, password: string, code?: string) => Promise<void>;
  logout: () => Promise<void>;
  reloadUiSettings: () => Promise<void>;
  /** Django permission check, e.g. `can('change', 'document')` */
  can: (action: 'view' | 'add' | 'change' | 'delete', model: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);
/** Split context so `useApi()` consumers (e.g. DocumentThumbnail) never re-render on uiSettings/studiumApiState updates. */
const ApiContext = createContext<ApiBundle | null>(null);
/** Split context for the current account cache scope (`serverUrl|username`). */
const SessionScopeContext = createContext<string>('');

const UI_SETTINGS_CACHE_KEY = 'ui_settings';
const UI_SETTINGS_STALE_MS = 5 * 60_000;

/**
 * Session of the API client. Module level (the app has exactly one
 * AuthProvider): the client reads the token on every request without React
 * state, and a 401 signs out once through `onExpired`.
 */
const sessionStore: { session: ApiSession | null; expiredHandled: boolean; onExpired: () => void } = {
  session: null,
  expiredHandled: false,
  onExpired: () => {},
};

const sharedClient = new ApiClient({
  getSession: () => sessionStore.session,
  onUnauthorized: () => {
    if (sessionStore.expiredHandled || !sessionStore.session) return;
    sessionStore.expiredHandled = true;
    sessionStore.onExpired();
  },
});

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth() außerhalb von <AuthProvider>.');
  return value;
}

/** API functions of the current session (stable per session; isolated from uiSettings/studiumApiState re-renders). */
export function useApi(): ApiBundle {
  const value = useContext(ApiContext);
  if (!value) throw new Error('useApi() außerhalb von <AuthProvider>.');
  return value;
}

/** Stable account cache scope (`serverUrl|username`, or `''` when signed out). */
export function useSessionScope(): string {
  return useContext(SessionScopeContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<StoredSession | null>(null);
  const [uiSettings, setUiSettings] = useState<UiSettings | null>(null);
  const [lastServer, setLastServer] = useState<{ serverUrl: string; username: string } | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [studiumApiState, setStudiumApiState] = useState<StudiumApiState>(STUDIUM_API_UNKNOWN);

  const sessionScope = useMemo(
    () => (status === 'signedIn' && session ? cacheScopeKey(session.serverUrl, session.username) : ''),
    [status, session],
  );
  const sessionScopeRef = useRef(sessionScope);
  useEffect(() => {
    sessionScopeRef.current = sessionScope;
  }, [sessionScope]);

  const client = sharedClient;
  const paperless = useMemo(() => createPaperlessApi(client), [client]);
  // New Studium API (and its level cache) per session: replaced on every
  // sign in / sign out.
  const [studium, setStudium] = useState<StudiumApi>(() => createStudiumApi(sharedClient, setStudiumApiState));
  const api = useMemo<ApiBundle>(() => ({ client, paperless, studium }), [client, paperless, studium]);

  const activate = useCallback((next: ApiSession | null) => {
    sessionStore.session = next;
    sessionStore.expiredHandled = false;
    setStudium(createStudiumApi(sharedClient, setStudiumApiState));
    setStudiumApiState(STUDIUM_API_UNKNOWN);
  }, []);

  const signOut = useCallback(
    async (expired: boolean) => {
      const prevScope = sessionScopeRef.current;
      await clearSession();
      if (prevScope) {
        await appResponseCache.clearScope(prevScope);
        appStudiumBadgeCache.clearScope(prevScope);
      } else {
        appResponseCache.clearMemory();
        appStudiumBadgeCache.clearAll();
      }
      clearPreviewCache();
      resetThumbnailPrefetch(true);
      activate(null);
      setSession(null);
      setUiSettings(null);
      setSessionExpired(expired);
      setLastServer(await loadLastServer());
      setStatus('signedOut');
    },
    [activate],
  );

  useEffect(() => {
    sessionStore.onExpired = () => void signOut(true);
    return () => {
      sessionStore.onExpired = () => {};
    };
  }, [signOut]);

  // Restore the stored session on launch and hydrate its persisted SWR snapshot
  // before rendering the signed-in tabs so cold start renders cached content immediately.
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [stored, last] = await Promise.all([loadSession(), loadLastServer()]);
      if (!mounted) return;
      setLastServer(last);
      if (!stored) {
        setStatus('signedOut');
        return;
      }
      const scope = cacheScopeKey(stored.serverUrl, stored.username);
      await appResponseCache.hydrateScope(scope);
      if (!mounted) return;
      const cachedSettings = appResponseCache.peek<UiSettings>(scope, UI_SETTINGS_CACHE_KEY) ?? null;
      activate({ serverUrl: stored.serverUrl, token: stored.token });
      setSession(stored);
      if (cachedSettings) setUiSettings(cachedSettings);
      setStatus('signedIn');
      try {
        const settings = await appResponseCache.fetch(scope, UI_SETTINGS_CACHE_KEY, () => paperless.uiSettings.get(), {
          staleTimeMs: UI_SETTINGS_STALE_MS,
          tags: ['ui_settings'],
          persist: true,
          force: true,
        });
        if (mounted) setUiSettings(settings);
      } catch {
        // offline or server down; a 401 signs out via onUnauthorized
      }
    })();
    return () => {
      mounted = false;
    };
  }, [paperless, activate]);

  const login = useCallback(
    async (serverUrl: string, username: string, password: string, code?: string) => {
      const base = serverUrl.replace(/\/+$/, '');
      const token = await obtainToken(base, username.trim(), password, code?.trim() || undefined);
      sessionStore.session = { serverUrl: base, token };
      let settings: UiSettings | null = null;
      try {
        settings = await client.get<UiSettings>('/api/ui_settings/', undefined, { skipUnauthorizedHandler: true });
      } catch (error) {
        sessionStore.session = null;
        throw error;
      }
      const stored: StoredSession = {
        serverUrl: base,
        username: settings?.user?.username ?? username.trim(),
        token,
        createdAt: new Date().toISOString(),
      };
      const scope = cacheScopeKey(stored.serverUrl, stored.username);
      await appResponseCache.hydrateScope(scope);
      if (settings) {
        appResponseCache.set(scope, UI_SETTINGS_CACHE_KEY, settings, {
          staleTimeMs: UI_SETTINGS_STALE_MS,
          tags: ['ui_settings'],
          persist: true,
        });
      }
      await saveSession(stored);
      activate({ serverUrl: base, token });
      setSessionExpired(false);
      setUiSettings(settings);
      setSession(stored);
      setLastServer({ serverUrl: base, username: stored.username });
      setStatus('signedIn');
    },
    [client, activate],
  );

  const logout = useCallback(() => signOut(false), [signOut]);

  const reloadUiSettings = useCallback(async () => {
    const scope = sessionScopeRef.current;
    const next = scope
      ? await appResponseCache.fetch(scope, UI_SETTINGS_CACHE_KEY, () => paperless.uiSettings.get(), {
          staleTimeMs: UI_SETTINGS_STALE_MS,
          tags: ['ui_settings'],
          persist: true,
          force: true,
        })
      : await paperless.uiSettings.get();
    setUiSettings(next);
  }, [paperless]);

  const can = useCallback(
    (action: 'view' | 'add' | 'change' | 'delete', model: string) => {
      if (!uiSettings) return true; // unknown yet: let the server decide
      if (uiSettings.user?.is_superuser) return true;
      const codename = `${action}_${model}`;
      return (uiSettings.permissions ?? []).some((perm) => perm === codename || perm.endsWith(`.${codename}`));
    },
    [uiSettings],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      sessionScope,
      uiSettings,
      lastServer,
      sessionExpired,
      studiumApiState,
      api,
      login,
      logout,
      reloadUiSettings,
      can,
    }),
    [status, session, sessionScope, uiSettings, lastServer, sessionExpired, studiumApiState, api, login, logout, reloadUiSettings, can],
  );

  return (
    <ApiContext.Provider value={api}>
      <SessionScopeContext.Provider value={sessionScope}>
        <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
      </SessionScopeContext.Provider>
    </ApiContext.Provider>
  );
}
