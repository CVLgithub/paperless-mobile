/**
 * Session persistence: server URL, username and API token in the iOS
 * keychain (`expo-secure-store`). The password is never stored.
 */
import * as SecureStore from 'expo-secure-store';

const KEY = 'paperless.session.v1';
const LAST_SERVER_KEY = 'paperless.lastServer.v1';

export interface StoredSession {
  serverUrl: string;
  username: string;
  token: string;
  /** ISO date time of the login */
  createdAt: string;
}

function isSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.serverUrl === 'string' && typeof v.username === 'string' && typeof v.token === 'string' && v.token.length > 0;
}

export async function loadSession(): Promise<StoredSession | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveSession(session: StoredSession): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(session));
  await SecureStore.setItemAsync(
    LAST_SERVER_KEY,
    JSON.stringify({ serverUrl: session.serverUrl, username: session.username }),
  );
}

export async function clearSession(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // nothing stored
  }
}

/** Server and username of the last login (prefills the login form after logout). */
export async function loadLastServer(): Promise<{ serverUrl: string; username: string } | null> {
  try {
    const raw = await SecureStore.getItemAsync(LAST_SERVER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { serverUrl?: unknown; username?: unknown };
    if (typeof parsed.serverUrl !== 'string') return null;
    return { serverUrl: parsed.serverUrl, username: typeof parsed.username === 'string' ? parsed.username : '' };
  } catch {
    return null;
  }
}
