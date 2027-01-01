import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookMarked,
  Camera,
  Download,
  Flag,
  Handshake,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Undo2,
} from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import { ChessPiece } from '../components/ChessPiece';
import { EvalBar } from '../components/EvalBar';
import { VariantBadge } from '../components/VariantBadge';
import { VariantPocketTray } from '../components/VariantPocketTray';
import type { BookmarkDraft } from '../components/BookmarkStudyModal';
import { exportPositionPng } from '../adapters/boardExport';
import { resolveEffectiveBoardPalette } from '../core/themeTriads';
import { soundEngine } from '../adapters/sound';
import {
  adjudicateFlag,
  canonicalPositionKey,
  claimableDrawReason,
  computeCapturedMaterial,
  evaluateGameOutcome,
  exportPgnSevenTagRoster,
  formatMoveUci,
  type PlayedMoveRecord,
} from '../core/chessEngine';
import { formatClockMs } from '../core/parlorData';
import type { ActiveGameRecord, AppSettings } from '../core/storage';
import { chooseVariantBotMove } from '../variants/bot';
import {
  applyVariantMove,
  computeFogVisibleSquares,
  computeVariantCapturedMaterial,
  createInitialVariantState,
  formatVariantPgnTags,
  getLegalDropSquares,
  getLegalVariantMoves,
  getVariantKingInCheckSquare,
  getVariantTurn,
  redactFogFenForViewer,
  redactFogMoveSanForViewer,
  replayVariantMoves,
  type VariantMove,
} from '../variants/engine';
import {
  HILL_SQUARES,
  getVariantConfig,
  isStandardVariant,
  sanitizeVariantBotTier,
  sanitizeVariantId,
  type DroppablePiece,
  type VariantRuntimeState,
} from '../variants/registry';

import { sharedMaia3, type Maia3Snapshot } from '../engine/maia3WorkerClient';
import { sharedStockfish } from '../engine/stockfishWorkerClient';

export interface BoardMoveAttempt {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}

function safeChessTurn(fen: string): Color {
  const side = fen.trim().split(/\s+/)[1];
  return side === 'b' ? 'b' : 'w';
}

function createSafeChess(fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch (err) {
    console.warn('[PlayScreen] Invalid FEN encountered:', err);
    return null;
  }
}

export interface PlayScreenProps {
  game: ActiveGameRecord | null;
  settings: AppSettings;
  zenMode: boolean;
  onToggleZenMode: () => void;
  onUpdateGame: (next: ActiveGameRecord) => void;
  onFinishAndArchiveGame: (finished: ActiveGameRecord) => void;
  onOpenReview: () => void;
  onNotify: (msg: string) => void;
  boardFlipped: boolean;
  onToggleFlip: () => void;
  onBookmarkPosition?: (draft: BookmarkDraft) => void;
  onUpdateClockMs?: (whiteMs: number, blackMs: number) => void;
}

export function PlayScreen({
  game,
  settings,
  zenMode,
  onToggleZenMode,
  onUpdateGame,
  onFinishAndArchiveGame,
  onOpenReview,
  onNotify,
  boardFlipped,
  onToggleFlip,
  onBookmarkPosition,
  onUpdateClockMs,
}: PlayScreenProps) {
  const [scrubPly, setScrubPly] = useState<number | null>(null);
  const [premove, setPremove] = useState<BoardMoveAttempt | null>(null);
  const [selectedDropPiece, setSelectedDropPiece] = useState<DroppablePiece | null>(null);
  const [engineThinking, setEngineThinking] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [sanInput, setSanInput] = useState('');
  const [sanError, setSanError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [showLiveEval, setShowLiveEval] = useState(false);
  const [liveEvalScore, setLiveEvalScore] = useState<{ whiteCp: number; whiteMate: number | null } | null>(null);
  const [maiaState, setMaiaState] = useState<Maia3Snapshot>(() => sharedMaia3.getSnapshot());
  const [retryNonce, setRetryNonce] = useState(0);

  const gameRef = useRef(game);
  gameRef.current = game;

  useEffect(() => {
    return sharedMaia3.subscribe(setMaiaState);
  }, []);

  // Sync sound setting to soundEngine
  useEffect(() => {
    soundEngine.setEnabled(settings.soundEnabled);
  }, [settings.soundEnabled]);

  // Reset scrub when game changes
  useEffect(() => {
    setScrubPly(null);
    setPremove(null);
    setSelectedDropPiece(null);
    setEngineError(null);
    setLiveEvalScore(null);
  }, [game?.id]);

  const activeVariantId = sanitizeVariantId(game?.variantId);
  const variantConfig = getVariantConfig(activeVariantId);
  const isVariant = !isStandardVariant(activeVariantId);

  // Reconstruct variant runtime states across move history for exact scrubbing & undo
  const variantStates = useMemo<VariantRuntimeState[]>(() => {
    if (!game || !isVariant) return [];
    const base =
      game.initialVariantState ??
      createInitialVariantState(activeVariantId, { fen: game.initialFen });
    return replayVariantMoves(base, game.moves);
  }, [game, isVariant, activeVariantId]);

  const currentVariantState: VariantRuntimeState | null = useMemo(() => {
    if (!game || !isVariant) return null;
    if (game.variantState && variantStates.length === 0) return game.variantState;
    return variantStates[variantStates.length - 1] ?? game.variantState ?? null;
  }, [game, isVariant, variantStates]);

  const displayedVariantState: VariantRuntimeState | null = useMemo(() => {
    if (!isVariant) return null;
    if (scrubPly === null) return currentVariantState;
    return variantStates[Math.max(0, Math.min(scrubPly, variantStates.length - 1))] ?? currentVariantState;
  }, [isVariant, scrubPly, variantStates, currentVariantState]);

  // Clear drop selection whenever turn changes or game ends
  useEffect(() => {
    setSelectedDropPiece(null);
  }, [game?.moves.length, game?.outcome.status]);

  // Repetition map and check state (standard chess only)
  const { liveChess, claimableDraw } = useMemo(() => {
    if (!game || isVariant) {
      return {
        liveChess: new Chess(),
        claimableDraw: null as string | null,
      };
    }
    const c = createSafeChess(game.initialFen) ?? new Chess();
    const counts = new Map<string, number>();
    counts.set(canonicalPositionKey(c.fen()), 1);
    for (const m of game.moves) {
      try {
        c.move({ from: m.from, to: m.to, promotion: m.promotion });
        const key = canonicalPositionKey(c.fen());
        counts.set(key, (counts.get(key) ?? 0) + 1);
      } catch (err) {
        console.warn('[PlayScreen] Failed replaying move history entry:', m.san, err);
        break;
      }
    }
    const claim = claimableDrawReason(c, counts);
    return {
      liveChess: c,
      claimableDraw: claim,
    };
  }, [game, isVariant]);

  const activeTurn: Color = useMemo(() => {
    if (!game) return 'w';
    if (isVariant && currentVariantState) return getVariantTurn(currentVariantState);
    return liveChess.turn();
  }, [game, isVariant, currentVariantState, liveChess]);

  const displayedFen = useMemo(() => {
    if (!game) return new Chess().fen();
    if (scrubPly === null) return game.currentFen;
    if (scrubPly === 0) return game.initialFen;
    return game.moves[scrubPly - 1]?.afterFen ?? game.currentFen;
  }, [game, scrubPly]);

  const displayedLastMove = useMemo(() => {
    if (!game || game.moves.length === 0) return null;
    const idx = scrubPly === null ? game.moves.length - 1 : scrubPly - 1;
    if (idx < 0) return null;
    return game.moves[idx] ?? null;
  }, [game, scrubPly]);

  const displayedLastMoveUci = displayedLastMove
    ? `${displayedLastMove.from}${displayedLastMove.to}`
    : null;

  const displayedBlastSquares =
    isVariant && activeVariantId === 'atomic' ? displayedLastMove?.blastSquares : undefined;

  // Variant board overlays & legal move maps
  const variantBoardData = useMemo(() => {
    if (!isVariant || !displayedVariantState || !game) {
      return null;
    }
    const legalMoves: VariantMove[] = getLegalVariantMoves(displayedVariantState);
    const legalTargetsBySquare = new Map<Square, Square[]>();
    const promotionMovesSet = new Set<string>();
    for (const mv of legalMoves) {
      if (mv.dropPiece) continue;
      const list = legalTargetsBySquare.get(mv.from) ?? [];
      if (!list.includes(mv.to)) {
        list.push(mv.to);
        legalTargetsBySquare.set(mv.from, list);
      }
      if (mv.promotion) {
        promotionMovesSet.add(`${mv.from}${mv.to}`);
      }
    }
    const checkSquareOverride = getVariantKingInCheckSquare(displayedVariantState);
    const fogPerspective: Color =
      game.mode === 'pass_and_play' ? getVariantTurn(displayedVariantState) : game.playerColor;
    const fogVisibleSquares =
      activeVariantId === 'fogOfWar' && game.outcome.status === 'ongoing'
        ? computeFogVisibleSquares(displayedVariantState, fogPerspective)
        : undefined;
    const dropTargetSquares =
      activeVariantId === 'crazyhouse' && selectedDropPiece
        ? getLegalDropSquares(displayedVariantState, selectedDropPiece)
        : undefined;
    const hasForcedCapture =
      activeVariantId === 'antichess' && legalMoves.some((m) => Boolean(m.captured));

    return {
      legalTargetsBySquare,
      promotionMovesSet,
      checkSquareOverride,
      fogVisibleSquares,
      fogPerspective,
      dropTargetSquares,
      hasForcedCapture,
    };
  }, [isVariant, displayedVariantState, game, activeVariantId, selectedDropPiece]);

  // Live EvalBar worker update when enabled (standard chess only)
  useEffect(() => {
    if (!showLiveEval || isVariant || !game || game.outcome.status !== 'ongoing') {
      setLiveEvalScore(null);
      return;
    }
    const controller = new AbortController();
    sharedStockfish
      .evaluatePositionMultiPv(game.currentFen, 10, controller.signal, 1)
      .then((res) => {
        if (controller.signal.aborted) return;
        const turn = safeChessTurn(game.currentFen);
        const sign = turn === 'w' ? 1 : -1;
        setLiveEvalScore({
          whiteCp: res.pv1ScoreCp * sign,
          whiteMate: res.pv1MateIn !== null ? res.pv1MateIn * sign : null,
        });
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.warn('[PlayScreen] Live evaluation failed:', err);
        }
      });
    return () => controller.abort();
  }, [showLiveEval, isVariant, game?.currentFen, game?.outcome.status]);

  const applyCommittedMove = (
    sourceGame: ActiveGameRecord,
    attempt: BoardMoveAttempt & { dropPiece?: DroppablePiece }
  ): ActiveGameRecord | null => {
    if (sourceGame.outcome.status !== 'ongoing') return null;

    const gVariantId = sanitizeVariantId(sourceGame.variantId);
    if (!isStandardVariant(gVariantId)) {
      const baseState =
        sourceGame.variantState ??
        createInitialVariantState(gVariantId, { fen: sourceGame.initialFen });
      const res = applyVariantMove(baseState, {
        from: attempt.from,
        to: attempt.to,
        promotion: attempt.promotion,
        dropPiece: attempt.dropPiece,
      });
      if (!res) return null;
      const moverColor = getVariantTurn(baseState);
      const nextRecord: PlayedMoveRecord = {
        from: res.move.from,
        to: res.move.to,
        san: res.move.san,
        uci: res.move.uci,
        promotion: res.move.promotion,
        captured: res.move.captured,
        ...(res.move.dropPiece ? { dropPiece: res.move.dropPiece } : {}),
        ...(res.move.blastSquares && res.move.blastSquares.length > 0
          ? { blastSquares: res.move.blastSquares }
          : {}),
        beforeFen: sourceGame.currentFen,
        afterFen: res.nextState.fen,
      };
      const isUntimed = sourceGame.timeControl.category === 'untimed';
      let whiteMs = sourceGame.whiteMs;
      let blackMs = sourceGame.blackMs;
      if (!isUntimed && sourceGame.moves.length > 0) {
        if (moverColor === 'w') whiteMs += sourceGame.timeControl.incrementMs;
        else blackMs += sourceGame.timeControl.incrementMs;
      }

      let outcome: ActiveGameRecord['outcome'] = { status: 'ongoing' };
      let resultToken: ActiveGameRecord['resultToken'] = '*';
      if (res.outcome.status === 'checkmate') {
        outcome = { status: 'checkmate', winner: res.outcome.winner };
        resultToken = res.outcome.winner === 'w' ? '1-0' : '0-1';
      } else if (res.outcome.status === 'variant_win') {
        outcome = {
          status: 'variant_win',
          winner: res.outcome.winner,
          reason: res.outcome.reason,
        };
        resultToken = res.outcome.winner === 'w' ? '1-0' : '0-1';
      } else if (res.outcome.status === 'draw') {
        outcome = { status: 'draw', reason: res.outcome.reason };
        resultToken = '1/2-1/2';
      }

      if (outcome.status !== 'ongoing') {
        soundEngine.playWin();
      } else if (res.givesCheck) {
        soundEngine.playCheck();
      } else if (res.move.captured) {
        soundEngine.playCapture();
      } else if (res.move.isCastle) {
        soundEngine.playCastle();
      } else if (res.move.promotion) {
        soundEngine.playPromotion();
      } else {
        soundEngine.playMove();
      }

      let announcedMoveText = res.move.san;
      if (
        gVariantId === 'fogOfWar' &&
        outcome.status === 'ongoing' &&
        sourceGame.mode !== 'pass_and_play' &&
        moverColor !== sourceGame.playerColor
      ) {
        const nextFogVisible = computeFogVisibleSquares(res.nextState, sourceGame.playerColor);
        announcedMoveText = redactFogMoveSanForViewer(
          nextRecord,
          moverColor,
          sourceGame.playerColor,
          nextFogVisible
        );
      }

      setAnnouncement(
        `${moverColor === 'w' ? 'White' : 'Black'} played ${announcedMoveText}${
          outcome.status !== 'ongoing' ? `. Game over.` : res.givesCheck ? ', Check.' : '.'
        }`
      );

      return {
        ...sourceGame,
        whiteMs,
        blackMs,
        currentFen: res.nextState.fen,
        moves: [...sourceGame.moves, nextRecord],
        variantState: res.nextState,
        outcome,
        resultToken,
        updatedAtIso: new Date().toISOString(),
      };
    }

    const c = createSafeChess(sourceGame.currentFen);
    if (!c) return null;
    let moved;
    try {
      moved = c.move({
        from: attempt.from,
        to: attempt.to,
        promotion: attempt.promotion,
      });
    } catch {
      return null;
    }

    const counts = new Map<string, number>();
    const replay = createSafeChess(sourceGame.initialFen) ?? new Chess();
    counts.set(canonicalPositionKey(replay.fen()), 1);
    for (const prev of sourceGame.moves) {
      try {
        replay.move({ from: prev.from, to: prev.to, promotion: prev.promotion });
        const k = canonicalPositionKey(replay.fen());
        counts.set(k, (counts.get(k) ?? 0) + 1);
      } catch (err) {
        console.warn('[PlayScreen] Failed replaying move for repetition count:', prev.san, err);
        break;
      }
    }
    const nextKey = canonicalPositionKey(c.fen());
    counts.set(nextKey, (counts.get(nextKey) ?? 0) + 1);

    const nextRecord: PlayedMoveRecord = {
      from: moved.from,
      to: moved.to,
      san: moved.san,
      uci: formatMoveUci(moved),
      promotion: moved.promotion,
      captured: moved.captured,
      beforeFen: sourceGame.currentFen,
      afterFen: c.fen(),
    };

    const isUntimed = sourceGame.timeControl.category === 'untimed';
    let whiteMs = sourceGame.whiteMs;
    let blackMs = sourceGame.blackMs;
    if (!isUntimed && sourceGame.moves.length > 0) {
      if (moved.color === 'w') whiteMs += sourceGame.timeControl.incrementMs;
      else blackMs += sourceGame.timeControl.incrementMs;
    }

    const evalOut = evaluateGameOutcome(c, counts);
    let outcome: ActiveGameRecord['outcome'] = { status: 'ongoing' };
    let resultToken: ActiveGameRecord['resultToken'] = '*';

    if (evalOut.kind === 'checkmate') {
      outcome = { status: 'checkmate', winner: evalOut.winner };
      resultToken = evalOut.winner === 'w' ? '1-0' : '0-1';
    } else if (evalOut.kind === 'draw') {
      outcome = { status: 'draw', reason: evalOut.reason };
      resultToken = '1/2-1/2';
    }

    // Play tactile sound cue
    if (outcome.status !== 'ongoing') {
      soundEngine.playWin();
    } else if (c.inCheck()) {
      soundEngine.playCheck();
    } else if (moved.captured) {
      soundEngine.playCapture();
    } else if (moved.san.startsWith('O-O')) {
      soundEngine.playCastle();
    } else if (moved.promotion) {
      soundEngine.playPromotion();
    } else {
      soundEngine.playMove();
    }

    const statusWord = c.isCheckmate()
      ? 'Checkmate'
      : c.isDraw()
      ? 'Draw'
      : c.inCheck()
      ? 'Check'
      : '';
    setAnnouncement(`${moved.color === 'w' ? 'White' : 'Black'} played ${moved.san}${statusWord ? `, ${statusWord}` : ''}.`);

    return {
      ...sourceGame,
      whiteMs,
      blackMs,
      currentFen: c.fen(),
      moves: [...sourceGame.moves, nextRecord],
      outcome,
      resultToken,
      updatedAtIso: new Date().toISOString(),
    };
  };

  // Built-in Variant Bot reply loop (Wave 1 & Wave 2 variants)
  useEffect(() => {
    if (!game || game.mode !== 'variant_bot' || game.outcome.status !== 'ongoing') {
      return;
    }
    const gVariantId = sanitizeVariantId(game.variantId);
    if (isStandardVariant(gVariantId)) return;
    const state =
      game.variantState ??
      createInitialVariantState(gVariantId, { fen: game.initialFen });
    const turn = getVariantTurn(state);
    if (turn === game.playerColor) {
      setEngineThinking(false);
      return;
    }

    let cancelled = false;
    setEngineThinking(true);
    setEngineError(null);
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const latest = gameRef.current;
      if (!latest || latest.id !== game.id || latest.currentFen !== game.currentFen) {
        setEngineThinking(false);
        return;
      }
      const tier = sanitizeVariantBotTier(latest.variantBotTier);
      const botMove = chooseVariantBotMove(state, tier, `${latest.id}:${latest.moves.length}`);
      setEngineThinking(false);
      if (!botMove) {
        setEngineError("Couldn't find a legal variant bot move.");
        return;
      }
      const nextGame = applyCommittedMove(latest, {
        from: botMove.from,
        to: botMove.to,
        promotion: botMove.promotion,
        dropPiece: botMove.dropPiece,
      });
      if (nextGame) {
        gameRef.current = nextGame;
        if (nextGame.outcome.status !== 'ongoing') {
          onFinishAndArchiveGame(nextGame);
        } else {
          onUpdateGame(nextGame);
        }
      } else {
        setEngineError("Couldn't apply the variant bot move.");
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [game?.id, game?.currentFen, game?.outcome.status, game?.mode, game?.playerColor, retryNonce]);

  // Engine reply loop (Stockfish 19 UCI worker OR Maia-3 5M ONNX worker — strictly no silent fallback)
  useEffect(() => {
    const isEngineGame = game && (game.mode === 'stockfish19' || game.mode === 'maia3');
    if (!isEngineGame || game.outcome.status !== 'ongoing') {
      if (game?.mode !== 'variant_bot') setEngineThinking(false);
      return;
    }
    const turn = safeChessTurn(game.currentFen);
    if (turn === game.playerColor) {
      // Execute queued premove if valid
      if (premove) {
        const queued = premove;
        setPremove(null);
        const applied = applyCommittedMove(game, queued);
        if (applied) {
          if (applied.outcome.status !== 'ongoing') onFinishAndArchiveGame(applied);
          else onUpdateGame(applied);
        }
      }
      return;
    }

    const controller = new AbortController();
    setEngineThinking(true);
    setEngineError(null);

    const commitEngineUci = (bestMoveUci: string) => {
      if (controller.signal.aborted) return;
      const latest = gameRef.current;
      if (!latest || latest.id !== game.id || latest.currentFen !== game.currentFen) return;

      const from = bestMoveUci.slice(0, 2) as Square;
      const to = bestMoveUci.slice(2, 4) as Square;
      const promo = bestMoveUci[4] as PieceSymbol | undefined;
      const nextGame = applyCommittedMove(latest, { from, to, promotion: promo });
      setEngineThinking(false);

      if (nextGame) {
        gameRef.current = nextGame;
        if (nextGame.outcome.status !== 'ongoing') {
          onFinishAndArchiveGame(nextGame);
        } else {
          onUpdateGame(nextGame);
        }
      } else {
        console.error('[PlayScreen] Opponent returned an invalid move:', bestMoveUci);
        setEngineError("Couldn't make a move right now.");
      }
    };

    if (game.mode === 'maia3') {
      const targetElo =
        game.strength.kind === 'elo' ? game.strength.elo : 1500;
      const priorMoves = game.moves.map((m) => m.uci);
      sharedMaia3
        .predictMove({
          fen: game.currentFen,
          ...(priorMoves.length > 0
            ? { priorMoves, baseFen: game.initialFen }
            : {}),
          selfElo: targetElo,
          oppoElo: targetElo,
          temperature: 0,
          topK: 5,
          signal: controller.signal,
        })
        .then((res) => commitEngineUci(res.bestMoveUci))
        .catch((err) => {
          if (controller.signal.aborted) return;
          setEngineThinking(false);
          // Fail closed: never substitute Stockfish 19 when Maia-3 fails.
          console.error('[PlayScreen] Maia-3 move failed:', err);
          setEngineError("Couldn't make a move right now.");
        });

      return () => {
        controller.abort();
      };
    }

    sharedStockfish
      .searchBestMove({
        fen: game.currentFen,
        strength: game.strength,
        movetimeMs: settings.stockfishMoveTimeMs,
        signal: controller.signal,
      })
      .then((res) => commitEngineUci(res.bestMoveUci))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setEngineThinking(false);
        console.error('[PlayScreen] Stockfish move failed:', err);
        setEngineError("Couldn't make a move right now.");
      });

    return () => {
      controller.abort();
      sharedStockfish.stopCurrentSearch();
    };
  }, [game?.id, game?.currentFen, game?.outcome.status, game?.mode, game?.playerColor, retryNonce]);

  // Precision chess clock interval (starts after first move)
  useEffect(() => {
    if (
      !game ||
      game.outcome.status !== 'ongoing' ||
      game.timeControl.category === 'untimed' ||
      game.moves.length === 0
    ) {
      return;
    }

    let lastTs = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.max(0, Math.round(now - lastTs));
      lastTs = now;
      const latest = gameRef.current;
      if (!latest || latest.outcome.status !== 'ongoing') return;

      const latestVariant = !isStandardVariant(sanitizeVariantId(latest.variantId));
      let activeSide: Color = safeChessTurn(latest.currentFen);
      let c: Chess | null = null;
      if (!latestVariant) {
        c = createSafeChess(latest.currentFen);
        if (!c) return;
        activeSide = c.turn();
      }
      const currentMs = activeSide === 'w' ? latest.whiteMs : latest.blackMs;
      const nextMs = Math.max(0, currentMs - delta);

      if (nextMs === 0) {
        const winner: Color = activeSide === 'w' ? 'b' : 'w';
        const flagResult =
          c ? adjudicateFlag(c, activeSide) : { kind: 'timeout_win' as const, winner };
        const finished: ActiveGameRecord = {
          ...latest,
          whiteMs: activeSide === 'w' ? 0 : latest.whiteMs,
          blackMs: activeSide === 'b' ? 0 : latest.blackMs,
          outcome:
            flagResult.kind === 'timeout_win'
              ? { status: 'timeout', winner: flagResult.winner }
              : { status: 'draw', reason: 'timeout_insufficient_material' },
          resultToken:
            flagResult.kind === 'timeout_win'
              ? flagResult.winner === 'w'
                ? '1-0'
                : '0-1'
              : '1/2-1/2',
          updatedAtIso: new Date().toISOString(),
        };
        soundEngine.playWin();
        onFinishAndArchiveGame(finished);
      } else {
        const nextWhite = activeSide === 'w' ? nextMs : latest.whiteMs;
        const nextBlack = activeSide === 'b' ? nextMs : latest.blackMs;
        gameRef.current = {
          ...latest,
          whiteMs: nextWhite,
          blackMs: nextBlack,
        };
        if (onUpdateClockMs) {
          onUpdateClockMs(nextWhite, nextBlack);
        } else {
          onUpdateGame(gameRef.current);
        }
      }
    }, 150);

    return () => window.clearInterval(interval);
  }, [game?.id, game?.outcome.status, game?.timeControl.category, game?.moves.length]);

  // Left/Right arrow navigation when not focused on an input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !game) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setScrubPly((prev) => {
          const cur = prev === null ? game.moves.length : prev;
          return Math.max(0, cur - 1);
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setScrubPly((prev) => {
          if (prev === null) return null;
          return prev + 1 >= game.moves.length ? null : prev + 1;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game?.moves.length]);

  if (!game) {
    return (
      <div className="lr-bevel-card flex flex-col items-center gap-3 rounded-xl p-8 text-center">
        <p className="font-display text-xl font-bold text-[var(--color-ivory)]">
          No active match on the board
        </p>
        <p className="max-w-md text-sm text-[var(--color-ivory-muted)]">
          Choose an opponent or Pass and Play from Home to start a game.
        </p>
      </div>
    );
  }

  const orientation: Color = boardFlipped
    ? game.playerColor === 'w'
      ? 'b'
      : 'w'
    : game.playerColor;
  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = orientation;

  const isViewingHistory = scrubPly !== null && scrubPly < game.moves.length;
  const interactive = !isViewingHistory && game.outcome.status === 'ongoing';
  const isFogOngoing = isVariant && activeVariantId === 'fogOfWar' && game.outcome.status === 'ongoing';
  const captured = isVariant
    ? computeVariantCapturedMaterial(displayedFen, activeVariantId, { isOngoing: isFogOngoing })
    : computeCapturedMaterial(displayedFen);

  const handlePlayerMove = (mv: BoardMoveAttempt & { dropPiece?: DroppablePiece }): boolean => {
    if (!interactive) return false;
    if (isVariant && game.mode !== 'pass_and_play' && activeTurn !== game.playerColor) return false;
    const next = applyCommittedMove(game, mv);
    if (!next) return false;
    gameRef.current = next;
    setScrubPly(null);
    setSelectedDropPiece(null);
    if (next.outcome.status !== 'ongoing') {
      onFinishAndArchiveGame(next);
    } else {
      onUpdateGame(next);
    }
    return true;
  };

  const handleDropSquareClick = (sq: Square) => {
    if (!isVariant || !selectedDropPiece || !interactive) return;
    const ok = handlePlayerMove({ from: sq, to: sq, dropPiece: selectedDropPiece });
    if (ok) setSelectedDropPiece(null);
  };

  const handleSanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSanError(null);
    const trimmed = sanInput.trim();
    if (!trimmed) {
      setSanError('Enter a move in SAN format such as e4 or Nf3.');
      return;
    }
    if (!interactive) {
      setSanError('Return to the live move before entering a move.');
      return;
    }
    if (isVariant && currentVariantState) {
      const normalized = trimmed.replace(/[+#!?]+$/g, '').toLowerCase();
      const legal = getLegalVariantMoves(currentVariantState);
      const match = legal.find(
        (m) =>
          m.san.replace(/[+#!?]+$/g, '').toLowerCase() === normalized ||
          m.uci.toLowerCase() === normalized
      );
      if (!match) {
        setSanError(`"${trimmed}" is not a legal move in this variant position.`);
        return;
      }
      const applied = handlePlayerMove({
        from: match.from,
        to: match.to,
        promotion: match.promotion,
        dropPiece: match.dropPiece,
      });
      if (!applied) {
        setSanError('Could not play that move right now.');
        return;
      }
      setSanInput('');
      return;
    }
    try {
      const probe = new Chess(game.currentFen);
      const parsed = probe.move(trimmed);
      const applied = handlePlayerMove({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion,
      });
      if (!applied) {
        setSanError('Could not play that move right now.');
        return;
      }
      setSanInput('');
    } catch {
      setSanError(`"${trimmed}" is not a legal move in this position.`);
    }
  };

  const handleUndo = () => {
    if (game.moves.length === 0 || game.outcome.status !== 'ongoing') return;
    const popCount =
      game.mode !== 'pass_and_play' &&
      activeTurn === game.playerColor &&
      game.moves.length >= 2
        ? 2
        : 1;
    const remainingMoves = game.moves.slice(0, game.moves.length - popCount);
    setScrubPly(null);
    setPremove(null);
    setSelectedDropPiece(null);
    setEngineError(null);

    if (isVariant) {
      const baseState =
        game.initialVariantState ??
        createInitialVariantState(activeVariantId, { fen: game.initialFen });
      const replayed = replayVariantMoves(baseState, remainingMoves);
      const nextState = replayed[replayed.length - 1] ?? baseState;
      onUpdateGame({
        ...game,
        currentFen: nextState.fen,
        moves: remainingMoves,
        variantState: nextState,
        updatedAtIso: new Date().toISOString(),
      });
      onNotify('Move taken back');
      return;
    }

    const replay = createSafeChess(game.initialFen) ?? new Chess();
    for (const m of remainingMoves) {
      try {
        replay.move({ from: m.from, to: m.to, promotion: m.promotion });
      } catch (err) {
        console.warn('[PlayScreen] Failed replaying move during undo:', m.san, err);
        break;
      }
    }
    onUpdateGame({
      ...game,
      currentFen: replay.fen(),
      moves: remainingMoves,
      updatedAtIso: new Date().toISOString(),
    });
    onNotify('Move taken back');
  };

  const handleClaimDraw = () => {
    if (!claimableDraw || game.outcome.status !== 'ongoing') return;
    const finished: ActiveGameRecord = {
      ...game,
      outcome: { status: 'draw', reason: claimableDraw },
      resultToken: '1/2-1/2',
      updatedAtIso: new Date().toISOString(),
    };
    soundEngine.playWin();
    onFinishAndArchiveGame(finished);
    onNotify('Draw claimed');
  };

  const handleResign = () => {
    if (game.outcome.status !== 'ongoing') return;
    const loser = game.mode !== 'pass_and_play' ? game.playerColor : activeTurn;
    const winner: Color = loser === 'w' ? 'b' : 'w';
    const finished: ActiveGameRecord = {
      ...game,
      outcome: { status: 'resigned', winner },
      resultToken: winner === 'w' ? '1-0' : '0-1',
      updatedAtIso: new Date().toISOString(),
    };
    soundEngine.playWin();
    onFinishAndArchiveGame(finished);
    onNotify('Resigned');
  };

  const handleDownloadPgn = () => {
    if (isFogOngoing) {
      onNotify('Export is available once the Fog of War match ends.');
      return;
    }
    const whiteName =
      game.mode === 'pass_and_play'
        ? 'White (Local)'
        : game.playerColor === 'w'
        ? 'Player'
        : game.opponentLabel;
    const blackName =
      game.mode === 'pass_and_play'
        ? 'Black (Local)'
        : game.playerColor === 'b'
        ? 'Player'
        : game.opponentLabel;

    let pgn: string;
    if (isVariant) {
      const headers = formatVariantPgnTags({
        variantId: activeVariantId,
        initialFen: game.initialFen,
        whiteName,
        blackName,
        resultToken: game.resultToken,
        dateIso: game.startedAtIso,
        chess960Index: game.initialVariantState?.chess960Index,
      });
      const pairs: string[] = [];
      for (let i = 0; i < game.moves.length; i += 2) {
        const num = Math.floor(i / 2) + 1;
        const w = game.moves[i]?.san ?? '';
        const b = game.moves[i + 1]?.san ?? '';
        pairs.push(b ? `${num}. ${w} ${b}` : `${num}. ${w}`);
      }
      pgn = `${headers.join('\n')}\n\n${pairs.join(' ')} ${game.resultToken}\n`.trim() + '\n';
    } else {
      pgn = exportPgnSevenTagRoster({
        white: whiteName,
        black: blackName,
        result: game.resultToken,
        initialFen: game.initialFen,
        moves: game.moves,
      });
    }
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `levis-castle-${game.id}.pgn`;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('PGN exported');
  };

  const effectiveBoardPalette = resolveEffectiveBoardPalette(
    settings.themeFamily ?? settings.theme,
    settings.boardPalette,
    settings.colorMode
  );

  const handleExportPng = async () => {
    if (isFogOngoing) {
      onNotify('Export is available once the Fog of War match ends.');
      return;
    }
    const success = await exportPositionPng({
      fen: displayedFen,
      orientation: orientation === 'w' ? 'white' : 'black',
      theme: effectiveBoardPalette,
      appTheme: settings.theme,
      title: "Levi's Castle",
      subtitle: `vs ${game.opponentLabel} (${game.resultToken})`,
      lastMoveUci: displayedLastMoveUci,
    });
    if (success) onNotify('Position image exported');
    else onNotify("Couldn't export position image.");
  };

  const movePairs: Array<{ moveNumber: number; w?: PlayedMoveRecord; b?: PlayedMoveRecord }> = [];
  for (let i = 0; i < game.moves.length; i += 2) {
    movePairs.push({
      moveNumber: Math.floor(i / 2) + 1,
      w: game.moves[i],
      b: game.moves[i + 1],
    });
  }

  const renderPlayerStrip = (color: Color) => {
    const isPlayer = game.mode === 'pass_and_play' || color === game.playerColor;
    const label =
      game.mode === 'pass_and_play'
        ? color === 'w'
          ? 'White'
          : 'Black'
        : isPlayer
        ? 'You'
        : game.opponentLabel;
    const capturedList = color === 'w' ? captured.capturedByWhite : captured.capturedByBlack;
    const adv = color === 'w' ? captured.advantageWhite : -captured.advantageWhite;
    const isTurn = activeTurn === color && game.outcome.status === 'ongoing';
    const ms = color === 'w' ? game.whiteMs : game.blackMs;
    const checksCount =
      isVariant && activeVariantId === 'threeCheck' && displayedVariantState
        ? displayedVariantState.checksGiven[color]
        : null;

    return (
      <div
        className={`lr-bevel-card flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 transition-all ${
          isTurn ? 'border-[var(--color-brass)] ring-1 ring-[var(--color-brass)]' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-1">
            <ChessPiece color={color} type="k" className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-xs font-semibold text-[var(--color-ivory)]">
                {label}
              </span>
              {!isPlayer && game.mode !== 'pass_and_play' && (
                <span className="rounded bg-[var(--color-parlor-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-ivory-subtle)]">
                  Bot
                </span>
              )}
              {checksCount !== null && (
                <span
                  data-testid={`checks-counter-${color}`}
                  className="font-mono-tabular rounded border border-[var(--color-brass)]/45 bg-[var(--color-brass-dim)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--color-brass-text)]"
                >
                  Checks {checksCount}/3
                </span>
              )}
              {!isPlayer && engineThinking && isTurn && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-ivory-muted)]">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  {game.mode === 'maia3' && (maiaState.status !== 'ready' || Boolean(maiaState.progress))
                    ? 'Preparing opponent...'
                    : 'Thinking...'}
                </span>
              )}
            </div>
            <div className="flex min-h-[16px] items-center gap-0.5">
              {capturedList.map((p, idx) => (
                <ChessPiece
                  key={`${p}-${idx}`}
                  color={color === 'w' ? 'b' : 'w'}
                  type={p}
                  className="h-3.5 w-3.5 opacity-90"
                />
              ))}
              {adv > 0 && (
                <span className="font-mono-tabular ml-1 text-[10px] font-semibold text-[var(--color-brass-text)]">
                  +{adv}
                </span>
              )}
            </div>
          </div>
        </div>

        {game.timeControl.category !== 'untimed' ? (
          <div
            className={`font-mono-tabular rounded-md border px-3 py-1 text-sm font-bold ${
              isTurn
                ? 'border-[var(--color-brass)] bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)]'
            }`}
          >
            {formatClockMs(ms)}
          </div>
        ) : (
          <span className="text-[11px] text-[var(--color-ivory-subtle)]">Untimed</span>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4" data-testid="play-screen">
      {/* Screen-reader ARIA live announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {engineError && (
        <div
          role="alert"
          className="lr-bevel-card flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--color-crimson-accent)]/60 p-3.5 text-xs text-[var(--color-crimson-accent)]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{engineError}</span>
          </div>
          <button
            type="button"
            data-testid="retry-engine-btn"
            onClick={() => {
              setEngineError(null);
              if (game.mode === 'maia3' && sharedMaia3.getSnapshot().status === 'error') {
                sharedMaia3.cancelLoading();
              }
              setRetryNonce((n) => n + 1);
            }}
            className="lr-press rounded-md bg-[var(--color-brass)] px-3 py-1 font-semibold text-[var(--color-brass-ink)]"
          >
            Try again
          </button>
        </div>
      )}

      {/* Main Board & Side Deck */}
      <div className={`grid grid-cols-1 ${zenMode ? 'mx-auto w-full max-w-[620px]' : 'lg:grid-cols-12'} items-start gap-5`}>
        <div className={`${zenMode ? '' : 'mx-auto w-full max-w-[560px] lg:col-span-7'} flex min-w-0 flex-col gap-3`}>
          {isVariant && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <VariantBadge
                  variantId={activeVariantId}
                  chess960Index={game.initialVariantState?.chess960Index}
                />
                <span className="text-[11px] text-[var(--color-ivory-subtle)]">
                  {variantConfig.ruleSummary}
                </span>
              </div>
            </div>
          )}

          {isVariant &&
            activeVariantId === 'antichess' &&
            interactive &&
            (game.mode === 'pass_and_play' || activeTurn === game.playerColor) &&
            variantBoardData?.hasForcedCapture && (
              <div
                role="status"
                data-testid="antichess-forced-capture-banner"
                className="flex items-center gap-2 rounded-lg border border-[var(--color-brass)]/60 bg-[var(--color-brass-dim)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brass-text)]"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Forced capture — you must capture an opponent piece.</span>
              </div>
            )}

          {renderPlayerStrip(topColor)}

          {isVariant && activeVariantId === 'crazyhouse' && displayedVariantState && (
            <VariantPocketTray
              color={topColor}
              pocket={displayedVariantState.pockets[topColor]}
              selectedPiece={
                activeTurn === topColor ? selectedDropPiece : null
              }
              interactive={
                interactive &&
                activeTurn === topColor &&
                (game.mode === 'pass_and_play' || topColor === game.playerColor)
              }
              onSelectPiece={setSelectedDropPiece}
            />
          )}

          <div className="flex items-stretch gap-1.5">
            {showLiveEval && !isVariant && liveEvalScore && (
              <EvalBar
                whiteCp={liveEvalScore.whiteCp}
                whiteMate={liveEvalScore.whiteMate}
                orientation={orientation === 'w' ? 'white' : 'black'}
              />
            )}

            <div className="min-w-0 flex-1">
              <ChessBoard
                fen={
                  isFogOngoing && variantBoardData?.fogVisibleSquares
                    ? redactFogFenForViewer(
                        displayedFen,
                        variantBoardData.fogVisibleSquares,
                        variantBoardData.fogPerspective
                      )
                    : displayedFen
                }
                orientation={orientation === 'w' ? 'white' : 'black'}
                theme={effectiveBoardPalette}
                interactive={interactive}
                allowedColor={
                  game.mode === 'pass_and_play'
                    ? 'both'
                    : game.playerColor === 'w'
                    ? 'white'
                    : 'black'
                }
                showCoordinates={settings.showCoordinates}
                lastMoveUci={displayedLastMoveUci}
                premoveSquares={premove ? { from: premove.from, to: premove.to } : null}
                variantMode={isVariant}
                legalTargetsBySquare={variantBoardData?.legalTargetsBySquare}
                promotionMovesSet={variantBoardData?.promotionMovesSet}
                allowsKingPromotion={variantConfig.allowsKingPromotion}
                checkSquareOverride={variantBoardData?.checkSquareOverride}
                hillSquares={activeVariantId === 'koth' ? HILL_SQUARES : undefined}
                blastSquares={displayedBlastSquares}
                fogVisibleSquares={variantBoardData?.fogVisibleSquares}
                dropTargetSquares={variantBoardData?.dropTargetSquares}
                onDropSquareClick={handleDropSquareClick}
                onMove={(from, to, promotion) => handlePlayerMove({ from, to, promotion })}
                label={`Active ${isVariant ? variantConfig.name : 'chess'} match vs ${game.opponentLabel}`}
              />
            </div>
          </div>

          {isVariant && activeVariantId === 'crazyhouse' && displayedVariantState && (
            <VariantPocketTray
              color={bottomColor}
              pocket={displayedVariantState.pockets[bottomColor]}
              selectedPiece={
                activeTurn === bottomColor ? selectedDropPiece : null
              }
              interactive={
                interactive &&
                activeTurn === bottomColor &&
                (game.mode === 'pass_and_play' || bottomColor === game.playerColor)
              }
              onSelectPiece={setSelectedDropPiece}
            />
          )}

          {renderPlayerStrip(bottomColor)}

          {/* Match Outcome Banner */}
          {game.outcome.status !== 'ongoing' && (
            <div className="lr-bevel-card lr-border-beam flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-brass)] p-4">
              <div>
                <p className="font-display text-base font-bold text-[var(--color-ivory)]">
                  {game.outcome.status === 'checkmate'
                    ? `Checkmate — ${game.outcome.winner === 'w' ? 'White' : 'Black'} wins (${game.resultToken})`
                    : game.outcome.status === 'variant_win'
                    ? `${game.outcome.reason} — ${game.outcome.winner === 'w' ? 'White' : 'Black'} wins (${game.resultToken})`
                    : game.outcome.status === 'resigned'
                    ? `${game.outcome.winner === 'w' ? 'White' : 'Black'} wins by resignation (${game.resultToken})`
                    : game.outcome.status === 'timeout'
                    ? `${game.outcome.winner === 'w' ? 'White' : 'Black'} wins on time (${game.resultToken})`
                    : `Draw — ${game.outcome.reason.replace(/_/g, ' ')} (${game.resultToken})`}
                </p>
                <p className="mt-0.5 text-xs text-[var(--color-ivory-subtle)]">
                  Game saved to your archive.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenReview}
                className="lr-press inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
              >
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                Review game
              </button>
            </div>
          )}

          {zenMode && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={onToggleZenMode}
                className="lr-press lr-bevel-card inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <Minimize2 className="h-4 w-4" />
                Exit Zen mode
              </button>
            </div>
          )}
        </div>

        {/* Right Panel Controls & Move Notation */}
        {!zenMode && (
          <aside className="flex min-w-0 flex-col gap-4 lg:col-span-5">
            {/* Control Deck */}
            <div className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={onToggleFlip}
                  className="lr-press inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Flip board
                </button>
                <button
                  type="button"
                  disabled={game.moves.length === 0 || game.outcome.status !== 'ongoing'}
                  onClick={handleUndo}
                  className="lr-press inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={onToggleZenMode}
                  className="lr-press inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Zen mode
                </button>
                <button
                  type="button"
                  disabled={isVariant}
                  onClick={() => setShowLiveEval((e) => !e)}
                  title={isVariant ? 'Standard evaluation is unavailable for variants' : undefined}
                  className={`lr-press inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium disabled:opacity-40 ${
                    showLiveEval && !isVariant
                      ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                      : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)]'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  Live eval
                </button>
                <button
                  type="button"
                  disabled={isVariant || !claimableDraw || game.outcome.status !== 'ongoing'}
                  onClick={handleClaimDraw}
                  className="lr-press inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] disabled:opacity-40"
                >
                  <Handshake className="h-3.5 w-3.5" />
                  Claim draw
                </button>
                <button
                  type="button"
                  disabled={game.outcome.status !== 'ongoing'}
                  onClick={handleResign}
                  className="lr-press inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-crimson-accent)] hover:border-[var(--color-crimson-accent)] disabled:opacity-40"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Resign
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {onBookmarkPosition && (
                  <button
                    type="button"
                    data-testid="play-bookmark-btn"
                    onClick={() => {
                      const slice = game.moves.slice(0, scrubPly ?? game.moves.length);
                      const pgnPairs: string[] = [];
                      const fogVisible = variantBoardData?.fogVisibleSquares;
                      const fogViewer = variantBoardData?.fogPerspective ?? game.playerColor;
                      for (let i = 0; i < slice.length; i += 2) {
                        const num = Math.floor(i / 2) + 1;
                        const wMove = slice[i];
                        const bMove = slice[i + 1];
                        const wSan =
                          wMove && isFogOngoing && fogVisible
                            ? redactFogMoveSanForViewer(wMove, 'w', fogViewer, fogVisible)
                            : wMove?.san ?? '';
                        const bSan =
                          bMove && isFogOngoing && fogVisible
                            ? redactFogMoveSanForViewer(bMove, 'b', fogViewer, fogVisible)
                            : bMove?.san ?? '';
                        pgnPairs.push(bSan ? `${num}. ${wSan} ${bSan}` : `${num}. ${wSan}`);
                      }
                      const safeFen =
                        isFogOngoing && fogVisible
                          ? redactFogFenForViewer(displayedFen, fogVisible, fogViewer)
                          : game.initialFen;
                      const noteLines = [
                        isVariant ? `${variantConfig.name}: ${variantConfig.ruleSummary}` : '',
                        isFogOngoing && pgnPairs.length > 0
                          ? `Visible moves: ${pgnPairs.join(' ')}`
                          : '',
                      ].filter(Boolean);
                      onBookmarkPosition({
                        title: `${isVariant ? `${variantConfig.name} · ` : ''}vs ${game.opponentLabel} (Move ${slice.length})`,
                        fen: safeFen,
                        pgn: isFogOngoing ? '' : pgnPairs.join(' '),
                        notes: noteLines.join('\n'),
                        tags: isVariant ? ['variant', activeVariantId] : ['game'],
                        linkedGameId: game.id,
                        ...(isVariant ? { variantId: activeVariantId } : {}),
                        ...(isVariant && !isFogOngoing
                          ? {
                              variantState:
                                game.initialVariantState ??
                                createInitialVariantState(activeVariantId, {
                                  fen: game.initialFen,
                                }),
                            }
                          : {}),
                      });
                    }}
                    className="lr-press inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                  >
                    <BookMarked className="h-3.5 w-3.5" />
                    Bookmark
                  </button>
                )}
                <button
                  type="button"
                  disabled={isFogOngoing}
                  title={isFogOngoing ? 'Available after Fog of War match ends' : undefined}
                  onClick={handleDownloadPgn}
                  className="lr-press inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export PGN
                </button>
                <button
                  type="button"
                  disabled={isFogOngoing}
                  title={isFogOngoing ? 'Available after Fog of War match ends' : undefined}
                  onClick={handleExportPng}
                  className="lr-press inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)] disabled:opacity-40"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Export image
                </button>
              </div>

              {/* WCAG 2.5.7 Keyboard / Algebraic move input */}
              <form onSubmit={handleSanSubmit} className="flex flex-col gap-1.5 border-t border-[var(--color-parlor-border)] pt-2.5">
                <label htmlFor="san-move-input" className="text-xs text-[var(--color-ivory-muted)]">
                  Type a move (e.g. e4, Nf3)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="san-move-input"
                    type="text"
                    value={sanInput}
                    disabled={!interactive}
                    onChange={(e) => {
                      setSanInput(e.target.value);
                      if (sanError) setSanError(null);
                    }}
                    placeholder="e.g. e4, Nf3, O-O"
                    className="font-mono-tabular min-h-[42px] flex-1 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-sm text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!interactive || !sanInput.trim()}
                    className="lr-press min-h-[42px] rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] disabled:opacity-40"
                  >
                    Play move
                  </button>
                </div>
                {sanError && (
                  <p role="alert" className="text-xs text-[var(--color-crimson-accent)]">{sanError}</p>
                )}
              </form>
            </div>

            {/* Move Notation Table */}
            <div className="lr-bevel-card flex flex-col gap-2 rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--color-ivory)]">
                  Move notation
                </h3>
                {isViewingHistory && (
                  <button
                    type="button"
                    onClick={() => setScrubPly(null)}
                    className="lr-press inline-flex min-h-[30px] items-center gap-1 rounded bg-[var(--color-brass)] px-2.5 text-[11px] font-semibold text-[var(--color-brass-ink)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Return to live
                  </button>
                )}
              </div>

              {movePairs.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--color-ivory-subtle)]">
                  No moves played yet. Drag a piece or type a move above.
                </p>
              ) : (
                <div className="lr-scroll max-h-[290px] overflow-y-auto rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-2">
                  <div className="grid grid-cols-[40px_1fr_1fr] gap-y-1 font-mono-tabular text-xs">
                    {movePairs.map((pair) => {
                      const wIdx = (pair.moveNumber - 1) * 2 + 1;
                      const bIdx = (pair.moveNumber - 1) * 2 + 2;
                      return (
                        <React.Fragment key={pair.moveNumber}>
                          <span className="px-1.5 py-1 text-[var(--color-ivory-subtle)]">
                            {pair.moveNumber}.
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setScrubPly(wIdx === game.moves.length ? null : wIdx)
                            }
                            className={`rounded px-2 py-1 text-left ${
                              (scrubPly ?? game.moves.length) === wIdx
                                ? 'bg-[var(--color-brass)] font-bold text-[var(--color-brass-ink)]'
                                : 'text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)]'
                            }`}
                          >
                            {pair.w &&
                            isFogOngoing &&
                            variantBoardData?.fogVisibleSquares
                              ? redactFogMoveSanForViewer(
                                  pair.w,
                                  'w',
                                  variantBoardData.fogPerspective,
                                  variantBoardData.fogVisibleSquares
                                )
                              : pair.w?.san}
                          </button>
                          {pair.b ? (
                            <button
                              type="button"
                              onClick={() =>
                                setScrubPly(bIdx === game.moves.length ? null : bIdx)
                              }
                              className={`rounded px-2 py-1 text-left ${
                                (scrubPly ?? game.moves.length) === bIdx
                                  ? 'bg-[var(--color-brass)] font-bold text-[var(--color-brass-ink)]'
                                  : 'text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)]'
                              }`}
                            >
                              {isFogOngoing && variantBoardData?.fogVisibleSquares
                                ? redactFogMoveSanForViewer(
                                    pair.b,
                                    'b',
                                    variantBoardData.fogPerspective,
                                    variantBoardData.fogVisibleSquares
                                  )
                                : pair.b.san}
                            </button>
                          ) : (
                            <span />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
