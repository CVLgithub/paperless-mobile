/** Server presets of the login and settings screens. */
export interface ServerPreset {
  id: 'prod' | 'release' | 'dev';
  label: string;
  description: string;
  url: string;
}

export const DEFAULT_SERVER_URL = 'https://paperless.pi';

export const SERVER_PRESETS: readonly ServerPreset[] = [
  { id: 'prod', label: 'Produktiv', description: 'paperless.pi', url: 'https://paperless.pi' },
  { id: 'release', label: 'Redesign Release', description: 'paperless-r.pi', url: 'https://paperless-r.pi' },
  { id: 'dev', label: 'Dev', description: 'Lifebook :8091', url: 'http://100.120.88.96:8091' },
];

/**
 * Normalises user input to a base URL without trailing slash: adds `https://`
 * when no scheme is given, drops a trailing `/api` and slashes. `null` if the
 * input is no usable http(s) URL.
 */
export function normalizeServerUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;
  if (!/^https?:\/\//i.test(value)) return null;
  value = value.replace(/\/+$/, '').replace(/\/api$/i, '').replace(/\/+$/, '');
  const match = /^(https?):\/\/([^/?#\s]+)(\/[^?#\s]*)?$/i.exec(value);
  if (!match) return null;
  return `${match[1].toLowerCase()}://${match[2]}${match[3] ?? ''}`;
}

export function presetForUrl(url: string | null | undefined): ServerPreset | null {
  if (!url) return null;
  return SERVER_PRESETS.find((preset) => preset.url === url) ?? null;
}

/** `paperless.pi`, `100.120.88.96:8091` for compact display. */
export function serverHost(url: string): string {
  return url.replace(/^https?:\/\//i, '');
}
