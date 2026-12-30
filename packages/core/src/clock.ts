import {Chess} from 'chess.js';
import type {GameResult, PlayerColor} from '../../contracts/src/index.ts';

export type TimeControlId =
  | 'off'
  | 'bullet_1_0'
  | 'blitz_3_2'
  | 'rapid_10_0'
  | 'classical_15_10';

export interface TimeControlPreset {
  readonly id: TimeControlId;
  readonly label: string;
  readonly initialMs: number;
  readonly incrementMs: number;
}

export const TIME_CONTROLS: readonly TimeControlPreset[] = [
  {id: 'off', label: 'Off', initialMs: 0, incrementMs: 0},
  {id: 'bullet_1_0', label: 'Bullet 1+0', initialMs: 60_000, incrementMs: 0},
  {id: 'blitz_3_2', label: 'Blitz 3+2', initialMs: 180_000, incrementMs: 2_000},
  {id: 'rapid_10_0', label: 'Rapid 10+0', initialMs: 600_000, incrementMs: 0},
  {id: 'classical_15_10', label: 'Classical 15+10', initialMs: 900_000, incrementMs: 10_000},
];

export interface ClockState {
  readonly controlId: TimeControlId;
  readonly incrementMs: number;
  readonly whiteMs: number;
  readonly blackMs: number;
  readonly activeColor: PlayerColor;
  readonly running: boolean;
  readonly paused: boolean;
  readonly lastTickMs: number | null;
  readonly flaggedColor: PlayerColor | null;
}

export function getTimeControlPreset(id: TimeControlId): TimeControlPreset {
  return TIME_CONTROLS.find((preset) => preset.id === id) ?? TIME_CONTROLS[0];
}

export function createClockState(controlId: TimeControlId): ClockState {
  const preset = getTimeControlPreset(controlId);
  return {
    controlId: preset.id,
    incrementMs: preset.incrementMs,
    whiteMs: preset.initialMs,
    blackMs: preset.initialMs,
    activeColor: 'white',
    running: false,
    paused: false,
    lastTickMs: null,
    flaggedColor: null,
  };
}

/**
 * Advances active clock using monotonic elapsed delta (`nowMs - lastTickMs`).
 * Never trusts blind `setInterval` ticks.
 */
export function tickClock(state: ClockState, nowMs: number): ClockState {
  if (
    state.controlId === 'off' ||
    !state.running ||
    state.paused ||
    state.flaggedColor !== null ||
    state.lastTickMs === null
  ) {
    return state;
  }

  const elapsed = Math.max(0, nowMs - state.lastTickMs);
  if (state.activeColor === 'white') {
    const remaining = Math.max(0, state.whiteMs - elapsed);
    const flagged = remaining === 0;
    return {
      ...state,
      whiteMs: remaining,
      lastTickMs: nowMs,
      running: flagged ? false : state.running,
      flaggedColor: flagged ? 'white' : null,
    };
  }

  const remaining = Math.max(0, state.blackMs - elapsed);
  const flagged = remaining === 0;
  return {
    ...state,
    blackMs: remaining,
    lastTickMs: nowMs,
    running: flagged ? false : state.running,
    flaggedColor: flagged ? 'black' : null,
  };
}

export function startOrResumeClock(state: ClockState, nowMs: number): ClockState {
  if (state.controlId === 'off' || state.flaggedColor !== null) {
    return state;
  }
  return {
    ...state,
    running: true,
    paused: false,
    lastTickMs: nowMs,
  };
}

export function pauseClock(state: ClockState, nowMs: number): ClockState {
  if (state.controlId === 'off') {
    return state;
  }
  const ticked = tickClock(state, nowMs);
  return {
    ...ticked,
    paused: true,
    lastTickMs: null,
  };
}

/**
 * Applies increment to the side that just completed a move and swaps active color.
 * Starts the clock automatically on the first move if it had not been started yet.
 */
export function switchClockTurn(
  state: ClockState,
  nowMs: number,
  nextTurn: PlayerColor,
): ClockState {
  if (state.controlId === 'off' || state.flaggedColor !== null) {
    return state;
  }
  const ticked = state.running && !state.paused ? tickClock(state, nowMs) : state;
  if (ticked.flaggedColor !== null) {
    return ticked;
  }

  const mover = ticked.activeColor;
  const whiteMs =
    mover === 'white' ? ticked.whiteMs + ticked.incrementMs : ticked.whiteMs;
  const blackMs =
    mover === 'black' ? ticked.blackMs + ticked.incrementMs : ticked.blackMs;

  return {
    ...ticked,
    whiteMs,
    blackMs,
    activeColor: nextTurn,
    running: true,
    paused: false,
    lastTickMs: nowMs,
  };
}

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  if (clamped < 10_000) {
    const secs = Math.floor(clamped / 1000);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:0${secs}.${tenths}`;
  }
  const totalSeconds = Math.ceil(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Resolves a flag-fall result: awards win to opponent unless opponent clearly has
 * insufficient mating material (lone king, or king + single minor piece).
 */
export function resolveFlagFallResult(
  fen: string,
  flaggedColor: PlayerColor,
): GameResult {
  const opponentColor = flaggedColor === 'white' ? 'b' : 'w';
  try {
    const chess = new Chess(fen);
    let pawns = 0;
    let rooks = 0;
    let queens = 0;
    let bishops = 0;
    let knights = 0;

    for (const row of chess.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== opponentColor || cell.type === 'k') {
          continue;
        }
        if (cell.type === 'p') pawns += 1;
        else if (cell.type === 'r') rooks += 1;
        else if (cell.type === 'q') queens += 1;
        else if (cell.type === 'b') bishops += 1;
        else if (cell.type === 'n') knights += 1;
      }
    }

    const minorCount = bishops + knights;
    if (pawns === 0 && rooks === 0 && queens === 0 && minorCount <= 1) {
      return 'draw';
    }
  } catch {
    // Fall back to standard timeout win if FEN parsing fails unexpectedly.
  }
  return flaggedColor === 'white' ? 'black' : 'white';
}

/* ============================================================================
 * Standalone Over-the-Board (OTB) Clock (Fischer increment & Bronstein delay)
 * ============================================================================ */

export type StandaloneClockMode = 'fischer' | 'bronstein';

export interface StandaloneClockPreset {
  readonly id: string;
  readonly label: string;
  readonly initialMs: number;
  readonly bonusMs: number;
  readonly mode: StandaloneClockMode;
}

export const OTB_CLOCK_PRESETS: readonly StandaloneClockPreset[] = [
  {id: '1+0', label: '1+0', initialMs: 60_000, bonusMs: 0, mode: 'fischer'},
  {id: '3+0', label: '3+0', initialMs: 180_000, bonusMs: 0, mode: 'fischer'},
  {id: '3+2', label: '3+2', initialMs: 180_000, bonusMs: 2_000, mode: 'fischer'},
  {id: '5+0', label: '5+0', initialMs: 300_000, bonusMs: 0, mode: 'fischer'},
  {id: '10+0', label: '10+0', initialMs: 600_000, bonusMs: 0, mode: 'fischer'},
  {id: '15+10', label: '15+10', initialMs: 900_000, bonusMs: 10_000, mode: 'fischer'},
];

export interface StandaloneClockState {
  readonly presetLabel: string;
  readonly initialMs: number;
  readonly bonusMs: number;
  readonly mode: StandaloneClockMode;
  readonly whiteMs: number;
  readonly blackMs: number;
  readonly whiteMoves: number;
  readonly blackMoves: number;
  readonly turnElapsedMs: number;
  readonly activeColor: PlayerColor | null;
  readonly running: boolean;
  readonly paused: boolean;
  readonly locked: boolean;
  readonly lastTickMs: number | null;
  readonly flaggedColor: PlayerColor | null;
}

export function createStandaloneClock(config: {
  readonly label?: string;
  readonly initialMs: number;
  readonly bonusMs: number;
  readonly mode: StandaloneClockMode;
}): StandaloneClockState {
  const initialMs = Math.max(1_000, Math.min(24 * 60 * 60 * 1000, Math.round(config.initialMs)));
  const bonusMs = Math.max(0, Math.min(5 * 60 * 1000, Math.round(config.bonusMs)));
  return {
    presetLabel: config.label ?? `${Math.round(initialMs / 60_000)}+${Math.round(bonusMs / 1000)}`,
    initialMs,
    bonusMs,
    mode: config.mode,
    whiteMs: initialMs,
    blackMs: initialMs,
    whiteMoves: 0,
    blackMoves: 0,
    turnElapsedMs: 0,
    activeColor: null,
    running: false,
    paused: false,
    locked: false,
    lastTickMs: null,
    flaggedColor: null,
  };
}

export function tickStandaloneClock(
  state: StandaloneClockState,
  nowMs: number,
): StandaloneClockState {
  if (
    !state.running ||
    state.paused ||
    state.flaggedColor !== null ||
    state.activeColor === null ||
    state.lastTickMs === null
  ) {
    return state;
  }
  const elapsed = Math.max(0, nowMs - state.lastTickMs);
  const turnElapsedMs = state.turnElapsedMs + elapsed;

  if (state.activeColor === 'white') {
    const remaining = Math.max(0, state.whiteMs - elapsed);
    const flagged = remaining === 0;
    return {
      ...state,
      whiteMs: remaining,
      turnElapsedMs,
      lastTickMs: nowMs,
      running: flagged ? false : state.running,
      flaggedColor: flagged ? 'white' : null,
    };
  }

  const remaining = Math.max(0, state.blackMs - elapsed);
  const flagged = remaining === 0;
  return {
    ...state,
    blackMs: remaining,
    turnElapsedMs,
    lastTickMs: nowMs,
    running: flagged ? false : state.running,
    flaggedColor: flagged ? 'black' : null,
  };
}

/**
 * Handles tapping one side's clock pad.
 * - Before game start (`activeColor === null`), tapping White starts Black's clock (standard OTB)
 *   and tapping Black starts White's clock.
 * - During active play, only tapping the active player's pad finishes their turn, applies
 *   Fischer increment or Bronstein delay refund, increments move counter, and swaps active turn.
 */
export function tapStandaloneClock(
  state: StandaloneClockState,
  tappedColor: PlayerColor,
  nowMs: number,
): StandaloneClockState {
  if (state.flaggedColor !== null) {
    return state;
  }
  if (state.activeColor === null) {
    const opponent: PlayerColor = tappedColor === 'white' ? 'black' : 'white';
    return {
      ...state,
      activeColor: opponent,
      running: true,
      paused: false,
      turnElapsedMs: 0,
      lastTickMs: nowMs,
    };
  }
  if (state.paused || state.activeColor !== tappedColor) {
    return state;
  }

  const ticked = tickStandaloneClock(state, nowMs);
  if (ticked.flaggedColor !== null) {
    return ticked;
  }

  const refund =
    ticked.mode === 'fischer'
      ? ticked.bonusMs
      : Math.min(ticked.bonusMs, Math.round(ticked.turnElapsedMs));
  const nextColor: PlayerColor = tappedColor === 'white' ? 'black' : 'white';

  return {
    ...ticked,
    whiteMs: tappedColor === 'white' ? ticked.whiteMs + refund : ticked.whiteMs,
    blackMs: tappedColor === 'black' ? ticked.blackMs + refund : ticked.blackMs,
    whiteMoves: tappedColor === 'white' ? ticked.whiteMoves + 1 : ticked.whiteMoves,
    blackMoves: tappedColor === 'black' ? ticked.blackMoves + 1 : ticked.blackMoves,
    turnElapsedMs: 0,
    activeColor: nextColor,
    running: true,
    paused: false,
    lastTickMs: nowMs,
  };
}

export function toggleStandaloneClockPause(
  state: StandaloneClockState,
  nowMs: number,
): StandaloneClockState {
  if (state.flaggedColor !== null || state.activeColor === null) {
    return state;
  }
  if (state.running && !state.paused) {
    const ticked = tickStandaloneClock(state, nowMs);
    return {...ticked, paused: true, lastTickMs: null};
  }
  return {...state, running: true, paused: false, lastTickMs: nowMs};
}

export function resetStandaloneClock(state: StandaloneClockState): StandaloneClockState {
  if (state.locked) {
    return state;
  }
  return createStandaloneClock({
    label: state.presetLabel,
    initialMs: state.initialMs,
    bonusMs: state.bonusMs,
    mode: state.mode,
  });
}

export function toggleStandaloneClockLock(
  state: StandaloneClockState,
): StandaloneClockState {
  return {...state, locked: !state.locked};
}

