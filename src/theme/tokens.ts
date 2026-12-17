/**
 * Single source of truth for all visual tokens of the Paperless app.
 *
 * Colours are a faithful port of the Paperless Redesign web theme
 * (`paperless-ngx/src-ui/src/redesign-theme.scss`, the `--rd-*` custom
 * properties, light + dark). No hex or rgba literal may appear anywhere outside
 * `src/theme/` (enforced by eslint.config.js).
 *
 * This module must stay free of runtime imports (no `react-native`): the pure
 * logic modules and their `node --test` suites import it.
 */
import type { TextStyle } from 'react-native';

export type ResolvedThemeMode = 'light' | 'dark';
export type ThemeModePreference = 'system' | 'light' | 'dark';

export interface ColorTokens {
  // --- surfaces (--rd-bg-*) ---------------------------------------------------
  /** page background (`--rd-bg-canvas`) */
  canvas: string;
  /** grouped background behind inset lists (sidebar tone) */
  grouped: string;
  /** cards, list rows, inputs (`--rd-bg-surface`) */
  surface: string;
  surfaceHover: string;
  /** subtle fills, placeholders (`--rd-bg-surface-subtle`) */
  subtle: string;
  /** neutral pill / chip (`--rd-bg-pill`) */
  pill: string;
  pillHover: string;
  /** selected pill (`--rd-bg-pill-active`) */
  pillActive: string;
  pillActiveText: string;
  segmented: string;
  segmentedActive: string;
  /** viewer canvas around a document page */
  viewerCanvas: string;
  /** translucent glass tints (blur fallback) */
  glass: string;
  glassStrong: string;
  glassBar: string;
  /** opaque replacement for glass (Android, Reduce Transparency) */
  glassSolid: string;
  glassSolidBorder: string;
  /** dimmed layer behind modals (`--rd-bg-backdrop`) */
  scrim: string;
  /** sheet background without native Liquid Glass */
  sheetBase: string;

  // --- borders (--rd-border-*) ------------------------------------------------
  borderSubtle: string;
  borderMedium: string;
  borderStrong: string;
  borderGlass: string;
  separator: string;

  // --- text (--rd-text-*) -----------------------------------------------------
  text: string;
  textSecondary: string;
  textTertiary: string;

  // --- accent & status --------------------------------------------------------
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentRing: string;
  /** foreground on accent / danger / success fills */
  onAccent: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  success: string;
  successSoft: string;
  warn: string;
  warnSoft: string;
  warnBorder: string;
  /** native tab badge */
  badge: string;

  // --- document visuals ---------------------------------------------------------
  /** page count badge on thumbnails (`--rd-page-badge-*`) */
  pageBadge: string;
  pageBadgeText: string;
  /** the paper sheet itself: always white, also in dark mode */
  paper: string;
  paperBorder: string;
  /** glyph colour of the thumbnail placeholder */
  paperGlyph: string;
  /** search hits on a PDF page (pages stay white, so both modes share it) */
  findHighlight: string;
  /** the selected search hit */
  findHighlightActive: string;

  // --- misc ---------------------------------------------------------------------
  shadow: string;
  transparent: string;
  /** colour of events without a series (Studium) */
  neutralSeries: string;
  toastSuccessBg: string;
  toastErrorBg: string;
}

export type ColorTokenKey = keyof ColorTokens;

export const colors: Record<ResolvedThemeMode, ColorTokens> = {
  light: {
    canvas: '#fefefe',
    grouped: '#f2f2f5',
    surface: '#ffffff',
    surfaceHover: '#f6f6f9',
    subtle: '#ebebf0',
    pill: '#ededf1',
    pillHover: '#e2e2e8',
    pillActive: '#1c1c1e',
    pillActiveText: '#ffffff',
    segmented: '#e9e9ee',
    segmentedActive: '#ffffff',
    viewerCanvas: '#edeef1',
    glass: 'rgba(255, 255, 255, 0.78)',
    glassStrong: 'rgba(252, 252, 254, 0.9)',
    glassBar: 'rgba(250, 250, 253, 0.88)',
    glassSolid: '#f4f4f7',
    glassSolidBorder: 'rgba(17, 17, 20, 0.14)',
    scrim: 'rgba(20, 22, 28, 0.24)',
    sheetBase: '#f4f4f7',

    borderSubtle: 'rgba(17, 17, 20, 0.08)',
    borderMedium: 'rgba(17, 17, 20, 0.14)',
    borderStrong: 'rgba(17, 17, 20, 0.22)',
    borderGlass: 'rgba(255, 255, 255, 0.78)',
    separator: 'rgba(17, 17, 20, 0.1)',

    text: '#1c1c1e',
    textSecondary: '#68686e',
    textTertiary: '#8e8e95',

    accent: '#0671e3',
    accentHover: '#0560c4',
    accentSoft: 'rgba(6, 113, 227, 0.14)',
    accentRing: 'rgba(6, 113, 227, 0.3)',
    onAccent: '#ffffff',
    danger: '#d93025',
    dangerSoft: 'rgba(217, 48, 37, 0.1)',
    dangerBorder: 'rgba(217, 48, 37, 0.22)',
    success: '#16a34a',
    successSoft: 'rgba(22, 163, 74, 0.12)',
    warn: '#d97706',
    warnSoft: 'rgba(245, 158, 11, 0.16)',
    warnBorder: 'rgba(245, 158, 11, 0.7)',
    badge: '#d93025',

    pageBadge: 'rgba(28, 28, 32, 0.8)',
    pageBadgeText: '#ffffff',
    paper: '#ffffff',
    paperBorder: 'rgba(17, 17, 20, 0.08)',
    paperGlyph: '#c7c7cf',
    findHighlight: 'rgba(255, 204, 0, 0.4)',
    findHighlightActive: 'rgba(255, 149, 0, 0.7)',

    shadow: '#000000',
    transparent: 'transparent',
    neutralSeries: '#6b7280',
    toastSuccessBg: 'rgba(240, 253, 244, 0.94)',
    toastErrorBg: 'rgba(254, 242, 242, 0.95)',
  },
  dark: {
    canvas: '#151517',
    grouped: '#151517',
    surface: '#26262b',
    surfaceHover: '#2f2f35',
    subtle: '#313137',
    pill: '#2a2a2f',
    pillHover: '#35353c',
    pillActive: '#f5f5f7',
    pillActiveText: '#151517',
    segmented: '#28282d',
    segmentedActive: '#3a3a41',
    viewerCanvas: '#0d0d0f',
    glass: 'rgba(38, 38, 43, 0.78)',
    glassStrong: 'rgba(38, 38, 43, 0.92)',
    glassBar: 'rgba(34, 34, 39, 0.9)',
    glassSolid: '#222226',
    glassSolidBorder: 'rgba(255, 255, 255, 0.14)',
    scrim: 'rgba(0, 0, 0, 0.56)',
    sheetBase: '#222226',

    borderSubtle: 'rgba(255, 255, 255, 0.08)',
    borderMedium: 'rgba(255, 255, 255, 0.14)',
    borderStrong: 'rgba(255, 255, 255, 0.22)',
    borderGlass: 'rgba(255, 255, 255, 0.11)',
    separator: 'rgba(255, 255, 255, 0.1)',

    text: '#f5f5f7',
    textSecondary: '#a1a1a8',
    textTertiary: '#75757d',

    accent: '#1076eb',
    accentHover: '#2d8af5',
    accentSoft: 'rgba(16, 118, 235, 0.24)',
    accentRing: 'rgba(16, 118, 235, 0.42)',
    onAccent: '#ffffff',
    danger: '#ff5a5f',
    dangerSoft: 'rgba(255, 90, 95, 0.14)',
    dangerBorder: 'rgba(255, 90, 95, 0.28)',
    success: '#22c55e',
    successSoft: 'rgba(34, 197, 94, 0.16)',
    warn: '#fbbf24',
    warnSoft: 'rgba(251, 191, 36, 0.16)',
    warnBorder: 'rgba(251, 191, 36, 0.6)',
    badge: '#ff5a5f',

    pageBadge: 'rgba(16, 16, 20, 0.85)',
    pageBadgeText: '#f5f5f7',
    paper: '#ffffff',
    paperBorder: 'rgba(255, 255, 255, 0.14)',
    paperGlyph: '#c7c7cf',
    findHighlight: 'rgba(255, 204, 0, 0.4)',
    findHighlightActive: 'rgba(255, 149, 0, 0.7)',

    shadow: '#000000',
    transparent: 'transparent',
    neutralSeries: '#6b7280',
    toastSuccessBg: 'rgba(22, 52, 34, 0.94)',
    toastErrorBg: 'rgba(66, 26, 30, 0.95)',
  },
};

/** Same palette (and index rule) as the web sidebar's correspondent dots. */
export const MODULE_COLOR_PALETTE: readonly string[] = [
  '#c92a2a',
  '#7c5a3c',
  '#1b7f4b',
  '#1c4e80',
  '#5c6670',
  '#7048e8',
  '#d9480f',
  '#0b7285',
];

/** Brand colour of the app icon and splash. */
export const BRAND_ACCENT = '#0671e3';

// ---------------------------------------------------------------------------
// Typography (iOS text styles; the web uses 13.5 px body, phones need 17 pt)
// ---------------------------------------------------------------------------

export type TypographyVariant =
  | 'largeTitle'
  | 'title1'
  | 'title2'
  | 'title3'
  | 'headline'
  | 'body'
  | 'callout'
  | 'subheadline'
  | 'footnote'
  | 'caption1'
  | 'caption2'
  | 'mono';

export const typography: Record<TypographyVariant, TextStyle> = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: 0.37 },
  title1: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: 0.36 },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: 0.35 },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: '600', letterSpacing: 0.38 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.41 },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400', letterSpacing: -0.41 },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: '400', letterSpacing: -0.32 },
  subheadline: { fontSize: 15, lineHeight: 20, fontWeight: '400', letterSpacing: -0.24 },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400', letterSpacing: -0.08 },
  caption1: { fontSize: 12, lineHeight: 16, fontWeight: '400', letterSpacing: 0 },
  caption2: { fontSize: 11, lineHeight: 13, fontWeight: '400', letterSpacing: 0.07 },
  mono: { fontSize: 13, lineHeight: 18, fontWeight: '400', fontFamily: 'Menlo' },
};

// ---------------------------------------------------------------------------
// Spacing, radii, layout, motion
// ---------------------------------------------------------------------------

export const space = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  /** minimum touch target */
  hit: 44,
} as const;

/** `--rd-radius-*` plus phone specific radii. */
export const radius = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  card: 18,
  sheet: 28,
  pill: 9999,
} as const;

export const layout = {
  gutter: 16,
  gutterTablet: 24,
  tabletBreakpoint: 768,
  maxContentWidth: 760,
  sectionGap: 24,
  rowMinHeight: 48,
  textStackGap: 2,
  iconGlyph: 20,
  listIconBadge: 30,
  listIconBadgeRadius: 8,
  listIconGlyph: 17,
  chevronIcon: 13,
  toastMaxWidth: 520,
  glassBlurIntensity: 60,
  /** A4 portrait: height / width */
  paperAspect: 1.414,
  thumbnailSmall: 44,
  accessoryHeight: 48,
  /** text input height (login, forms) */
  fieldHeight: 48,
  /** max width of centred forms (login) */
  formMaxWidth: 440,
  /** app glyph on the login screen */
  brandMark: 64,
} as const;

export const motion = {
  fast: 180,
  normal: 260,
  slow: 360,
  pressInMs: 100,
  pressScale: 0.97,
  pressOpacity: 0.7,
  disabledOpacity: 0.4,
  releaseSpring: { damping: 18, stiffness: 320, mass: 0.6 },
} as const;

export interface ShadowStyle {
  shadowColor: string;
  shadowOpacity: number;
  shadowRadius: number;
  shadowOffset: { width: number; height: number };
  elevation: number;
}

/** `--rd-shadow-card`, `--rd-shadow-floating`, `--rd-shadow-paper` as RN shadows. */
export const shadows: Record<ResolvedThemeMode, Record<'card' | 'floating' | 'paper', ShadowStyle>> = {
  light: {
    card: { shadowColor: '#000000', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
    floating: { shadowColor: '#000000', shadowOpacity: 0.13, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
    paper: { shadowColor: '#000000', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  },
  dark: {
    card: { shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
    floating: { shadowColor: '#000000', shadowOpacity: 0.58, shadowRadius: 26, shadowOffset: { width: 0, height: 12 }, elevation: 8 },
    paper: { shadowColor: '#000000', shadowOpacity: 0.55, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 4 },
  },
};
