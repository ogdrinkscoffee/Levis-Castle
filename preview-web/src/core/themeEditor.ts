import type { BoardPaletteChoice, ColorMode, ThemeFamily } from './themeTriads';

export type GradientStyle = 'none' | 'linear' | 'radial';
export type WallpaperStyle = 'none' | 'gradient' | 'grid' | 'lattice' | 'hatch' | 'dots' | 'linen';

export interface ThemeGradientOverride {
  style: GradientStyle;
  endColor?: string;
  angle?: number; // 0..360 for linear
}

export interface ThemeWallpaperOverride {
  style: WallpaperStyle;
  opacity?: number; // 0..100
}

export interface ThemeBoardOverride {
  light?: string;
  dark?: string;
  frame?: string;
}

export interface ThemePieceOverride {
  whiteFill?: string;
  whiteStroke?: string;
  blackFill?: string;
  blackStroke?: string;
}

export interface ThemeModeOverrides {
  bg?: string;
  surface?: string;
  elevated?: string;
  text?: string;
  accent?: string;
  gradient?: ThemeGradientOverride;
  wallpaper?: ThemeWallpaperOverride;
  board?: ThemeBoardOverride;
  pieces?: ThemePieceOverride;
}

export interface DualModeThemeOverrides {
  dark: ThemeModeOverrides;
  light: ThemeModeOverrides;
}

export interface SavedThemePreset {
  id: string;
  name: string;
  baseFamily: ThemeFamily;
  boardPalette: BoardPaletteChoice;
  overrides: DualModeThemeOverrides;
  updatedAt: number;
}

export const GRADIENT_STYLES: ReadonlyArray<{ id: GradientStyle; label: string }> = [
  { id: 'none', label: 'Solid' },
  { id: 'linear', label: 'Linear' },
  { id: 'radial', label: 'Radial' },
];

export const WALLPAPER_STYLES: ReadonlyArray<{ id: WallpaperStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'gradient', label: 'Gradient' },
  { id: 'grid', label: 'Grid' },
  { id: 'lattice', label: 'Chess Lattice' },
  { id: 'hatch', label: 'Diagonal Hatch' },
  { id: 'dots', label: 'Dot Matrix' },
  { id: 'linen', label: 'Subtle Linen' },
];

export const CURATED_SEED_COLORS: ReadonlyArray<{ label: string; hex: string }> = [
  { label: 'Brass', hex: '#c89b4b' },
  { label: 'Emerald', hex: '#10b981' },
  { label: 'Cyan', hex: '#06b6d4' },
  { label: 'Ocean', hex: '#3b82f6' },
  { label: 'Indigo', hex: '#6366f1' },
  { label: 'Lavender', hex: '#8b5cf6' },
  { label: 'Rose', hex: '#ec4899' },
  { label: 'Crimson', hex: '#e11d48' },
  { label: 'Terracotta', hex: '#ea580c' },
  { label: 'Obsidian', hex: '#1f1f1f' },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_GRADIENTS = new Set<string>(['none', 'linear', 'radial']);
const VALID_WALLPAPERS = new Set<string>(['none', 'gradient', 'grid', 'lattice', 'hatch', 'dots', 'linen']);

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

function sanitizeHex(value: unknown): string | undefined {
  return isValidHexColor(value) ? value.trim().toLowerCase() : undefined;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function emptyDualModeOverrides(): DualModeThemeOverrides {
  return { dark: {}, light: {} };
}

export function sanitizeModeOverrides(raw: unknown): ThemeModeOverrides {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const out: ThemeModeOverrides = {};

  const bg = sanitizeHex(obj.bg);
  const surface = sanitizeHex(obj.surface);
  const elevated = sanitizeHex(obj.elevated);
  const text = sanitizeHex(obj.text);
  const accent = sanitizeHex(obj.accent);
  if (bg) out.bg = bg;
  if (surface) out.surface = surface;
  if (elevated) out.elevated = elevated;
  if (text) out.text = text;
  if (accent) out.accent = accent;

  if (obj.gradient && typeof obj.gradient === 'object') {
    const g = obj.gradient as Record<string, unknown>;
    const style = typeof g.style === 'string' && VALID_GRADIENTS.has(g.style)
      ? (g.style as GradientStyle)
      : 'none';
    const endColor = sanitizeHex(g.endColor);
    const angle = clampNumber(g.angle, 0, 360, 145);
    if (style !== 'none' || endColor) {
      out.gradient = { style, endColor, angle };
    }
  }

  if (obj.wallpaper && typeof obj.wallpaper === 'object') {
    const w = obj.wallpaper as Record<string, unknown>;
    const rawStyle = typeof w.style === 'string' ? w.style : 'none';
    const normalizedStyle = rawStyle === 'grain' ? 'grid' : rawStyle;
    const style = VALID_WALLPAPERS.has(normalizedStyle)
      ? (normalizedStyle as WallpaperStyle)
      : 'none';
    const opacity = clampNumber(w.opacity, 0, 100, 35);
    if (style !== 'none' || opacity !== 35) {
      out.wallpaper = { style, opacity };
    }
  }

  if (obj.board && typeof obj.board === 'object') {
    const b = obj.board as Record<string, unknown>;
    const light = sanitizeHex(b.light);
    const dark = sanitizeHex(b.dark);
    const frame = sanitizeHex(b.frame);
    if (light || dark || frame) {
      out.board = {};
      if (light) out.board.light = light;
      if (dark) out.board.dark = dark;
      if (frame) out.board.frame = frame;
    }
  }

  if (obj.pieces && typeof obj.pieces === 'object') {
    const p = obj.pieces as Record<string, unknown>;
    const whiteFill = sanitizeHex(p.whiteFill);
    const whiteStroke = sanitizeHex(p.whiteStroke);
    const blackFill = sanitizeHex(p.blackFill);
    const blackStroke = sanitizeHex(p.blackStroke);
    if (whiteFill || whiteStroke || blackFill || blackStroke) {
      out.pieces = {};
      if (whiteFill) out.pieces.whiteFill = whiteFill;
      if (whiteStroke) out.pieces.whiteStroke = whiteStroke;
      if (blackFill) out.pieces.blackFill = blackFill;
      if (blackStroke) out.pieces.blackStroke = blackStroke;
    }
  }

  return out;
}

export function sanitizeDualModeOverrides(raw: unknown): DualModeThemeOverrides {
  if (!raw || typeof raw !== 'object') return emptyDualModeOverrides();
  const obj = raw as Record<string, unknown>;
  return {
    dark: sanitizeModeOverrides(obj.dark),
    light: sanitizeModeOverrides(obj.light),
  };
}

export function sanitizeSavedThemePresets(
  raw: unknown,
  sanitizeFamily: (v: unknown) => ThemeFamily,
  sanitizeBoard: (v: unknown) => BoardPaletteChoice
): SavedThemePreset[] {
  if (!Array.isArray(raw)) return [];
  const results: SavedThemePreset[] = [];
  for (const item of raw.slice(0, 32)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim().length > 0 ? obj.id.trim().slice(0, 64) : null;
    const name = typeof obj.name === 'string' && obj.name.trim().length > 0 ? obj.name.trim().slice(0, 48) : null;
    if (!id || !name) continue;
    results.push({
      id,
      name,
      baseFamily: sanitizeFamily(obj.baseFamily),
      boardPalette: sanitizeBoard(obj.boardPalette),
      overrides: sanitizeDualModeOverrides(obj.overrides),
      updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
    });
  }
  return results;
}

export function hasActiveModeOverrides(overrides: ThemeModeOverrides | undefined): boolean {
  if (!overrides) return false;
  if (overrides.bg || overrides.surface || overrides.elevated || overrides.text || overrides.accent) {
    return true;
  }
  if (overrides.gradient && overrides.gradient.style !== 'none') return true;
  if (overrides.wallpaper && overrides.wallpaper.style !== 'none') return true;
  if (overrides.board && (overrides.board.light || overrides.board.dark || overrides.board.frame)) return true;
  if (
    overrides.pieces &&
    (overrides.pieces.whiteFill ||
      overrides.pieces.whiteStroke ||
      overrides.pieces.blackFill ||
      overrides.pieces.blackStroke)
  ) {
    return true;
  }
  return false;
}

export function cloneDualModeOverrides(src: DualModeThemeOverrides): DualModeThemeOverrides {
  return sanitizeDualModeOverrides({
    dark: {
      ...src.dark,
      gradient: src.dark.gradient ? { ...src.dark.gradient } : undefined,
      wallpaper: src.dark.wallpaper ? { ...src.dark.wallpaper } : undefined,
      board: src.dark.board ? { ...src.dark.board } : undefined,
      pieces: src.dark.pieces ? { ...src.dark.pieces } : undefined,
    },
    light: {
      ...src.light,
      gradient: src.light.gradient ? { ...src.light.gradient } : undefined,
      wallpaper: src.light.wallpaper ? { ...src.light.wallpaper } : undefined,
      board: src.light.board ? { ...src.light.board } : undefined,
      pieces: src.light.pieces ? { ...src.light.pieces } : undefined,
    },
  });
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 0, Number.isFinite(b) ? b : 0];
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function computeContrastRatio(fgHex: string, bgHex: string): number {
  if (!isValidHexColor(fgHex) || !isValidHexColor(bgHex)) return 1;
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Picks crisp ink color (#14100d or #ffffff) against a custom accent fill.
 */
export function pickAccessibleInk(bgHex: string): string {
  if (!isValidHexColor(bgHex)) return '#ffffff';
  const darkInkRatio = computeContrastRatio('#14100d', bgHex);
  const lightInkRatio = computeContrastRatio('#ffffff', bgHex);
  return darkInkRatio >= lightInkRatio ? '#14100d' : '#ffffff';
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, s * 100, l * 100];
}

function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toByte = (v: number) =>
    Math.round(Math.max(0, Math.min(255, (v + m) * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

/**
 * Generates a cohesive, WCAG AA contrast-safe theme palette (chrome + board)
 * from a single seed color for the active Dark or Light mode.
 */
export function generatePaletteFromSeedColor(
  seedHex: string,
  mode: ColorMode
): Pick<ThemeModeOverrides, 'bg' | 'surface' | 'elevated' | 'text' | 'accent' | 'board' | 'pieces'> {
  const normalized = isValidHexColor(seedHex) ? seedHex.trim().toLowerCase() : '#c89b4b';
  const [r, g, b] = hexToRgb(normalized);
  const [h, s, l] = rgbToHsl(r, g, b);
  const isNeutral = s < 10;

  if (mode === 'dark') {
    const isUltraDark = isNeutral && l < 18;
    const bgS = isNeutral ? 0 : Math.min(34, Math.max(8, s * 0.34));
    const bg = isUltraDark ? '#000000' : hslToHex(h, bgS, 7.5);
    const surface = isUltraDark ? '#0a0a0a' : hslToHex(h, bgS * 0.92, 12);
    const elevated = isUltraDark ? '#141414' : hslToHex(h, bgS * 0.86, 17);
    const text = isNeutral ? '#f5f5f5' : hslToHex(h, Math.min(18, s * 0.18), 94);

    let accentL = isNeutral ? 82 : Math.max(58, Math.min(72, l < 45 ? 64 : l));
    const accentS = isNeutral ? 0 : Math.max(46, Math.min(86, s));
    let accent = hslToHex(h, accentS, accentL);
    for (let i = 0; i < 10 && computeContrastRatio(accent, surface) < 4.5; i += 1) {
      accentL = Math.min(90, accentL + 4);
      accent = hslToHex(h, accentS, accentL);
    }

    const boardS = isNeutral ? 0 : Math.min(38, Math.max(12, s * 0.38));
    return {
      bg,
      surface,
      elevated,
      text,
      accent,
      board: {
        light: hslToHex(h, isNeutral ? 0 : Math.min(24, s * 0.24), 86),
        dark: hslToHex(h, boardS, isUltraDark ? 20 : 32),
        frame: isUltraDark ? '#000000' : hslToHex(h, boardS * 0.9, 14),
      },
      pieces: {
        whiteFill: hslToHex(h, isNeutral ? 0 : Math.min(16, s * 0.16), 95),
        whiteStroke: hslToHex(h, isNeutral ? 0 : Math.min(36, s * 0.36), 12),
        blackFill: hslToHex(h, isNeutral ? 0 : Math.min(30, s * 0.3), 11),
        blackStroke: hslToHex(h, isNeutral ? 0 : Math.min(26, s * 0.26), 83),
      },
    };
  }

  // Light mode
  const bgS = isNeutral ? 0 : Math.min(30, Math.max(8, s * 0.3));
  const bg = hslToHex(h, bgS, 95.5);
  const surface = hslToHex(h, bgS * 0.5, 99);
  const elevated = hslToHex(h, bgS * 0.95, 89.5);
  const text = isNeutral ? '#141414' : hslToHex(h, Math.min(28, s * 0.28), 13);

  let accentL = isNeutral ? 18 : Math.max(28, Math.min(44, l > 55 ? 36 : l));
  const accentS = isNeutral ? 0 : Math.max(46, Math.min(84, s));
  let accent = hslToHex(h, accentS, accentL);
  for (let i = 0; i < 10 && computeContrastRatio(accent, surface) < 4.5; i += 1) {
    accentL = Math.max(14, accentL - 4);
    accent = hslToHex(h, accentS, accentL);
  }

  const boardS = isNeutral ? 0 : Math.min(38, Math.max(12, s * 0.38));
  return {
    bg,
    surface,
    elevated,
    text,
    accent,
    board: {
      light: hslToHex(h, isNeutral ? 0 : Math.min(22, s * 0.22), 90),
      dark: hslToHex(h, boardS, isNeutral ? 28 : 38),
      frame: hslToHex(h, boardS * 0.9, isNeutral ? 16 : 22),
    },
    pieces: {
      whiteFill: hslToHex(h, isNeutral ? 0 : Math.min(12, s * 0.12), 97),
      whiteStroke: hslToHex(h, isNeutral ? 0 : Math.min(36, s * 0.36), 13),
      blackFill: hslToHex(h, isNeutral ? 0 : Math.min(30, s * 0.3), 13),
      blackStroke: hslToHex(h, isNeutral ? 0 : Math.min(22, s * 0.22), 82),
    },
  };
}

/**
 * Builds a pure CSS/SVG data-URI wallpaper background-image (zero external network fetches).
 */
export function buildWallpaperCss(
  style: WallpaperStyle,
  mode: ColorMode,
  opacityPercent: number
): string {
  if (style === 'none' || opacityPercent <= 0) return 'none';
  const clamped = Math.max(0, Math.min(100, opacityPercent));
  const strokeRgb = mode === 'dark' ? '255,255,255' : '0,0,0';
  const maxAlpha = mode === 'dark' ? 0.16 : 0.12;
  const a = ((clamped / 100) * maxAlpha).toFixed(3);

  switch (style) {
    case 'gradient': {
      const p1 = ((clamped / 100) * (mode === 'dark' ? 38 : 26)).toFixed(1);
      const p2 = ((clamped / 100) * (mode === 'dark' ? 24 : 18)).toFixed(1);
      return `radial-gradient(ellipse 90% 65% at 15% 10%, color-mix(in srgb, var(--color-brass) ${p1}%, transparent), transparent 65%), radial-gradient(ellipse 80% 60% at 85% 90%, color-mix(in srgb, var(--color-brass-hover) ${p2}%, transparent), transparent 70%)`;
    }
    case 'grid': {
      const gridAlpha = ((clamped / 100) * (mode === 'dark' ? 0.22 : 0.16)).toFixed(3);
      return `linear-gradient(to right, rgba(${strokeRgb},${gridAlpha}) 1px, transparent 1px), linear-gradient(to bottom, rgba(${strokeRgb},${gridAlpha}) 1px, transparent 1px)`;
    }
    case 'lattice':
      return `conic-gradient(from 90deg at 50% 50%, rgba(${strokeRgb},${a}) 0deg 90deg, transparent 90deg 180deg, rgba(${strokeRgb},${a}) 180deg 270deg, transparent 270deg 360deg)`;
    case 'hatch':
      return `repeating-linear-gradient(135deg, rgba(${strokeRgb},${a}) 0px, rgba(${strokeRgb},${a}) 1px, transparent 1px, transparent 14px)`;
    case 'dots':
      return `radial-gradient(rgba(${strokeRgb},${a}) 1.15px, transparent 1.15px)`;
    case 'linen':
      return `repeating-linear-gradient(0deg, rgba(${strokeRgb},${a}) 0px, rgba(${strokeRgb},${a}) 1px, transparent 1px, transparent 6px), repeating-linear-gradient(90deg, rgba(${strokeRgb},${(Number(a) * 0.7).toFixed(3)}) 0px, rgba(${strokeRgb},${(Number(a) * 0.7).toFixed(3)}) 1px, transparent 1px, transparent 6px)`;
    default:
      return 'none';
  }
}

export function buildWallpaperSizeCss(style: WallpaperStyle): string {
  switch (style) {
    case 'gradient':
      return '100% 100%';
    case 'lattice':
      return '36px 36px';
    case 'dots':
      return '20px 20px';
    case 'grid':
      return '28px 28px';
    default:
      return 'auto';
  }
}

export function buildCanvasGradientCss(
  overrides: ThemeModeOverrides,
  baseBgHex: string
): string {
  const grad = overrides.gradient;
  if (!grad || grad.style === 'none') {
    return `radial-gradient(ellipse 75% 55% at 52% -8%, var(--color-brass-dim), transparent 64%), radial-gradient(ellipse 55% 48% at 96% 96%, color-mix(in srgb, var(--color-brass) 6%, transparent), transparent 68%)`;
  }
  const start = overrides.bg && isValidHexColor(overrides.bg) ? overrides.bg : baseBgHex;
  const end = grad.endColor && isValidHexColor(grad.endColor) ? grad.endColor : start;
  if (grad.style === 'radial') {
    return `radial-gradient(circle at 50% 18%, ${end}, ${start} 78%)`;
  }
  const angle = typeof grad.angle === 'number' && Number.isFinite(grad.angle) ? grad.angle : 145;
  return `linear-gradient(${angle}deg, ${start} 0%, ${end} 100%)`;
}

export const MANAGED_THEME_CSS_VARS = [
  '--color-parlor-bg',
  '--color-parlor-shell',
  '--color-parlor-surface',
  '--color-parlor-elevated',
  '--color-parlor-modal',
  '--color-parlor-border',
  '--color-parlor-border-strong',
  '--color-parlor-highlight',
  '--color-ivory',
  '--color-ivory-muted',
  '--color-ivory-subtle',
  '--color-brass',
  '--color-brass-hover',
  '--color-brass-dim',
  '--color-brass-glow',
  '--color-brass-ink',
  '--color-brass-text',
  '--lr-slider-track',
  '--lr-slider-thumb-ring',
  '--lr-scroll-thumb',
  '--lr-scroll-thumb-hover',
  '--lr-chassis-bg',
  '--lr-well-bg',
  '--lr-astro-face',
  '--piece-w-fill',
  '--piece-w-stroke',
  '--piece-w-detail',
  '--piece-w-hi',
  '--piece-b-fill',
  '--piece-b-stroke',
  '--piece-b-detail',
  '--piece-b-hi',
  '--lr-board-last-light',
  '--lr-board-last-dark',
  '--lr-board-sel',
  '--lr-board-sel-ring',
  '--lr-board-dot-light',
  '--lr-board-dot-dark',
  '--lr-board-ring-light',
  '--lr-board-ring-dark',
  '--board-light-custom',
  '--board-dark-custom',
  '--board-frame-custom',
  '--board-light-coord-custom',
  '--board-dark-coord-custom',
  '--lr-canvas-bg-image',
  '--lr-wallpaper-image',
  '--lr-wallpaper-size',
] as const;

export function buildOverrideCssVarMap(
  overrides: ThemeModeOverrides,
  mode: ColorMode,
  baseBgHex: string
): Record<string, string> {
  const vars: Record<string, string> = {};

  if (overrides.bg && isValidHexColor(overrides.bg)) {
    vars['--color-parlor-bg'] = overrides.bg;
    vars['--color-parlor-shell'] = overrides.bg;
    vars['--lr-slider-thumb-ring'] = overrides.bg;
  }
  if (overrides.surface && isValidHexColor(overrides.surface)) {
    vars['--color-parlor-surface'] = overrides.surface;
    vars['--color-parlor-modal'] = overrides.surface;
  }
  if (overrides.elevated && isValidHexColor(overrides.elevated)) {
    vars['--color-parlor-elevated'] = overrides.elevated;
  }
  if (overrides.bg && overrides.surface && overrides.elevated) {
    if (mode === 'dark') {
      vars['--lr-chassis-bg'] = `linear-gradient(160deg, ${overrides.elevated} 0%, ${overrides.surface} 52%, color-mix(in srgb, ${overrides.bg} 88%, black) 100%)`;
      vars['--lr-well-bg'] = 'linear-gradient(180deg, rgba(0, 0, 0, 0.48) 0%, rgba(0, 0, 0, 0.26) 100%)';
    } else {
      vars['--lr-chassis-bg'] = `linear-gradient(165deg, color-mix(in srgb, ${overrides.surface} 92%, white) 0%, ${overrides.surface} 55%, ${overrides.elevated} 100%)`;
      vars['--lr-well-bg'] = `linear-gradient(180deg, color-mix(in srgb, ${overrides.elevated} 85%, ${overrides.bg}) 0%, color-mix(in srgb, ${overrides.elevated} 55%, ${overrides.surface}) 100%)`;
    }
    vars['--lr-astro-face'] = `radial-gradient(circle at 35% 28%, ${overrides.elevated} 0%, ${overrides.surface} 55%, ${overrides.bg} 100%)`;
  }

  const effectiveBg =
    overrides.bg && isValidHexColor(overrides.bg) ? overrides.bg : baseBgHex;
  if (overrides.text && isValidHexColor(overrides.text)) {
    vars['--color-ivory'] = overrides.text;
    vars['--color-ivory-muted'] = `color-mix(in srgb, ${overrides.text} 74%, ${effectiveBg})`;
    vars['--color-ivory-subtle'] = `color-mix(in srgb, ${overrides.text} 56%, ${effectiveBg})`;
    vars['--color-parlor-border'] = hexWithAlpha(overrides.text, mode === 'dark' ? 0.14 : 0.15);
    vars['--color-parlor-border-strong'] = hexWithAlpha(overrides.text, mode === 'dark' ? 0.28 : 0.3);
    vars['--color-parlor-highlight'] = mode === 'dark' ? hexWithAlpha(overrides.text, 0.065) : 'rgba(255, 255, 255, 0.85)';
    vars['--lr-slider-track'] = hexWithAlpha(overrides.text, 0.2);
    vars['--lr-scroll-thumb'] = hexWithAlpha(overrides.text, 0.22);
    vars['--lr-scroll-thumb-hover'] = hexWithAlpha(overrides.text, 0.36);
  }
  if (overrides.accent && isValidHexColor(overrides.accent)) {
    vars['--color-brass'] = overrides.accent;
    vars['--color-brass-hover'] = overrides.accent;
    vars['--color-brass-text'] = overrides.accent;
    vars['--color-brass-dim'] = hexWithAlpha(overrides.accent, 0.16);
    vars['--color-brass-glow'] = hexWithAlpha(overrides.accent, 0.26);
    vars['--color-brass-ink'] = pickAccessibleInk(overrides.accent);
    vars['--lr-board-last-light'] = hexWithAlpha(overrides.accent, mode === 'dark' ? 0.34 : 0.26);
    vars['--lr-board-last-dark'] = hexWithAlpha(overrides.accent, mode === 'dark' ? 0.38 : 0.34);
    vars['--lr-board-sel'] = hexWithAlpha(overrides.accent, mode === 'dark' ? 0.46 : 0.4);
    vars['--lr-board-sel-ring'] = overrides.accent;
  }

  if (overrides.pieces) {
    if (overrides.pieces.whiteFill && isValidHexColor(overrides.pieces.whiteFill)) {
      vars['--piece-w-fill'] = overrides.pieces.whiteFill;
      vars['--piece-w-hi'] = '#ffffff';
    }
    if (overrides.pieces.whiteStroke && isValidHexColor(overrides.pieces.whiteStroke)) {
      vars['--piece-w-stroke'] = overrides.pieces.whiteStroke;
      vars['--piece-w-detail'] = overrides.pieces.whiteStroke;
      vars['--lr-board-dot-light'] = hexWithAlpha(overrides.pieces.whiteStroke, 0.32);
      vars['--lr-board-ring-light'] = hexWithAlpha(overrides.pieces.whiteStroke, 0.38);
    }
    if (overrides.pieces.blackFill && isValidHexColor(overrides.pieces.blackFill)) {
      vars['--piece-b-fill'] = overrides.pieces.blackFill;
      vars['--piece-b-hi'] = `color-mix(in srgb, ${overrides.pieces.blackFill} 76%, white)`;
    }
    if (overrides.pieces.blackStroke && isValidHexColor(overrides.pieces.blackStroke)) {
      vars['--piece-b-stroke'] = overrides.pieces.blackStroke;
      vars['--piece-b-detail'] = overrides.pieces.blackStroke;
      vars['--lr-board-dot-dark'] = hexWithAlpha(overrides.pieces.blackStroke, 0.42);
      vars['--lr-board-ring-dark'] = hexWithAlpha(overrides.pieces.blackStroke, 0.48);
    }
  }

  if (overrides.board) {
    if (overrides.board.light && isValidHexColor(overrides.board.light)) {
      vars['--board-light-custom'] = overrides.board.light;
      vars['--board-light-coord-custom'] = pickAccessibleInk(overrides.board.light);
    }
    if (overrides.board.dark && isValidHexColor(overrides.board.dark)) {
      vars['--board-dark-custom'] = overrides.board.dark;
      vars['--board-dark-coord-custom'] = pickAccessibleInk(overrides.board.dark);
    }
    if (overrides.board.frame && isValidHexColor(overrides.board.frame)) {
      vars['--board-frame-custom'] = overrides.board.frame;
    }
  }

  if (overrides.gradient && overrides.gradient.style !== 'none') {
    vars['--lr-canvas-bg-image'] = buildCanvasGradientCss(overrides, baseBgHex);
  }

  if (overrides.wallpaper && overrides.wallpaper.style !== 'none') {
    const wpOpacity = overrides.wallpaper.opacity ?? 35;
    vars['--lr-wallpaper-image'] = buildWallpaperCss(overrides.wallpaper.style, mode, wpOpacity);
    vars['--lr-wallpaper-size'] = buildWallpaperSizeCss(overrides.wallpaper.style);
  }

  return vars;
}

export function createPresetId(): string {
  return `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
