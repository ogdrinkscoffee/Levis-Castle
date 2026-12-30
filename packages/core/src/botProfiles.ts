import type {BotDifficulty} from '../../contracts/src/index.ts';

export type SliderPlaystyle =
  | 'balanced'
  | 'aggressive'
  | 'defensive'
  | 'positional'
  | 'chaotic';

export type BotPlaystyle = SliderPlaystyle | 'tactical' | 'endgame';

export type BuiltInBotId =
  | 'niblet'
  | 'pip'
  | 'toby'
  | 'bram'
  | 'rowan'
  | 'sable'
  | 'marlowe'
  | 'kestrel'
  | 'vesper'
  | 'aegis';

export type BotSelectionId = BuiltInBotId | 'custom';

export interface PlaystyleWeights {
  readonly centerControl: number;
  readonly kingSafety: number;
  readonly enemyKingPressure: number;
  readonly bishopPairCp: number;
  readonly pawnStructure: number;
  readonly aggression: number;
  readonly rookOpenFileCp: number;
  readonly endgameKingActivity: number;
  readonly checkOrderBias: number;
}

export interface BotSearchTuning {
  readonly depth: number;
  readonly quiesceDepth: number;
  readonly maxCheckExtensions: number;
  readonly noise: number;
  readonly blunderChance: number;
  readonly topCandidateWindow: number;
  readonly maxNodes: number;
  readonly timeBudgetMs: number;
}

export interface ExtendedBotProfile {
  readonly id: BotSelectionId;
  readonly name: string;
  readonly estimatedElo: number;
  readonly ratingLabel: string;
  readonly tierLabel: string;
  readonly playstyle: BotPlaystyle;
  readonly playstyleLabel: string;
  readonly tagline: string;
  readonly ratingDisclaimer: string;
  readonly contractDifficulty: BotDifficulty;
  readonly searchConfig: BotSearchTuning;
  readonly weights: PlaystyleWeights;
  readonly depthSummary: string;
  readonly isApex?: boolean;
  readonly engineKind?: 'pure-ts' | 'stockfish-19' | 'maia-2';
}

export interface BuiltInBotProfile extends ExtendedBotProfile {
  readonly id: BuiltInBotId;
}

export const BOT_RATING_DISCLAIMER =
  'Estimated strength (pure-TS engine — unbenchmarked, not FIDE or Stockfish)';

export const SLIDER_PLAYSTYLE_OPTIONS: readonly {
  readonly id: SliderPlaystyle;
  readonly label: string;
  readonly summary: string;
}[] = [
  {id: 'balanced', label: 'Balanced', summary: 'Even material, king safety, and center play'},
  {id: 'aggressive', label: 'Aggressive', summary: 'Advances toward the enemy king and favors attacks'},
  {id: 'defensive', label: 'Defensive', summary: 'Guards the king, keeps pawns compact, prefers solidity'},
  {id: 'positional', label: 'Positional', summary: 'Prizes bishop pairs, open files, and pawn structure'},
  {id: 'chaotic', label: 'Chaotic', summary: 'Wider move variance and speculative sharp lines'},
];

export const PLAYSTYLE_WEIGHTS: Record<BotPlaystyle, PlaystyleWeights> = {
  balanced: {
    centerControl: 1.0,
    kingSafety: 1.0,
    enemyKingPressure: 0.4,
    bishopPairCp: 24,
    pawnStructure: 1.0,
    aggression: 0.3,
    rookOpenFileCp: 16,
    endgameKingActivity: 1.0,
    checkOrderBias: 0,
  },
  aggressive: {
    centerControl: 1.15,
    kingSafety: 0.72,
    enemyKingPressure: 1.85,
    bishopPairCp: 28,
    pawnStructure: 0.8,
    aggression: 1.75,
    rookOpenFileCp: 24,
    endgameKingActivity: 1.15,
    checkOrderBias: 35,
  },
  defensive: {
    centerControl: 0.9,
    kingSafety: 1.8,
    enemyKingPressure: 0.15,
    bishopPairCp: 20,
    pawnStructure: 1.4,
    aggression: -0.25,
    rookOpenFileCp: 12,
    endgameKingActivity: 0.9,
    checkOrderBias: -10,
  },
  positional: {
    centerControl: 1.45,
    kingSafety: 1.2,
    enemyKingPressure: 0.45,
    bishopPairCp: 46,
    pawnStructure: 1.65,
    aggression: 0.25,
    rookOpenFileCp: 32,
    endgameKingActivity: 1.35,
    checkOrderBias: 0,
  },
  chaotic: {
    centerControl: 0.85,
    kingSafety: 0.45,
    enemyKingPressure: 1.4,
    bishopPairCp: 16,
    pawnStructure: 0.55,
    aggression: 1.5,
    rookOpenFileCp: 18,
    endgameKingActivity: 0.85,
    checkOrderBias: 45,
  },
  tactical: {
    centerControl: 1.25,
    kingSafety: 1.05,
    enemyKingPressure: 1.35,
    bishopPairCp: 34,
    pawnStructure: 1.15,
    aggression: 1.1,
    rookOpenFileCp: 26,
    endgameKingActivity: 1.2,
    checkOrderBias: 25,
  },
  endgame: {
    centerControl: 1.3,
    kingSafety: 1.25,
    enemyKingPressure: 0.8,
    bishopPairCp: 42,
    pawnStructure: 1.7,
    aggression: 0.55,
    rookOpenFileCp: 30,
    endgameKingActivity: 1.75,
    checkOrderBias: 15,
  },
};

export function formatPlaystyleLabel(style: BotPlaystyle): string {
  switch (style) {
    case 'aggressive':
      return 'Aggressive';
    case 'defensive':
      return 'Defensive';
    case 'positional':
      return 'Positional';
    case 'chaotic':
      return 'Chaotic';
    case 'tactical':
      return 'Tactical';
    case 'endgame':
      return 'Endgame';
    default:
      return 'Balanced';
  }
}

export function mapEloToContractDifficulty(elo: number): BotDifficulty {
  if (elo < 800) return 'beginner';
  if (elo < 1350) return 'casual';
  if (elo < 1750) return 'club';
  return 'master';
}

export const EXTENDED_BOT_PROFILES: readonly BuiltInBotProfile[] = [
  {
    id: 'niblet',
    name: 'Niblet',
    estimatedElo: 250,
    ratingLabel: '~250 est.',
    tierLabel: 'Novice',
    playstyle: 'chaotic',
    playstyleLabel: 'Chaotic',
    tagline: 'Playful 1-ply intuition with frequent tactical oversights',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'beginner',
    depthSummary: 'Depth 1 + high variance',
    searchConfig: {
      depth: 1,
      quiesceDepth: 0,
      maxCheckExtensions: 0,
      noise: 420,
      blunderChance: 0.42,
      topCandidateWindow: 6,
      maxNodes: 2_500,
      timeBudgetMs: 250,
    },
    weights: PLAYSTYLE_WEIGHTS.chaotic,
  },
  {
    id: 'pip',
    name: 'Pip',
    estimatedElo: 500,
    ratingLabel: '~500 est.',
    tierLabel: 'Beginner',
    playstyle: 'balanced',
    playstyleLabel: 'Balanced',
    tagline: 'Learns opening development, misses multi-move captures',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'beginner',
    depthSummary: 'Depth 1 + light variance',
    searchConfig: {
      depth: 1,
      quiesceDepth: 0,
      maxCheckExtensions: 0,
      noise: 220,
      blunderChance: 0.18,
      topCandidateWindow: 4,
      maxNodes: 4_000,
      timeBudgetMs: 350,
    },
    weights: PLAYSTYLE_WEIGHTS.balanced,
  },
  {
    id: 'toby',
    name: 'Toby',
    estimatedElo: 700,
    ratingLabel: '~700 est.',
    tierLabel: 'Skirmisher',
    playstyle: 'aggressive',
    playstyleLabel: 'Aggressive',
    tagline: 'Pushes forward with early checks while overlooking counters',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'beginner',
    depthSummary: 'Depth 1 + 1-ply capture check',
    searchConfig: {
      depth: 1,
      quiesceDepth: 1,
      maxCheckExtensions: 0,
      noise: 165,
      blunderChance: 0.1,
      topCandidateWindow: 3,
      maxNodes: 5_500,
      timeBudgetMs: 450,
    },
    weights: PLAYSTYLE_WEIGHTS.aggressive,
  },
  {
    id: 'bram',
    name: 'Bram',
    estimatedElo: 850,
    ratingLabel: '~850 est.',
    tierLabel: 'Defender',
    playstyle: 'defensive',
    playstyleLabel: 'Defensive',
    tagline: 'Tucks the king away and reinforces pawns before advancing',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'casual',
    depthSummary: 'Depth 2 + solid shelter bias',
    searchConfig: {
      depth: 2,
      quiesceDepth: 0,
      maxCheckExtensions: 0,
      noise: 135,
      blunderChance: 0.06,
      topCandidateWindow: 3,
      maxNodes: 7_000,
      timeBudgetMs: 500,
    },
    weights: PLAYSTYLE_WEIGHTS.defensive,
  },
  {
    id: 'rowan',
    name: 'Rowan',
    estimatedElo: 1050,
    ratingLabel: '~1050 est.',
    tierLabel: 'Casual',
    playstyle: 'balanced',
    playstyleLabel: 'Balanced',
    tagline: 'Clean depth-2 fundamentals with modest tactical tolerance',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'casual',
    depthSummary: 'Depth 2 + balanced weights',
    searchConfig: {
      depth: 2,
      quiesceDepth: 0,
      maxCheckExtensions: 0,
      noise: 105,
      blunderChance: 0.02,
      topCandidateWindow: 3,
      maxNodes: 8_500,
      timeBudgetMs: 600,
    },
    weights: PLAYSTYLE_WEIGHTS.balanced,
  },
  {
    id: 'sable',
    name: 'Sable',
    estimatedElo: 1250,
    ratingLabel: '~1250 est.',
    tierLabel: 'Tactician',
    playstyle: 'aggressive',
    playstyleLabel: 'Aggressive',
    tagline: 'Hunts king-side targets and spots 2-ply tactical captures',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'casual',
    depthSummary: 'Depth 2 + Q2 + 1 check ext',
    searchConfig: {
      depth: 2,
      quiesceDepth: 2,
      maxCheckExtensions: 1,
      noise: 55,
      blunderChance: 0,
      topCandidateWindow: 2,
      maxNodes: 12_000,
      timeBudgetMs: 750,
    },
    weights: PLAYSTYLE_WEIGHTS.aggressive,
  },
  {
    id: 'marlowe',
    name: 'Marlowe',
    estimatedElo: 1450,
    ratingLabel: '~1450 est.',
    tierLabel: 'Club',
    playstyle: 'positional',
    playstyleLabel: 'Positional',
    tagline: 'Fights for open files, bishop pair, and sound pawn chains',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'club',
    depthSummary: 'Depth 2 + Q3 + 1 check ext',
    searchConfig: {
      depth: 2,
      quiesceDepth: 3,
      maxCheckExtensions: 1,
      noise: 25,
      blunderChance: 0,
      topCandidateWindow: 2,
      maxNodes: 16_000,
      timeBudgetMs: 900,
    },
    weights: PLAYSTYLE_WEIGHTS.positional,
  },
  {
    id: 'kestrel',
    name: 'Kestrel',
    estimatedElo: 1600,
    ratingLabel: '~1600 est.',
    tierLabel: 'Strategist',
    playstyle: 'positional',
    playstyleLabel: 'Positional',
    tagline: 'Deep positional planning with zero candidate randomness',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'club',
    depthSummary: 'Depth 3 + Q2 + 1 check ext',
    searchConfig: {
      depth: 3,
      quiesceDepth: 2,
      maxCheckExtensions: 1,
      noise: 10,
      blunderChance: 0,
      topCandidateWindow: 1,
      maxNodes: 22_000,
      timeBudgetMs: 1_050,
    },
    weights: PLAYSTYLE_WEIGHTS.positional,
  },
  {
    id: 'vesper',
    name: 'Vesper',
    estimatedElo: 1800,
    ratingLabel: '~1800 est.',
    tierLabel: 'Expert',
    playstyle: 'tactical',
    playstyleLabel: 'Tactical',
    tagline: 'Sharp depth-3 calculation with full capture quiescence',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'master',
    depthSummary: 'Depth 3 + Q4 + 2 check ext',
    searchConfig: {
      depth: 3,
      quiesceDepth: 4,
      maxCheckExtensions: 2,
      noise: 0,
      blunderChance: 0,
      topCandidateWindow: 1,
      maxNodes: 30_000,
      timeBudgetMs: 1_250,
    },
    weights: PLAYSTYLE_WEIGHTS.tactical,
  },
  {
    id: 'aegis',
    name: 'Aegis',
    estimatedElo: 2000,
    ratingLabel: '~2000 est.',
    tierLabel: 'Apex',
    playstyle: 'endgame',
    playstyleLabel: 'Endgame',
    tagline: 'Bounded depth-4 search with endgame king activation & zero noise',
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: 'master',
    depthSummary: 'Depth 4 + Q4 + 1.4s cap',
    isApex: true,
    searchConfig: {
      depth: 4,
      quiesceDepth: 4,
      maxCheckExtensions: 2,
      noise: 0,
      blunderChance: 0,
      topCandidateWindow: 1,
      maxNodes: 40_000,
      timeBudgetMs: 1_400,
    },
    weights: PLAYSTYLE_WEIGHTS.endgame,
  },
];

export const LEGACY_BOT_DEFAULT_ID: Record<BotDifficulty, BuiltInBotId> = {
  beginner: 'pip',
  casual: 'rowan',
  club: 'marlowe',
  master: 'vesper',
};

export const BOT_CUSTOM_ELO_MIN = 250;
export const BOT_CUSTOM_ELO_MAX = 2000;
export const BOT_CUSTOM_ELO_STEP = 25;

export function clampCustomElo(raw: number): number {
  if (!Number.isFinite(raw)) {
    return 1050;
  }
  const clamped = Math.max(BOT_CUSTOM_ELO_MIN, Math.min(BOT_CUSTOM_ELO_MAX, raw));
  return Math.round(clamped / BOT_CUSTOM_ELO_STEP) * BOT_CUSTOM_ELO_STEP;
}

export function getBuiltInBotProfile(id: string | undefined | null): BuiltInBotProfile | null {
  if (!id) return null;
  return EXTENDED_BOT_PROFILES.find((b) => b.id === id) ?? null;
}

export function resolveBotFromLegacyDifficulty(difficulty: BotDifficulty | null | undefined): BuiltInBotProfile {
  const mappedId = difficulty ? LEGACY_BOT_DEFAULT_ID[difficulty] : 'rowan';
  return getBuiltInBotProfile(mappedId) ?? EXTENDED_BOT_PROFILES[4];
}

function tierLabelForElo(elo: number): string {
  if (elo < 450) return 'Novice';
  if (elo < 800) return 'Beginner';
  if (elo < 1200) return 'Casual';
  if (elo < 1550) return 'Club';
  if (elo < 1850) return 'Expert';
  return 'Apex';
}

export function buildCustomBotProfile(
  rawElo: number,
  playstyle: SliderPlaystyle = 'balanced',
): ExtendedBotProfile {
  const elo = clampCustomElo(rawElo);
  const t = (elo - BOT_CUSTOM_ELO_MIN) / (BOT_CUSTOM_ELO_MAX - BOT_CUSTOM_ELO_MIN);

  const depth = elo < 775 ? 1 : elo < 1525 ? 2 : elo < 1925 ? 3 : 4;
  const quiesceDepth = elo < 625 ? 0 : elo < 1150 ? 1 : elo < 1425 ? 2 : elo < 1725 ? 3 : 4;
  const maxCheckExtensions = elo < 1175 ? 0 : elo < 1725 ? 1 : 2;
  const chaosExtraNoise = playstyle === 'chaotic' ? 75 : 0;
  const baseNoise = elo >= 1750 ? 0 : Math.round(Math.max(0, 400 * Math.pow(1 - t, 1.85)));
  const noise = baseNoise + (elo >= 1850 ? Math.round(chaosExtraNoise * 0.4) : chaosExtraNoise);
  const blunderChance =
    elo >= 1150
      ? 0
      : Math.round(Math.max(0, 0.4 * (1 - (elo - 250) / 900)) * 100) / 100;
  const topCandidateWindow =
    elo < 425
      ? 6
      : elo < 700
        ? 4
        : elo < 1150
          ? 3
          : elo < 1550
            ? 2
            : 1;
  const maxNodes = Math.round(2_500 + t * 37_500);
  const timeBudgetMs = Math.round(280 + t * 1_120);

  const baseWeights = PLAYSTYLE_WEIGHTS[playstyle];
  const playstyleLabel = formatPlaystyleLabel(playstyle);

  return {
    id: 'custom',
    name: `Custom ${elo}`,
    estimatedElo: elo,
    ratingLabel: `~${elo} est.`,
    tierLabel: tierLabelForElo(elo),
    playstyle,
    playstyleLabel,
    tagline: `${playstyleLabel} custom engine tuned around ${elo} estimated Elo`,
    ratingDisclaimer: BOT_RATING_DISCLAIMER,
    contractDifficulty: mapEloToContractDifficulty(elo),
    depthSummary: `Depth ${depth}${quiesceDepth > 0 ? ` + Q${quiesceDepth}` : ''}${
      maxCheckExtensions > 0 ? ` + ${maxCheckExtensions} ext` : ''
    }`,
    isApex: elo >= 1950,
    searchConfig: {
      depth,
      quiesceDepth,
      maxCheckExtensions,
      noise,
      blunderChance,
      topCandidateWindow,
      maxNodes,
      timeBudgetMs,
    },
    weights: baseWeights,
  };
}

export function resolveOpponentProfile(spec?: {
  readonly botProfileId?: string | null;
  readonly difficulty?: BotDifficulty | null;
  readonly targetElo?: number | null;
  readonly playstyle?: BotPlaystyle | null;
}): ExtendedBotProfile {
  if (spec?.botProfileId === 'custom' || (spec?.targetElo != null && !spec?.botProfileId)) {
    const rawStyle = spec?.playstyle;
    const sliderStyle: SliderPlaystyle =
      rawStyle === 'aggressive' ||
      rawStyle === 'defensive' ||
      rawStyle === 'positional' ||
      rawStyle === 'chaotic' ||
      rawStyle === 'balanced'
        ? rawStyle
        : 'balanced';
    return buildCustomBotProfile(spec?.targetElo ?? 1050, sliderStyle);
  }
  const builtIn = getBuiltInBotProfile(spec?.botProfileId);
  if (builtIn) {
    return builtIn;
  }
  return resolveBotFromLegacyDifficulty(spec?.difficulty);
}
