import manifestJson from '@model-manifest';

export const MAIA3_ELO_MIN = 600;
export const MAIA3_ELO_MAX = 2600;
export const STOCKFISH_ELO_MIN = 250;
export const STOCKFISH_ELO_MAX = 3190;

export const MAIA3_PRESETS = [600, 1000, 1300, 1600, 2000, 2300, 2600] as const;
export const STOCKFISH_PRESETS = [500, 1000, 1350, 1600, 2000, 2500, 3000] as const;

export type EngineKind = 'maia3' | 'stockfish19';

export type StrengthSelection =
  | { kind: 'elo'; elo: number }
  | { kind: 'max' };

export type ColorChoice = 'w' | 'b' | 'random';

export type TimeControlCategory = 'untimed' | 'bullet' | 'blitz' | 'rapid' | 'classical' | 'custom';

export interface TimeControlPreset {
  id: string;
  label: string;
  category: TimeControlCategory;
  baseMs: number;
  incrementMs: number;
}

export const TIME_CONTROL_PRESETS: TimeControlPreset[] = [
  { id: 'untimed', label: 'Untimed', category: 'untimed', baseMs: 0, incrementMs: 0 },
  { id: 'bullet_1_0', label: '1+0 Bullet', category: 'bullet', baseMs: 60_000, incrementMs: 0 },
  { id: 'bullet_2_1', label: '2+1 Bullet', category: 'bullet', baseMs: 120_000, incrementMs: 1_000 },
  { id: 'blitz_3_0', label: '3+0 Blitz', category: 'blitz', baseMs: 180_000, incrementMs: 0 },
  { id: 'blitz_3_2', label: '3+2 Blitz', category: 'blitz', baseMs: 180_000, incrementMs: 2_000 },
  { id: 'blitz_5_0', label: '5+0 Blitz', category: 'blitz', baseMs: 300_000, incrementMs: 0 },
  { id: 'rapid_10_0', label: '10+0 Rapid', category: 'rapid', baseMs: 600_000, incrementMs: 0 },
  { id: 'rapid_15_10', label: '15+10 Rapid', category: 'rapid', baseMs: 900_000, incrementMs: 10_000 },
  { id: 'classical_30_0', label: '30+0 Classical', category: 'classical', baseMs: 1_800_000, incrementMs: 0 },
];

export interface ParlorBot {
  id: string;
  name: string;
  elo: number;
  engine: EngineKind;
  style: string;
  skillHint: number;
}

export const PARLOR_BOTS: ParlorBot[] = [
  {
    id: 'bot_pip',
    name: 'Pip',
    elo: 600,
    engine: 'maia3',
    style: 'Just learned the parlor rules; plays lively, forgiving chess.',
    skillHint: 0,
  },
  {
    id: 'bot_bramble',
    name: 'Bramble',
    elo: 800,
    engine: 'maia3',
    style: 'Loves pushing flank pawns and trading pieces early.',
    skillHint: 0,
  },
  {
    id: 'bot_elias',
    name: 'Elias',
    elo: 900,
    engine: 'maia3',
    style: 'Keeps pieces defended and waits patiently for stray blunders.',
    skillHint: 0,
  },
  {
    id: 'bot_clara',
    name: 'Clara',
    elo: 1000,
    engine: 'maia3',
    style: 'Develops knights before bishops and castles promptly.',
    skillHint: 0,
  },
  {
    id: 'bot_tomas',
    name: 'Tomas',
    elo: 1150,
    engine: 'maia3',
    style: 'Direct attacker who hunts undefended pieces.',
    skillHint: 0,
  },
  {
    id: 'bot_maren',
    name: 'Maren',
    elo: 1300,
    engine: 'maia3',
    style: 'Calm club player favoring solid pawn structures.',
    skillHint: 0,
  },
  {
    id: 'bot_rowan',
    name: 'Rowan',
    elo: 1500,
    engine: 'maia3',
    style: 'Spots simple forks and enjoys open central files.',
    skillHint: 0,
  },
  {
    id: 'bot_juno',
    name: 'Juno',
    elo: 1600,
    engine: 'maia3',
    style: 'Opens diagonals early and launches bold kingside sacrifices.',
    skillHint: 0,
  },
  {
    id: 'bot_nadia',
    name: 'Nadia',
    elo: 1700,
    engine: 'maia3',
    style: 'Balances tactical counterplay with tidy endgame technique.',
    skillHint: 0,
  },
  {
    id: 'bot_gideon',
    name: 'Gideon',
    elo: 1900,
    engine: 'maia3',
    style: 'Patient positional grinder who targets weak squares.',
    skillHint: 0,
  },
  {
    id: 'bot_sora',
    name: 'Sora',
    elo: 2100,
    engine: 'maia3',
    style: 'Dynamic calculator comfortable with imbalanced positions.',
    skillHint: 0,
  },
  {
    id: 'bot_corvus',
    name: 'Corvus',
    elo: 2250,
    engine: 'maia3',
    style: 'Trades into razor-thin endgames and converts small edges.',
    skillHint: 0,
  },
  {
    id: 'bot_harlow',
    name: 'Harlow',
    elo: 2350,
    engine: 'maia3',
    style: 'Sharp tactician punishing slow development immediately.',
    skillHint: 0,
  },
  {
    id: 'bot_verona',
    name: 'Verona',
    elo: 2600,
    engine: 'maia3',
    style: 'Strongest human-style parlor opponent.',
    skillHint: 0,
  },
  {
    id: 'bot_archivist',
    name: 'The Archivist',
    elo: STOCKFISH_ELO_MAX,
    engine: 'stockfish19',
    style: 'Full-strength opponent for deep testing.',
    skillHint: 20,
  },
];

export const REPO_SOURCE_URL = 'https://github.com/ogdrinkscoffee/Levi-s-Castle';
export const STOCKFISH_JS_SOURCE_URL = 'https://github.com/nmrugg/stockfish.js';
export const MAIA3_SOURCE_URL = 'https://github.com/CSSLab/maia3';
export const MAIA3_ONNX_SOURCE_URL = 'https://huggingface.co/bqrio/maia3-onnx';
export const MAIA3_FP16_FALLBACK_URL =
  'https://huggingface.co/bqrio/maia3-onnx/resolve/main/maia3-5m.fp16.onnx';
export const MAIA3_JS_SOURCE_URL = 'https://www.npmjs.com/package/maia3-js';
export const ORT_WEB_SOURCE_URL = 'https://github.com/microsoft/onnxruntime';

export const MAIA3_FP16_EXPECTED_BYTES = 10_755_531;
export const MAIA3_FP16_SHA256 =
  'ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa';

export const EU_AI_ACT_DISCLOSURE =
  'AI Opponent Notice (EU AI Act Art. 50): Moves played by Stockfish 19 or Maia-3 are generated locally by an artificial chess engine, not a human player.';

export interface ModelPackDescriptor {
  id: string;
  filename: string;
  expectedBytes: number;
  sha256: string | null;
  upstreamLicense: string | null;
  sourceUrl: string | null;
  enabled: boolean;
  status: string;
}

export function getMaia3PackStatus(): ModelPackDescriptor {
  const manifestEntry = manifestJson.models.find((m) => m.id === 'maia3_5m_fp16');
  const upstreamLicense = manifestEntry?.upstream_license ?? 'AGPL-3.0';
  return {
    id: 'maia3_5m_fp16',
    filename: 'maia3-5m.fp16.onnx',
    expectedBytes: MAIA3_FP16_EXPECTED_BYTES,
    sha256: MAIA3_FP16_SHA256,
    upstreamLicense,
    sourceUrl: MAIA3_ONNX_SOURCE_URL,
    enabled: true,
    status: 'VERIFIED_BUNDLED_5M_FP16',
  };
}

export function clampMaia3Elo(elo: number): number {
  return Math.min(MAIA3_ELO_MAX, Math.max(MAIA3_ELO_MIN, Math.round(elo)));
}

export function clampStockfishElo(elo: number): number {
  return Math.min(STOCKFISH_ELO_MAX, Math.max(STOCKFISH_ELO_MIN, Math.round(elo)));
}

export function eloPresets(humanLikeMaia3: boolean): readonly number[] {
  return humanLikeMaia3 ? MAIA3_PRESETS : STOCKFISH_PRESETS;
}

/**
 * Single engine-only pill payload — carries NO numeric Elo string so Elo is never duplicated beside itself.
 */
export function formatEngineBadge(engine: EngineKind): {
  engine: EngineKind;
  label: 'Maia-3' | 'Stockfish 19';
  isNeuralHumanImitation: boolean;
} {
  if (engine === 'maia3') {
    return {
      engine: 'maia3',
      label: 'Maia-3',
      isNeuralHumanImitation: true,
    };
  }
  return {
    engine: 'stockfish19',
    label: 'Stockfish 19',
    isNeuralHumanImitation: false,
  };
}

/**
 * Maps `250..3190 + Max` onto Stockfish 19 UCI commands (`crates/engine-host/src/engines/stockfish.rs` parity).
 */
export function buildStockfishStrengthCommands(strength: StrengthSelection): string[] {
  if (strength.kind === 'max') {
    return [
      'setoption name UCI_LimitStrength value false',
      'setoption name Skill Level value 20',
    ];
  }
  const elo = clampStockfishElo(strength.elo);
  if (elo >= 1320) {
    return [
      'setoption name UCI_LimitStrength value true',
      `setoption name UCI_Elo value ${elo}`,
    ];
  }
  const span = 1319 - STOCKFISH_ELO_MIN;
  const offset = elo - STOCKFISH_ELO_MIN;
  const skill = Math.min(7, Math.floor((offset * 7) / Math.max(1, span)));
  return [
    'setoption name UCI_LimitStrength value false',
    `setoption name Skill Level value ${skill}`,
  ];
}

export interface UciInfoScore {
  depth: number;
  multipv: number;
  scoreCp: number | null;
  mateIn: number | null;
  pv: string[];
}

export function parseUciInfoLine(line: string): UciInfoScore | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== 'info') return null;

  let depth = 0;
  let multipv = 1;
  let scoreCp: number | null = null;
  let mateIn: number | null = null;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === 'depth' && i + 1 < tokens.length) {
      const parsed = Number.parseInt(tokens[i + 1], 10);
      if (Number.isFinite(parsed)) depth = parsed;
      i += 1;
    } else if (tok === 'multipv' && i + 1 < tokens.length) {
      const parsed = Number.parseInt(tokens[i + 1], 10);
      if (Number.isFinite(parsed)) multipv = parsed;
      i += 1;
    } else if (tok === 'score' && i + 2 < tokens.length) {
      if (tokens[i + 1] === 'cp') {
        const parsed = Number.parseInt(tokens[i + 2], 10);
        if (Number.isFinite(parsed)) {
          scoreCp = parsed;
          mateIn = null;
        }
        i += 2;
      } else if (tokens[i + 1] === 'mate') {
        const parsed = Number.parseInt(tokens[i + 2], 10);
        if (Number.isFinite(parsed)) {
          mateIn = parsed;
          scoreCp = null;
        }
        i += 2;
      }
    } else if (tok === 'pv') {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  if (scoreCp === null && mateIn === null) return null;
  return { depth, multipv, scoreCp, mateIn, pv };
}

export interface UciBestMoveResult {
  bestMove: string;
  ponder: string | null;
}

export function parseUciBestMoveLine(line: string): UciBestMoveResult | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== 'bestmove' || !tokens[1] || tokens[1] === '(none)') {
    return null;
  }
  const ponderIdx = tokens.indexOf('ponder');
  const ponder =
    ponderIdx >= 0 && ponderIdx + 1 < tokens.length ? tokens[ponderIdx + 1] : null;
  return { bestMove: tokens[1], ponder };
}

export function formatClockMs(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  if (safeMs < 20_000) {
    const tenths = Math.floor(safeMs / 100);
    const secs = Math.floor(tenths / 10);
    const remTenths = tenths % 10;
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    if (mins > 0) {
      return `${mins}:${String(remSecs).padStart(2, '0')}`;
    }
    return `0:${String(remSecs).padStart(2, '0')}.${remTenths}`;
  }
  const totalSecs = Math.ceil(safeMs / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
