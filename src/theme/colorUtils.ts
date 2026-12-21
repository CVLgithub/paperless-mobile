/**
 * Pure colour helpers. They live in `src/theme/` so that hex arithmetic and
 * rgba strings stay legal under the ESLint colour rule; everything else in the
 * app gets its colours from here or from `tokens.ts`.
 */
import type { StudiumEventStatus } from '../studium/types';
import { colors, MODULE_COLOR_PALETTE, type ColorTokens } from './tokens';

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const FALLBACK: Rgba = { r: 107, g: 114, b: 128, a: 1 };

/** Parses `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` (case insensitive), `null` if invalid. */
export function parseHex(hex: string | null | undefined): Rgba | null {
  const raw = (hex ?? '').trim().replace(/^#/, '');
  if (!/^[0-9a-f]+$/i.test(raw)) return null;
  let full: string;
  if (raw.length === 3 || raw.length === 4) {
    full = raw
      .split('')
      .map((c) => c + c)
      .join('');
  } else if (raw.length === 6 || raw.length === 8) {
    full = raw;
  } else {
    return null;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const a = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}

function toHexByte(value: number): string {
  const clamped = Math.max(0, Math.min(255, Math.round(value)));
  return clamped.toString(16).padStart(2, '0');
}

export function rgbToHex({ r, g, b }: Pick<Rgba, 'r' | 'g' | 'b'>): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

/** True for a usable hex colour (what `series.color` may contain). */
export function isHexColor(value: string | null | undefined): boolean {
  return parseHex(value) !== null;
}

/**
 * Mixes `overlay` into `base` like CSS `color-mix(in srgb, overlay ratio, base)`.
 * `ratio` 0 = base, 1 = overlay. Invalid input falls back to the other colour.
 */
export function mixHex(base: string, overlay: string, ratio: number): string {
  const a = parseHex(base);
  const b = parseHex(overlay);
  if (!a && !b) return rgbToHex(FALLBACK);
  if (!a) return rgbToHex(b!);
  if (!b) return rgbToHex(a);
  const t = Math.max(0, Math.min(1, ratio));
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

/** `#0671e3`, 0.14 -> `rgba(6, 113, 227, 0.14)`. */
export function hexWithAlpha(hex: string, alpha: number): string {
  const c = parseHex(hex) ?? FALLBACK;
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 1000) / 1000;
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${a})`;
}

/** WCAG relative luminance (0..1). */
export function relativeLuminance(hex: string): number {
  const c = parseHex(hex) ?? FALLBACK;
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const DARK_TEXT = colors.light.text;
const LIGHT_TEXT = colors.light.onAccent;

/** Readable foreground (near black or white) for text on `hex`. */
export function contrastTextForBg(hex: string): string {
  return contrastRatio(hex, LIGHT_TEXT) >= contrastRatio(hex, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

/** Stable colour of a correspondent (module), same rule as the web sidebar dots. */
export function correspondentColor(id: number | null | undefined): string {
  if (id === null || id === undefined || !Number.isFinite(id)) return colors.light.neutralSeries;
  return MODULE_COLOR_PALETTE[Math.abs(Math.trunc(id)) % MODULE_COLOR_PALETTE.length];
}

/** Colour for a tag chip: the tag's own colour or the neutral pill. */
export function tagChipColors(
  tagColor: string | null | undefined,
  palette: ColorTokens,
): { background: string; text: string; border: string } {
  if (!isHexColor(tagColor)) {
    return { background: palette.pill, text: palette.text, border: palette.transparent };
  }
  const hex = rgbToHex(parseHex(tagColor)!);
  return { background: hex, text: contrastTextForBg(hex), border: hexWithAlpha(hex, 0.35) };
}

export interface StudiumTileColors {
  background: string;
  border: string;
  /** the 3 px left stripe */
  stripe: string;
  text: string;
  textSecondary: string;
  opacity: number;
  dashed: boolean;
  strikeThrough: boolean;
  italic: boolean;
}

/**
 * Colours of a calendar tile, ported from `.studium-tile` in
 * `studium-calendar.component.scss` (color-mix percentages kept):
 * background = 17 % series colour on surface, border = 35 % alpha, stripe =
 * series colour; `gap` gets the amber border; `done`/`optional` are calm (7 %,
 * stripe 45 %); events without a series (`seriesColor` null) are dashed and
 * transparent; cancelled ones are faded and struck through.
 */
export function studiumTileColors(
  seriesColor: string | null,
  isDark: boolean,
  status: StudiumEventStatus,
): StudiumTileColors {
  const palette = isDark ? colors.dark : colors.light;
  const surface = palette.surface;
  if (!seriesColor || !isHexColor(seriesColor)) {
    return {
      background: palette.transparent,
      border: palette.borderStrong,
      stripe: palette.borderStrong,
      text: palette.textSecondary,
      textSecondary: palette.textTertiary,
      opacity: status === 'cancelled' ? 0.6 : 0.65,
      dashed: true,
      strikeThrough: status === 'cancelled',
      italic: true,
    };
  }
  const base: StudiumTileColors = {
    background: mixHex(surface, seriesColor, 0.17),
    border: hexWithAlpha(seriesColor, 0.35),
    stripe: rgbToHex(parseHex(seriesColor)!),
    text: palette.text,
    textSecondary: palette.textSecondary,
    opacity: 1,
    dashed: false,
    strikeThrough: false,
    italic: false,
  };
  switch (status) {
    case 'gap':
      return { ...base, border: palette.warnBorder };
    case 'done':
    case 'optional':
      return {
        ...base,
        background: mixHex(surface, seriesColor, 0.07),
        stripe: mixHex(surface, seriesColor, 0.45),
        text: palette.textSecondary,
        textSecondary: palette.textTertiary,
      };
    case 'cancelled':
      return { ...base, opacity: 0.6, strikeThrough: true };
    default:
      return base;
  }
}
