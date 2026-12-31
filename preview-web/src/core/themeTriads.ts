export type ThemeMode = 'dark' | 'light' | 'amoled' | 'tournament' | 'slate';

export type BoardPalette =
  | 'walnut'
  | 'slate'
  | 'tournament'
  | 'emerald'
  | 'ocean'
  | 'midnight';

export type BoardPaletteChoice = 'match' | BoardPalette;

export interface PieceColorTokens {
  readonly fill: string;
  readonly stroke: string;
  readonly detail: string;
  readonly highlight: string;
}

export interface PiecePaletteColors {
  readonly white: PieceColorTokens;
  readonly black: PieceColorTokens;
}

export interface SquareHighlightColors {
  readonly lastLight: string;
  readonly lastDark: string;
  readonly selected: string;
  readonly selectedRing: string;
  readonly legalDotLight: string;
  readonly legalDotDark: string;
  readonly legalRingLight: string;
  readonly legalRingDark: string;
}

export interface ThemeTriadSpec {
  readonly id: ThemeMode;
  readonly label: string;
  readonly subtitle: string;
  readonly isDark: boolean;
  readonly defaultBoard: BoardPalette;
  readonly chromePreview: {
    readonly bg: string;
    readonly surface: string;
    readonly text: string;
    readonly accent: string;
  };
  readonly pieces: PiecePaletteColors;
  readonly highlights: SquareHighlightColors;
  readonly editorWells: {
    readonly whiteWellBg: string;
    readonly whiteTileBg: string;
    readonly whiteWellLabel: string;
    readonly blackWellBg: string;
    readonly blackTileBg: string;
    readonly blackWellLabel: string;
    readonly blackActiveBorder: string;
  };
  readonly exportCanvas: {
    readonly bg: string;
    readonly title: string;
    readonly subtitle: string;
    readonly meta: string;
    readonly accent: string;
    readonly lastMoveOverlay: string;
  };
}

export const THEME_TRIADS: readonly ThemeTriadSpec[] = [
  {
    id: 'dark',
    label: 'Parlor Dark',
    subtitle: 'Warm espresso & walnut',
    isDark: true,
    defaultBoard: 'walnut',
    chromePreview: {
      bg: '#171412',
      surface: '#241F1B',
      text: '#F5EEE2',
      accent: '#C89B4B',
    },
    pieces: {
      white: { fill: '#F6F0E6', stroke: '#2C231D', detail: '#3E3128', highlight: '#FFFFFF' },
      black: { fill: '#24201E', stroke: '#D5C7B2', detail: '#C6B69E', highlight: '#4E443C' },
    },
    highlights: {
      lastLight: 'rgba(200, 155, 75, 0.42)',
      lastDark: 'rgba(200, 155, 75, 0.36)',
      selected: 'rgba(200, 155, 75, 0.46)',
      selectedRing: '#C89B4B',
      legalDotLight: 'rgba(28, 22, 17, 0.30)',
      legalDotDark: 'rgba(246, 240, 230, 0.36)',
      legalRingLight: 'rgba(28, 22, 17, 0.36)',
      legalRingDark: 'rgba(246, 240, 230, 0.42)',
    },
    editorWells: {
      whiteWellBg: '#2B231D',
      whiteTileBg: '#3A3028',
      whiteWellLabel: '#F5EEE2',
      blackWellBg: '#D6C9B5',
      blackTileBg: '#DFD4C2',
      blackWellLabel: '#241E1A',
      blackActiveBorder: '#9A6B21',
    },
    exportCanvas: {
      bg: '#171412',
      title: '#F5EEE2',
      subtitle: '#CFC2AE',
      meta: '#B8AA96',
      accent: '#C89B4B',
      lastMoveOverlay: 'rgba(200, 155, 75, 0.36)',
    },
  },
  {
    id: 'light',
    label: 'Parlor Light',
    subtitle: 'Daylight parchment & walnut',
    isDark: false,
    defaultBoard: 'walnut',
    chromePreview: {
      bg: '#F2EAE0',
      surface: '#FAF5EE',
      text: '#231B15',
      accent: '#9A6B21',
    },
    pieces: {
      white: { fill: '#F6F0E6', stroke: '#2C231D', detail: '#3E3128', highlight: '#FFFFFF' },
      black: { fill: '#24201E', stroke: '#D5C7B2', detail: '#C6B69E', highlight: '#4E443C' },
    },
    highlights: {
      lastLight: 'rgba(200, 155, 75, 0.42)',
      lastDark: 'rgba(200, 155, 75, 0.36)',
      selected: 'rgba(200, 155, 75, 0.46)',
      selectedRing: '#C89B4B',
      legalDotLight: 'rgba(28, 22, 17, 0.30)',
      legalDotDark: 'rgba(246, 240, 230, 0.36)',
      legalRingLight: 'rgba(28, 22, 17, 0.36)',
      legalRingDark: 'rgba(246, 240, 230, 0.42)',
    },
    editorWells: {
      whiteWellBg: '#2B231D',
      whiteTileBg: '#3A3028',
      whiteWellLabel: '#F5EEE2',
      blackWellBg: '#D6C9B5',
      blackTileBg: '#DFD4C2',
      blackWellLabel: '#241E1A',
      blackActiveBorder: '#9A6B21',
    },
    exportCanvas: {
      bg: '#F2EAE0',
      title: '#231B15',
      subtitle: '#4D3F33',
      meta: '#5E4E40',
      accent: '#9A6B21',
      lastMoveOverlay: 'rgba(200, 155, 75, 0.38)',
    },
  },
  {
    id: 'amoled',
    label: 'Midnight',
    subtitle: 'Pure black & cool moonstone',
    isDark: true,
    defaultBoard: 'midnight',
    chromePreview: {
      bg: '#000000',
      surface: '#0F121A',
      text: '#EEF2FA',
      accent: '#8FB3EC',
    },
    pieces: {
      white: { fill: '#EDF2FA', stroke: '#181D29', detail: '#5F6E87', highlight: '#FFFFFF' },
      black: { fill: '#1C202C', stroke: '#D0D9E8', detail: '#8FA2C2', highlight: '#434C63' },
    },
    highlights: {
      lastLight: 'rgba(143, 179, 236, 0.34)',
      lastDark: 'rgba(143, 179, 236, 0.36)',
      selected: 'rgba(143, 179, 236, 0.44)',
      selectedRing: '#8FB3EC',
      legalDotLight: 'rgba(24, 29, 41, 0.34)',
      legalDotDark: 'rgba(237, 242, 250, 0.42)',
      legalRingLight: 'rgba(24, 29, 41, 0.40)',
      legalRingDark: 'rgba(237, 242, 250, 0.48)',
    },
    editorWells: {
      whiteWellBg: '#111520',
      whiteTileBg: '#1A2030',
      whiteWellLabel: '#EEF2FA',
      blackWellBg: '#CBD3E0',
      blackTileBg: '#DBE1EC',
      blackWellLabel: '#181D29',
      blackActiveBorder: '#24598A',
    },
    exportCanvas: {
      bg: '#080A0F',
      title: '#EEF2FA',
      subtitle: '#B6C1D4',
      meta: '#94A3BA',
      accent: '#8FB3EC',
      lastMoveOverlay: 'rgba(143, 179, 236, 0.36)',
    },
  },
  {
    id: 'tournament',
    label: 'Tournament',
    subtitle: 'Clubhouse pine & boxwood',
    isDark: true,
    defaultBoard: 'tournament',
    chromePreview: {
      bg: '#0E1612',
      surface: '#18251E',
      text: '#EFF4F0',
      accent: '#75C99A',
    },
    pieces: {
      white: { fill: '#F3ECD5', stroke: '#1F291D', detail: '#6D7A56', highlight: '#FFFDF5' },
      black: { fill: '#1D241E', stroke: '#DCE2CE', detail: '#92AB82', highlight: '#415041' },
    },
    highlights: {
      lastLight: 'rgba(212, 179, 99, 0.40)',
      lastDark: 'rgba(212, 179, 99, 0.38)',
      selected: 'rgba(212, 179, 99, 0.48)',
      selectedRing: '#D4B363',
      legalDotLight: 'rgba(31, 41, 29, 0.32)',
      legalDotDark: 'rgba(243, 236, 213, 0.40)',
      legalRingLight: 'rgba(31, 41, 29, 0.38)',
      legalRingDark: 'rgba(243, 236, 213, 0.46)',
    },
    editorWells: {
      whiteWellBg: '#19261F',
      whiteTileBg: '#23342B',
      whiteWellLabel: '#EFF4F0',
      blackWellBg: '#D8DEC8',
      blackTileBg: '#E5EAD7',
      blackWellLabel: '#1D241E',
      blackActiveBorder: '#187D56',
    },
    exportCanvas: {
      bg: '#0E1612',
      title: '#EFF4F0',
      subtitle: '#B9CBC0',
      meta: '#97AE9F',
      accent: '#75C99A',
      lastMoveOverlay: 'rgba(212, 179, 99, 0.38)',
    },
  },
  {
    id: 'slate',
    label: 'Nordic Slate',
    subtitle: 'Editorial stone & gunmetal',
    isDark: false,
    defaultBoard: 'slate',
    chromePreview: {
      bg: '#EAEFF4',
      surface: '#F6F9FC',
      text: '#17212B',
      accent: '#24598A',
    },
    pieces: {
      white: { fill: '#F4F7FA', stroke: '#1B2633', detail: '#5B6F84', highlight: '#FFFFFF' },
      black: { fill: '#222C38', stroke: '#DAE3ED', detail: '#8FA5BD', highlight: '#46566A' },
    },
    highlights: {
      lastLight: 'rgba(42, 108, 168, 0.30)',
      lastDark: 'rgba(123, 163, 201, 0.38)',
      selected: 'rgba(42, 108, 168, 0.40)',
      selectedRing: '#24598A',
      legalDotLight: 'rgba(27, 38, 51, 0.32)',
      legalDotDark: 'rgba(244, 247, 250, 0.42)',
      legalRingLight: 'rgba(27, 38, 51, 0.38)',
      legalRingDark: 'rgba(244, 247, 250, 0.48)',
    },
    editorWells: {
      whiteWellBg: '#202B37',
      whiteTileBg: '#2B3847',
      whiteWellLabel: '#F4F7FA',
      blackWellBg: '#D4DCE5',
      blackTileBg: '#E1E7EE',
      blackWellLabel: '#17212B',
      blackActiveBorder: '#24598A',
    },
    exportCanvas: {
      bg: '#EAEFF4',
      title: '#17212B',
      subtitle: '#455566',
      meta: '#526477',
      accent: '#24598A',
      lastMoveOverlay: 'rgba(42, 108, 168, 0.32)',
    },
  },
];

const VALID_THEME_MODES = new Set<string>(THEME_TRIADS.map((t) => t.id));
const VALID_BOARD_PALETTES = new Set<string>([
  'walnut',
  'slate',
  'tournament',
  'emerald',
  'ocean',
  'midnight',
]);

export function sanitizeThemeMode(value: unknown): ThemeMode {
  return typeof value === 'string' && VALID_THEME_MODES.has(value)
    ? (value as ThemeMode)
    : 'dark';
}

export function sanitizeBoardPaletteChoice(value: unknown): BoardPaletteChoice {
  if (value === 'match') return 'match';
  if (typeof value === 'string' && VALID_BOARD_PALETTES.has(value)) {
    return value as BoardPalette;
  }
  return 'match';
}

export function getThemeTriad(theme: ThemeMode): ThemeTriadSpec {
  return THEME_TRIADS.find((t) => t.id === theme) ?? THEME_TRIADS[0];
}

export function nextThemeMode(current: ThemeMode): ThemeMode {
  const idx = THEME_TRIADS.findIndex((t) => t.id === current);
  const nextIdx = idx < 0 ? 0 : (idx + 1) % THEME_TRIADS.length;
  return THEME_TRIADS[nextIdx].id;
}

export function resolveEffectiveBoardPalette(
  theme: ThemeMode,
  choice: BoardPaletteChoice | undefined
): BoardPalette {
  if (!choice || choice === 'match') {
    return getThemeTriad(theme).defaultBoard;
  }
  return VALID_BOARD_PALETTES.has(choice) ? choice : getThemeTriad(theme).defaultBoard;
}
