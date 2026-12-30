import {z} from 'zod';
import type {BoardTheme} from '../../packages/contracts/src/index.ts';

/**
 * Extended display palettes, bot selections, and device preferences kept strictly
 * local so Firestore UserPreferencesSchema and firestore.rules stay 100% untouched.
 */
export type ExtendedBoardTheme =
  | BoardTheme
  | 'emerald'
  | 'ocean'
  | 'midnight';

export const ExtendedBoardThemeSchema = z.enum([
  'walnut',
  'slate',
  'tournament',
  'emerald',
  'ocean',
  'midnight',
]);

export const BuiltInBotIdSchema = z.enum([
  'niblet',
  'pip',
  'toby',
  'bram',
  'rowan',
  'sable',
  'marlowe',
  'kestrel',
  'vesper',
  'aegis',
]);

export const BotSelectionIdSchema = z.union([BuiltInBotIdSchema, z.literal('custom')]);

export const SliderPlaystyleSchema = z.enum([
  'balanced',
  'aggressive',
  'defensive',
  'positional',
  'chaotic',
]);

export const EngineModeSchema = z.enum(['pure-ts', 'stockfish-19', 'maia-2']);
export type EngineModePreference = z.infer<typeof EngineModeSchema>;

export const GameBotMetaSchema = z.object({
  botProfileId: BotSelectionIdSchema,
  botName: z.string().max(40),
  targetElo: z.number().int().min(250).max(3200),
  playstyle: z.enum([
    'balanced',
    'aggressive',
    'defensive',
    'positional',
    'chaotic',
    'tactical',
    'endgame',
  ]),
  engineKind: EngineModeSchema.optional(),
  uncapped: z.boolean().optional(),
});

const OpeningMasteryEntrySchema = z.object({
  attempts: z.number().int().min(0),
  cleanRuns: z.number().int().min(0),
  bestStreak: z.number().int().min(0),
  currentStreak: z.number().int().min(0),
});

export const LocalExtrasSchema = z.object({
  displayTheme: ExtendedBoardThemeSchema,
  autoPromoteQueen: z.boolean(),
  confirmMove: z.boolean(),
  showThreats: z.boolean(),
  showEvalBar: z.boolean(),
  hapticsEnabled: z.boolean(),
  lowBatteryMode: z.boolean().default(false),
  railCollapsed: z.boolean().default(false),
  railCollapsedSetByUser: z.boolean().default(false),
  engineMode: EngineModeSchema.default('pure-ts'),
  engineModeSetByUser: z.boolean().default(false),
  stockfishElo: z.number().int().min(1320).max(3190).default(1500),
  stockfishUncapped: z.boolean().default(false),
  maiaElo: z.number().int().min(1100).max(2000).default(1500),
  selectedBotId: BotSelectionIdSchema.default('rowan'),
  customElo: z.number().int().min(250).max(2000).default(1050),
  customPlaystyle: SliderPlaystyleSchema.default('balanced'),
  gameMetaById: z.record(z.string().max(128), GameBotMetaSchema).default({}),
  archivedGameIds: z.array(z.string().max(128)).max(500),
  hintsByGame: z.record(z.string().max(128), z.number().int().min(0)),
  dailyPuzzleStreak: z.number().int().min(0),
  dailyLastCompletedDate: z.string().max(16).nullable(),
  puzzleRushBestTimed: z.number().int().min(0),
  puzzleRushBestSurvival: z.number().int().min(0),
  openingMastery: z.record(z.string().max(64), OpeningMasteryEntrySchema),
  endgameCompletions: z.record(z.string().max(64), z.number().int().min(0)),
  hasExportedPgn: z.boolean(),
});

export type LocalExtrasState = z.infer<typeof LocalExtrasSchema>;

export const DEFAULT_LOCAL_EXTRAS: LocalExtrasState = {
  displayTheme: 'walnut',
  autoPromoteQueen: false,
  confirmMove: false,
  showThreats: false,
  showEvalBar: true,
  hapticsEnabled: false,
  lowBatteryMode: false,
  railCollapsed: false,
  railCollapsedSetByUser: false,
  engineMode: 'pure-ts',
  engineModeSetByUser: false,
  stockfishElo: 1500,
  stockfishUncapped: false,
  maiaElo: 1500,
  selectedBotId: 'rowan',
  customElo: 1050,
  customPlaystyle: 'balanced',
  gameMetaById: {},
  archivedGameIds: [],
  hintsByGame: {},
  dailyPuzzleStreak: 0,
  dailyLastCompletedDate: null,
  puzzleRushBestTimed: 0,
  puzzleRushBestSurvival: 0,
  openingMastery: {},
  endgameCompletions: {},
  hasExportedPgn: false,
};

const EXTRAS_STORAGE_KEY = 'levis_rook_extras_v1';

export function mapDisplayThemeToCloudTheme(theme: ExtendedBoardTheme): BoardTheme {
  if (theme === 'walnut' || theme === 'slate' || theme === 'tournament') {
    return theme;
  }
  if (theme === 'emerald') return 'tournament';
  return 'slate';
}

export function loadLocalExtras(): LocalExtrasState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {...DEFAULT_LOCAL_EXTRAS};
  }
  try {
    const raw = window.localStorage.getItem(EXTRAS_STORAGE_KEY);
    if (!raw) {
      return {...DEFAULT_LOCAL_EXTRAS};
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = LocalExtrasSchema.safeParse(parsed);
    if (!validated.success) {
      return {...DEFAULT_LOCAL_EXTRAS};
    }
    return validated.data;
  } catch {
    return {...DEFAULT_LOCAL_EXTRAS};
  }
}

export function saveLocalExtras(state: LocalExtrasState): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(EXTRAS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage quota or privacy mode failure; fail silently without crashing gameplay.
  }
}

export function clearLocalExtras(): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.removeItem(EXTRAS_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}
