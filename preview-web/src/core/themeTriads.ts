export type ThemeFamily =
  | 'parlor'
  | 'emerald'
  | 'amoled'
  | 'orange'
  | 'slate'
  | 'crimson'
  | 'lavender';
export type ColorMode = 'dark' | 'light';

export type BoardPalette =
  | 'walnut'
  | 'slate'
  | 'tournament'
  | 'orange'
  | 'emerald'
  | 'ocean'
  | 'midnight'
  | 'crimson'
  | 'amber'
  | 'lavender';

export type BoardPaletteChoice = 'match' | BoardPalette;

export type ThemeTriadId =
  | 'parlor-dark'
  | 'parlor-light'
  | 'emerald-dark'
  | 'emerald-light'
  | 'amoled-dark'
  | 'amoled-light'
  | 'orange-dark'
  | 'orange-light'
  | 'slate-dark'
  | 'slate-light'
  | 'crimson-dark'
  | 'crimson-light'
  | 'lavender-dark'
  | 'lavender-light'
  | 'dark'
  | 'light'
  | 'amoled'
  | 'tournament'
  | 'slate';

export type ThemeMode = ThemeTriadId;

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
  readonly id: ThemeTriadId;
  readonly family: ThemeFamily;
  readonly mode: ColorMode;
  readonly label: string;
  readonly subtitle: string;
  readonly isDark: boolean;
  readonly defaultBoard: BoardPalette;
  readonly chromePreview: {
    readonly bg: string;
    readonly surface: string;
    readonly elevated: string;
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

export interface ThemeFamilyMeta {
  readonly id: ThemeFamily;
  readonly label: string;
  readonly subtitle: string;
  readonly defaultBoard: BoardPalette;
}

export const THEME_FAMILIES: readonly ThemeFamilyMeta[] = [
  {
    id: 'parlor',
    label: 'Parlor',
    subtitle: 'Warm espresso & walnut',
    defaultBoard: 'walnut',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    subtitle: 'Deep forest green & boxwood',
    defaultBoard: 'emerald',
  },
  {
    id: 'amoled',
    label: 'Amoled Black',
    subtitle: 'True OLED pitch black & cyan',
    defaultBoard: 'midnight',
  },
  {
    id: 'orange',
    label: 'Sunset Orange',
    subtitle: 'Burnt orange & warm apricot',
    defaultBoard: 'orange',
  },
  {
    id: 'slate',
    label: 'Nordic Slate',
    subtitle: 'Editorial stone & gunmetal',
    defaultBoard: 'slate',
  },
  {
    id: 'crimson',
    label: 'Crimson',
    subtitle: 'Deep oxblood & rosewood',
    defaultBoard: 'crimson',
  },
  {
    id: 'lavender',
    label: 'Lavender',
    subtitle: 'Twilight plum & iris',
    defaultBoard: 'lavender',
  },
];

export const THEME_TRIADS: readonly ThemeTriadSpec[] = [
  // 1. Parlor Dark
  {
    id: 'parlor-dark',
    family: 'parlor',
    mode: 'dark',
    label: 'Parlor Dark',
    subtitle: 'Warm espresso & walnut',
    isDark: true,
    defaultBoard: 'walnut',
    chromePreview: {
      bg: '#171412',
      surface: '#241f1b',
      elevated: '#2e2823',
      text: '#f5eee2',
      accent: '#c89b4b',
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
  // 2. Parlor Light
  {
    id: 'parlor-light',
    family: 'parlor',
    mode: 'light',
    label: 'Parlor Light',
    subtitle: 'Daylight parchment & walnut',
    isDark: false,
    defaultBoard: 'walnut',
    chromePreview: {
      bg: '#f2eae0',
      surface: '#faf5ee',
      elevated: '#e7dbcc',
      text: '#231b15',
      accent: '#9a6b21',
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
  // 3. Emerald Dark
  {
    id: 'emerald-dark',
    family: 'emerald',
    mode: 'dark',
    label: 'Emerald Dark',
    subtitle: 'Deep forest green & boxwood',
    isDark: true,
    defaultBoard: 'emerald',
    chromePreview: {
      bg: '#0b1612',
      surface: '#13221b',
      elevated: '#1b3026',
      text: '#ecfdf5',
      accent: '#34d399',
    },
    pieces: {
      white: { fill: '#ECFDF5', stroke: '#11221B', detail: '#34634F', highlight: '#FFFFFF' },
      black: { fill: '#14241E', stroke: '#A7F3D0', detail: '#6EE7B7', highlight: '#2D4A3E' },
    },
    highlights: {
      lastLight: 'rgba(52, 211, 153, 0.36)',
      lastDark: 'rgba(52, 211, 153, 0.38)',
      selected: 'rgba(52, 211, 153, 0.46)',
      selectedRing: '#34D399',
      legalDotLight: 'rgba(17, 34, 27, 0.32)',
      legalDotDark: 'rgba(236, 253, 245, 0.40)',
      legalRingLight: 'rgba(17, 34, 27, 0.38)',
      legalRingDark: 'rgba(236, 253, 245, 0.46)',
    },
    editorWells: {
      whiteWellBg: '#152A21',
      whiteTileBg: '#1F3C2F',
      whiteWellLabel: '#ECFDF5',
      blackWellBg: '#BFEAD6',
      blackTileBg: '#D4F2E4',
      blackWellLabel: '#0E241B',
      blackActiveBorder: '#047857',
    },
    exportCanvas: {
      bg: '#0B1612',
      title: '#ECFDF5',
      subtitle: '#B3D9C8',
      meta: '#8EC2AC',
      accent: '#34D399',
      lastMoveOverlay: 'rgba(52, 211, 153, 0.36)',
    },
  },
  // 4. Emerald Light
  {
    id: 'emerald-light',
    family: 'emerald',
    mode: 'light',
    label: 'Emerald Light',
    subtitle: 'Fresh mint & boxwood',
    isDark: false,
    defaultBoard: 'emerald',
    chromePreview: {
      bg: '#eef7f2',
      surface: '#f7fcf9',
      elevated: '#d8ece2',
      text: '#093426',
      accent: '#047857',
    },
    pieces: {
      white: { fill: '#F5FFF9', stroke: '#064E3B', detail: '#10B981', highlight: '#FFFFFF' },
      black: { fill: '#0A3B2C', stroke: '#A7F3D0', detail: '#34D399', highlight: '#1E5E4A' },
    },
    highlights: {
      lastLight: 'rgba(4, 120, 87, 0.28)',
      lastDark: 'rgba(4, 120, 87, 0.36)',
      selected: 'rgba(4, 120, 87, 0.40)',
      selectedRing: '#047857',
      legalDotLight: 'rgba(6, 78, 59, 0.30)',
      legalDotDark: 'rgba(236, 253, 245, 0.40)',
      legalRingLight: 'rgba(6, 78, 59, 0.36)',
      legalRingDark: 'rgba(236, 253, 245, 0.46)',
    },
    editorWells: {
      whiteWellBg: '#163D2E',
      whiteTileBg: '#20523E',
      whiteWellLabel: '#F0FDF4',
      blackWellBg: '#C4E8D6',
      blackTileBg: '#D8F2E5',
      blackWellLabel: '#093426',
      blackActiveBorder: '#047857',
    },
    exportCanvas: {
      bg: '#EEF7F2',
      title: '#093426',
      subtitle: '#245946',
      meta: '#336B56',
      accent: '#047857',
      lastMoveOverlay: 'rgba(4, 120, 87, 0.32)',
    },
  },
  // 5. Sunset Orange Dark
  {
    id: 'orange-dark',
    family: 'orange',
    mode: 'dark',
    label: 'Sunset Orange Dark',
    subtitle: 'Ember espresso & bright orange',
    isDark: true,
    defaultBoard: 'orange',
    chromePreview: {
      bg: '#170f0a',
      surface: '#23160e',
      elevated: '#311f13',
      text: '#fff4eb',
      accent: '#f97316',
    },
    pieces: {
      white: { fill: '#FFF5EC', stroke: '#2A1407', detail: '#8C4B24', highlight: '#FFFFFF' },
      black: { fill: '#22130A', stroke: '#F0CBB0', detail: '#C98A63', highlight: '#4E2D18' },
    },
    highlights: {
      lastLight: 'rgba(249, 115, 22, 0.34)',
      lastDark: 'rgba(249, 115, 22, 0.38)',
      selected: 'rgba(249, 115, 22, 0.46)',
      selectedRing: '#F97316',
      legalDotLight: 'rgba(42, 20, 7, 0.32)',
      legalDotDark: 'rgba(255, 244, 235, 0.42)',
      legalRingLight: 'rgba(42, 20, 7, 0.38)',
      legalRingDark: 'rgba(255, 244, 235, 0.48)',
    },
    editorWells: {
      whiteWellBg: '#2B190E',
      whiteTileBg: '#3A2315',
      whiteWellLabel: '#FFF4EB',
      blackWellBg: '#EBD3BF',
      blackTileBg: '#F4E3D4',
      blackWellLabel: '#2A1407',
      blackActiveBorder: '#C2410C',
    },
    exportCanvas: {
      bg: '#170F0A',
      title: '#FFF4EB',
      subtitle: '#DFC3AC',
      meta: '#BD9B80',
      accent: '#F97316',
      lastMoveOverlay: 'rgba(249, 115, 22, 0.38)',
    },
  },
  // 6. Sunset Orange Light
  {
    id: 'orange-light',
    family: 'orange',
    mode: 'light',
    label: 'Sunset Orange Light',
    subtitle: 'Warm apricot & burnt orange',
    isDark: false,
    defaultBoard: 'orange',
    chromePreview: {
      bg: '#fff4eb',
      surface: '#fffaf5',
      elevated: '#fde4cf',
      text: '#2d1406',
      accent: '#c2410c',
    },
    pieces: {
      white: { fill: '#FFF9F4', stroke: '#2D1406', detail: '#8C4B24', highlight: '#FFFFFF' },
      black: { fill: '#28150A', stroke: '#E8C5A8', detail: '#B87950', highlight: '#4F2D18' },
    },
    highlights: {
      lastLight: 'rgba(194, 65, 12, 0.24)',
      lastDark: 'rgba(194, 65, 12, 0.34)',
      selected: 'rgba(194, 65, 12, 0.38)',
      selectedRing: '#C2410C',
      legalDotLight: 'rgba(45, 20, 6, 0.30)',
      legalDotDark: 'rgba(255, 244, 235, 0.42)',
      legalRingLight: 'rgba(45, 20, 6, 0.36)',
      legalRingDark: 'rgba(255, 244, 235, 0.48)',
    },
    editorWells: {
      whiteWellBg: '#2F1A0D',
      whiteTileBg: '#402413',
      whiteWellLabel: '#FFFAF5',
      blackWellBg: '#F1D4BC',
      blackTileBg: '#F8E3D2',
      blackWellLabel: '#2D1406',
      blackActiveBorder: '#C2410C',
    },
    exportCanvas: {
      bg: '#FFF4EB',
      title: '#2D1406',
      subtitle: '#6B3516',
      meta: '#824623',
      accent: '#C2410C',
      lastMoveOverlay: 'rgba(194, 65, 12, 0.30)',
    },
  },
  // 7. Nordic Slate Dark
  {
    id: 'slate-dark',
    family: 'slate',
    mode: 'dark',
    label: 'Nordic Slate Dark',
    subtitle: 'Charcoal shale & gunmetal',
    isDark: true,
    defaultBoard: 'slate',
    chromePreview: {
      bg: '#11161b',
      surface: '#1b222a',
      elevated: '#242c36',
      text: '#edf2f7',
      accent: '#6ba3d6',
    },
    pieces: {
      white: { fill: '#EDF2F7', stroke: '#151B22', detail: '#5B6E82', highlight: '#FFFFFF' },
      black: { fill: '#192028', stroke: '#CBD6E2', detail: '#8B9EAF', highlight: '#3C4754' },
    },
    highlights: {
      lastLight: 'rgba(107, 163, 214, 0.34)',
      lastDark: 'rgba(107, 163, 214, 0.36)',
      selected: 'rgba(107, 163, 214, 0.44)',
      selectedRing: '#6BA3D6',
      legalDotLight: 'rgba(21, 27, 34, 0.34)',
      legalDotDark: 'rgba(237, 242, 247, 0.42)',
      legalRingLight: 'rgba(21, 27, 34, 0.40)',
      legalRingDark: 'rgba(237, 242, 247, 0.48)',
    },
    editorWells: {
      whiteWellBg: '#161C23',
      whiteTileBg: '#202933',
      whiteWellLabel: '#EDF2F7',
      blackWellBg: '#CAD3DC',
      blackTileBg: '#D8E0E8',
      blackWellLabel: '#151B22',
      blackActiveBorder: '#4A88BE',
    },
    exportCanvas: {
      bg: '#11161B',
      title: '#EDF2F7',
      subtitle: '#B4C2D0',
      meta: '#8D9EAE',
      accent: '#6BA3D6',
      lastMoveOverlay: 'rgba(107, 163, 214, 0.34)',
    },
  },
  // 8. Nordic Slate Light
  {
    id: 'slate-light',
    family: 'slate',
    mode: 'light',
    label: 'Nordic Slate Light',
    subtitle: 'Editorial stone & gunmetal',
    isDark: false,
    defaultBoard: 'slate',
    chromePreview: {
      bg: '#eaeff4',
      surface: '#f6f9fc',
      elevated: '#dce4ec',
      text: '#17212b',
      accent: '#24598a',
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
  // 9. Crimson Dark
  {
    id: 'crimson-dark',
    family: 'crimson',
    mode: 'dark',
    label: 'Crimson Dark',
    subtitle: 'Deep oxblood & rosewood',
    isDark: true,
    defaultBoard: 'crimson',
    chromePreview: {
      bg: '#170e10',
      surface: '#231619',
      elevated: '#2e1d21',
      text: '#f7ecee',
      accent: '#e06d78',
    },
    pieces: {
      white: { fill: '#F7ECEE', stroke: '#2F151A', detail: '#7A3E48', highlight: '#FFFFFF' },
      black: { fill: '#261418', stroke: '#E0C7CC', detail: '#B88992', highlight: '#4F2B33' },
    },
    highlights: {
      lastLight: 'rgba(224, 109, 120, 0.34)',
      lastDark: 'rgba(224, 109, 120, 0.38)',
      selected: 'rgba(224, 109, 120, 0.44)',
      selectedRing: '#E06D78',
      legalDotLight: 'rgba(47, 21, 26, 0.32)',
      legalDotDark: 'rgba(247, 236, 238, 0.42)',
      legalRingLight: 'rgba(47, 21, 26, 0.38)',
      legalRingDark: 'rgba(247, 236, 238, 0.48)',
    },
    editorWells: {
      whiteWellBg: '#28171B',
      whiteTileBg: '#362026',
      whiteWellLabel: '#F7ECEE',
      blackWellBg: '#DEC8CD',
      blackTileBg: '#EAD7DB',
      blackWellLabel: '#2B1418',
      blackActiveBorder: '#9E2A3B',
    },
    exportCanvas: {
      bg: '#170E10',
      title: '#F7ECEE',
      subtitle: '#D4B6BC',
      meta: '#B8969D',
      accent: '#E06D78',
      lastMoveOverlay: 'rgba(224, 109, 120, 0.36)',
    },
  },
  // 10. Crimson Light
  {
    id: 'crimson-light',
    family: 'crimson',
    mode: 'light',
    label: 'Crimson Light',
    subtitle: 'Blush parchment & claret',
    isDark: false,
    defaultBoard: 'crimson',
    chromePreview: {
      bg: '#f6eeef',
      surface: '#fcf7f8',
      elevated: '#eadcdf',
      text: '#2b1418',
      accent: '#9e2a3b',
    },
    pieces: {
      white: { fill: '#FCF7F8', stroke: '#32161B', detail: '#7A3E48', highlight: '#FFFFFF' },
      black: { fill: '#2A1419', stroke: '#E0C7CC', detail: '#B27E89', highlight: '#522B34' },
    },
    highlights: {
      lastLight: 'rgba(158, 42, 59, 0.26)',
      lastDark: 'rgba(158, 42, 59, 0.36)',
      selected: 'rgba(158, 42, 59, 0.38)',
      selectedRing: '#9E2A3B',
      legalDotLight: 'rgba(43, 20, 24, 0.30)',
      legalDotDark: 'rgba(246, 238, 239, 0.40)',
      legalRingLight: 'rgba(43, 20, 24, 0.36)',
      legalRingDark: 'rgba(246, 238, 239, 0.46)',
    },
    editorWells: {
      whiteWellBg: '#2F191E',
      whiteTileBg: '#3E2329',
      whiteWellLabel: '#FCF7F8',
      blackWellBg: '#E1CCD0',
      blackTileBg: '#ECDADD',
      blackWellLabel: '#2B1418',
      blackActiveBorder: '#9E2A3B',
    },
    exportCanvas: {
      bg: '#F6EEEF',
      title: '#2B1418',
      subtitle: '#5A343B',
      meta: '#734850',
      accent: '#9E2A3B',
      lastMoveOverlay: 'rgba(158, 42, 59, 0.32)',
    },
  },
  // 11. Amoled Dark
  {
    id: 'amoled-dark',
    family: 'amoled',
    mode: 'dark',
    label: 'Amoled Black',
    subtitle: 'True OLED pitch black & cyan',
    isDark: true,
    defaultBoard: 'midnight',
    chromePreview: {
      bg: '#000000',
      surface: '#050505',
      elevated: '#0d0d0d',
      text: '#ffffff',
      accent: '#22d3ee',
    },
    pieces: {
      white: { fill: '#FFFFFF', stroke: '#0A0A0A', detail: '#525252', highlight: '#FFFFFF' },
      black: { fill: '#0F0F0F', stroke: '#D4D4D4', detail: '#A3A3A3', highlight: '#333333' },
    },
    highlights: {
      lastLight: 'rgba(34, 211, 238, 0.34)',
      lastDark: 'rgba(34, 211, 238, 0.38)',
      selected: 'rgba(34, 211, 238, 0.44)',
      selectedRing: '#22D3EE',
      legalDotLight: 'rgba(10, 10, 10, 0.34)',
      legalDotDark: 'rgba(255, 255, 255, 0.42)',
      legalRingLight: 'rgba(10, 10, 10, 0.40)',
      legalRingDark: 'rgba(255, 255, 255, 0.48)',
    },
    editorWells: {
      whiteWellBg: '#0A0A0A',
      whiteTileBg: '#141414',
      whiteWellLabel: '#FFFFFF',
      blackWellBg: '#D4D4D4',
      blackTileBg: '#E5E5E5',
      blackWellLabel: '#0A0A0A',
      blackActiveBorder: '#0891B2',
    },
    exportCanvas: {
      bg: '#000000',
      title: '#FFFFFF',
      subtitle: '#D4D4D4',
      meta: '#A3A3A3',
      accent: '#22D3EE',
      lastMoveOverlay: 'rgba(34, 211, 238, 0.36)',
    },
  },
  // 12. Amoled Light
  {
    id: 'amoled-light',
    family: 'amoled',
    mode: 'light',
    label: 'Amoled Light',
    subtitle: 'High-contrast white & cyan',
    isDark: false,
    defaultBoard: 'midnight',
    chromePreview: {
      bg: '#f4f7fa',
      surface: '#ffffff',
      elevated: '#e2e8f0',
      text: '#0f172a',
      accent: '#0284c7',
    },
    pieces: {
      white: { fill: '#FFFFFF', stroke: '#0F172A', detail: '#475569', highlight: '#FFFFFF' },
      black: { fill: '#1E293B', stroke: '#CBD5E1', detail: '#94A3B8', highlight: '#334155' },
    },
    highlights: {
      lastLight: 'rgba(2, 132, 199, 0.28)',
      lastDark: 'rgba(2, 132, 199, 0.36)',
      selected: 'rgba(2, 132, 199, 0.40)',
      selectedRing: '#0284C7',
      legalDotLight: 'rgba(15, 23, 42, 0.30)',
      legalDotDark: 'rgba(248, 250, 252, 0.40)',
      legalRingLight: 'rgba(15, 23, 42, 0.36)',
      legalRingDark: 'rgba(248, 250, 252, 0.46)',
    },
    editorWells: {
      whiteWellBg: '#1E293B',
      whiteTileBg: '#334155',
      whiteWellLabel: '#FFFFFF',
      blackWellBg: '#CBD5E1',
      blackTileBg: '#E2E8F0',
      blackWellLabel: '#0F172A',
      blackActiveBorder: '#0284C7',
    },
    exportCanvas: {
      bg: '#F8FAFC',
      title: '#0F172A',
      subtitle: '#475569',
      meta: '#64748B',
      accent: '#0284C7',
      lastMoveOverlay: 'rgba(2, 132, 199, 0.32)',
    },
  },
  // 13. Lavender Dark
  {
    id: 'lavender-dark',
    family: 'lavender',
    mode: 'dark',
    label: 'Lavender Dark',
    subtitle: 'Twilight plum & iris',
    isDark: true,
    defaultBoard: 'lavender',
    chromePreview: {
      bg: '#14111b',
      surface: '#1e1929',
      elevated: '#282136',
      text: '#f1eef7',
      accent: '#a78ce8',
    },
    pieces: {
      white: { fill: '#F1EEF7', stroke: '#221A33', detail: '#655785', highlight: '#FFFFFF' },
      black: { fill: '#211A30', stroke: '#D3CAE6', detail: '#9F8EC4', highlight: '#453860' },
    },
    highlights: {
      lastLight: 'rgba(167, 140, 232, 0.34)',
      lastDark: 'rgba(167, 140, 232, 0.38)',
      selected: 'rgba(167, 140, 232, 0.46)',
      selectedRing: '#A78CE8',
      legalDotLight: 'rgba(34, 26, 51, 0.32)',
      legalDotDark: 'rgba(241, 238, 247, 0.42)',
      legalRingLight: 'rgba(34, 26, 51, 0.38)',
      legalRingDark: 'rgba(241, 238, 247, 0.48)',
    },
    editorWells: {
      whiteWellBg: '#241E32',
      whiteTileBg: '#302842',
      whiteWellLabel: '#F1EEF7',
      blackWellBg: '#D4CCE3',
      blackTileBg: '#E1DAEC',
      blackWellLabel: '#1F182D',
      blackActiveBorder: '#5F41A8',
    },
    exportCanvas: {
      bg: '#14111B',
      title: '#F1EEF7',
      subtitle: '#C4BBD6',
      meta: '#A398B8',
      accent: '#A78CE8',
      lastMoveOverlay: 'rgba(167, 140, 232, 0.36)',
    },
  },
  // 14. Lavender Light
  {
    id: 'lavender-light',
    family: 'lavender',
    mode: 'light',
    label: 'Lavender Light',
    subtitle: 'Soft mist & royal violet',
    isDark: false,
    defaultBoard: 'lavender',
    chromePreview: {
      bg: '#f2eff7',
      surface: '#faf8fd',
      elevated: '#e2dceb',
      text: '#1f182d',
      accent: '#5f41a8',
    },
    pieces: {
      white: { fill: '#FAF8FD', stroke: '#231A35', detail: '#645486', highlight: '#FFFFFF' },
      black: { fill: '#221A32', stroke: '#D4CAE8', detail: '#9784BD', highlight: '#463763' },
    },
    highlights: {
      lastLight: 'rgba(95, 65, 168, 0.26)',
      lastDark: 'rgba(95, 65, 168, 0.36)',
      selected: 'rgba(95, 65, 168, 0.38)',
      selectedRing: '#5F41A8',
      legalDotLight: 'rgba(31, 24, 45, 0.30)',
      legalDotDark: 'rgba(242, 239, 247, 0.40)',
      legalRingLight: 'rgba(31, 24, 45, 0.36)',
      legalRingDark: 'rgba(242, 239, 247, 0.46)',
    },
    editorWells: {
      whiteWellBg: '#272038',
      whiteTileBg: '#342B4A',
      whiteWellLabel: '#FAF8FD',
      blackWellBg: '#D8D1E6',
      blackTileBg: '#E4DFEE',
      blackWellLabel: '#1F182D',
      blackActiveBorder: '#5F41A8',
    },
    exportCanvas: {
      bg: '#F2EFF7',
      title: '#1F182D',
      subtitle: '#4A3E63',
      meta: '#63567D',
      accent: '#5F41A8',
      lastMoveOverlay: 'rgba(95, 65, 168, 0.32)',
    },
  },
];

const VALID_THEME_IDS = new Set<string>([
  'parlor-dark',
  'parlor-light',
  'emerald-dark',
  'emerald-light',
  'amoled-dark',
  'amoled-light',
  'orange-dark',
  'orange-light',
  'slate-dark',
  'slate-light',
  'crimson-dark',
  'crimson-light',
  'lavender-dark',
  'lavender-light',
  'dark',
  'light',
  'amoled',
  'tournament',
  'slate',
]);

const VALID_THEME_FAMILIES = new Set<ThemeFamily>([
  'parlor',
  'emerald',
  'amoled',
  'orange',
  'slate',
  'crimson',
  'lavender',
]);

const VALID_BOARD_PALETTES = new Set<string>([
  'walnut',
  'slate',
  'tournament',
  'orange',
  'emerald',
  'ocean',
  'midnight',
  'crimson',
  'amber',
  'lavender',
]);

export function resolveThemeFamilyAndMode(
  themeOrFamily: string | undefined | null,
  explicitMode?: ColorMode
): { family: ThemeFamily; mode: ColorMode } {
  if (!themeOrFamily) return { family: 'parlor', mode: explicitMode ?? 'dark' };
  switch (themeOrFamily) {
    case 'parlor':
      return { family: 'parlor', mode: explicitMode ?? 'dark' };
    case 'parlor-dark':
    case 'dark':
      return { family: 'parlor', mode: 'dark' };
    case 'parlor-light':
    case 'light':
      return { family: 'parlor', mode: 'light' };
    case 'emerald':
      return { family: 'emerald', mode: explicitMode ?? 'dark' };
    case 'emerald-dark':
      return { family: 'emerald', mode: 'dark' };
    case 'emerald-light':
      return { family: 'emerald', mode: 'light' };
    case 'amoled':
    case 'midnight':
      return { family: 'amoled', mode: explicitMode ?? 'dark' };
    case 'amoled-dark':
    case 'midnight-dark':
      return { family: 'amoled', mode: 'dark' };
    case 'amoled-light':
    case 'midnight-light':
      return { family: 'amoled', mode: 'light' };
    case 'orange':
    case 'tournament':
      return { family: 'orange', mode: explicitMode ?? 'dark' };
    case 'orange-dark':
    case 'tournament-dark':
      return { family: 'orange', mode: 'dark' };
    case 'orange-light':
    case 'tournament-light':
      return { family: 'orange', mode: 'light' };
    case 'slate':
      return { family: 'slate', mode: explicitMode ?? 'light' };
    case 'slate-dark':
      return { family: 'slate', mode: 'dark' };
    case 'slate-light':
      return { family: 'slate', mode: 'light' };
    case 'crimson':
      return { family: 'crimson', mode: explicitMode ?? 'dark' };
    case 'crimson-dark':
      return { family: 'crimson', mode: 'dark' };
    case 'crimson-light':
      return { family: 'crimson', mode: 'light' };
    case 'amber':
    case 'amber-dark':
      return { family: 'amoled', mode: 'dark' };
    case 'amber-light':
      return { family: 'amoled', mode: 'light' };
    case 'lavender':
      return { family: 'lavender', mode: explicitMode ?? 'dark' };
    case 'lavender-dark':
      return { family: 'lavender', mode: 'dark' };
    case 'lavender-light':
      return { family: 'lavender', mode: 'light' };
    default:
      return { family: 'parlor', mode: explicitMode ?? 'dark' };
  }
}

export function getThemeTriadId(family: ThemeFamily, mode: ColorMode): ThemeTriadId {
  return `${family}-${mode}` as ThemeTriadId;
}

export function toggleColorMode(mode: ColorMode): ColorMode {
  return mode === 'dark' ? 'light' : 'dark';
}

export function toggleThemeMode(
  currentTheme: ThemeMode | ThemeFamily,
  currentMode?: ColorMode
): ThemeTriadId {
  const resolved = resolveThemeFamilyAndMode(currentTheme, currentMode);
  const nextMode = toggleColorMode(currentMode ?? resolved.mode);
  return getThemeTriadId(resolved.family, nextMode);
}

export function sanitizeThemeFamily(value: unknown): ThemeFamily {
  if (typeof value === 'string' && VALID_THEME_FAMILIES.has(value as ThemeFamily)) {
    return value as ThemeFamily;
  }
  if (typeof value === 'string') {
    return resolveThemeFamilyAndMode(value).family;
  }
  return 'parlor';
}

export function sanitizeColorMode(value: unknown, fallback: ColorMode = 'dark'): ColorMode {
  if (value === 'dark' || value === 'light') return value;
  return fallback;
}

export function sanitizeThemeMode(value: unknown): ThemeMode {
  if (typeof value === 'string' && VALID_THEME_IDS.has(value)) {
    return value as ThemeMode;
  }
  return 'parlor-dark';
}

export function sanitizeBoardPaletteChoice(value: unknown): BoardPaletteChoice {
  if (value === 'match') return 'match';
  if (typeof value === 'string' && VALID_BOARD_PALETTES.has(value)) {
    return value as BoardPalette;
  }
  return 'match';
}

export function getThemeTriad(
  themeOrFamily: string | undefined | null,
  mode?: ColorMode
): ThemeTriadSpec {
  const resolved = resolveThemeFamilyAndMode(themeOrFamily, mode);
  const targetMode = mode ?? resolved.mode;
  const targetId = getThemeTriadId(resolved.family, targetMode);
  const found =
    THEME_TRIADS.find((t) => t.id === targetId) ??
    THEME_TRIADS.find((t) => t.family === resolved.family && t.mode === targetMode);
  return found ?? THEME_TRIADS[0];
}

export function nextThemeMode(current: ThemeMode): ThemeMode {
  return toggleThemeMode(current);
}

export function resolveEffectiveBoardPalette(
  themeOrFamily: ThemeMode | ThemeFamily,
  choice: BoardPaletteChoice | undefined,
  mode?: ColorMode
): BoardPalette {
  if (!choice || choice === 'match') {
    return getThemeTriad(themeOrFamily, mode).defaultBoard;
  }
  return VALID_BOARD_PALETTES.has(choice)
    ? choice
    : getThemeTriad(themeOrFamily, mode).defaultBoard;
}
