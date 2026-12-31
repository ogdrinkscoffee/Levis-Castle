import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Camera,
  Download,
  Flag,
  Handshake,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Undo2,
} from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import { ChessPiece } from '../components/ChessPiece';
import { EvalBar } from '../components/EvalBar';
import { exportPositionPng } from '../adapters/boardExport';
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
import { EU_AI_ACT_DISCLOSURE, formatClockMs } from '../core/parlorData';
import type { ActiveGameRecord, AppSettings } from '../core/storage';

export interface BoardMoveAttempt {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
}
import { sharedMaia3, type Maia3Snapshot } from '../engine/maia3WorkerClient';
import { sharedStockfish } from '../engine/stockfishWorkerClient';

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
  onUpdateClockMs,
}: PlayScreenProps) {
  const [scrubPly, setScrubPly] = useState<number | null>(null);
  const [premove, setPremove] = useState<BoardMoveAttempt | null>(null);
  const [engineThinking, setEngineThinking] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [sanInput, setSanInput] = useState('');
  const [sanError, setSanError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [showLiveEval, setShowLiveEval] = useState(false);
  const [liveEvalScore, setLiveEvalScore] = useState<{ whiteCp: number; whiteMate: number | null } | null>(null);
  const [maiaState, setMaiaState] = useState<Maia3Snapshot>(() => sharedMaia3.getSnapshot());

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
    setEngineError(null);
    setLiveEvalScore(null);
  }, [game?.id]);

  // Repetition map and check state
  const { liveChess, claimableDraw } = useMemo(() => {
    if (!game) {
      return {
        liveChess: new Chess(),
        claimableDraw: null as string | null,
      };
    }
    const c = new Chess(game.initialFen);
    const counts = new Map<string, number>();
    counts.set(canonicalPositionKey(c.fen()), 1);
    for (const m of game.moves) {
      c.move({ from: m.from, to: m.to, promotion: m.promotion });
      const key = canonicalPositionKey(c.fen());
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const claim = claimableDrawReason(c, counts);
    return {
      liveChess: c,
      claimableDraw: claim,
    };
  }, [game]);

  const displayedFen = useMemo(() => {
    if (!game) return new Chess().fen();
    if (scrubPly === null) return game.currentFen;
    if (scrubPly === 0) return game.initialFen;
    return game.moves[scrubPly - 1]?.afterFen ?? game.currentFen;
  }, [game, scrubPly]);

  const displayedLastMoveUci = useMemo(() => {
    if (!game || game.moves.length === 0) return null;
    const idx = scrubPly === null ? game.moves.length - 1 : scrubPly - 1;
    if (idx < 0) return null;
    const mv = game.moves[idx];
    return mv ? `${mv.from}${mv.to}` : null;
  }, [game, scrubPly]);

  // Live EvalBar worker update when enabled
  useEffect(() => {
    if (!showLiveEval || !game || game.outcome.status !== 'ongoing') {
      return;
    }
    const controller = new AbortController();
    sharedStockfish
      .evaluatePositionMultiPv(game.currentFen, 10, controller.signal, 1)
      .then((res) => {
        if (controller.signal.aborted) return;
        const turn = new Chess(game.currentFen).turn();
        const sign = turn === 'w' ? 1 : -1;
        setLiveEvalScore({
          whiteCp: res.pv1ScoreCp * sign,
          whiteMate: res.pv1MateIn !== null ? res.pv1MateIn * sign : null,
        });
      })
      .catch(() => {
        // Canceled or quiet fail
      });
    return () => controller.abort();
  }, [showLiveEval, game?.currentFen, game?.outcome.status]);

  const applyCommittedMove = (
    sourceGame: ActiveGameRecord,
    attempt: BoardMoveAttempt
  ): ActiveGameRecord | null => {
    if (sourceGame.outcome.status !== 'ongoing') return null;
    const c = new Chess(sourceGame.currentFen);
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
    const replay = new Chess(sourceGame.initialFen);
    counts.set(canonicalPositionKey(replay.fen()), 1);
    for (const prev of sourceGame.moves) {
      replay.move({ from: prev.from, to: prev.to, promotion: prev.promotion });
      const k = canonicalPositionKey(replay.fen());
      counts.set(k, (counts.get(k) ?? 0) + 1);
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

  // Engine reply loop (Stockfish 19 UCI worker OR Maia-3 5M ONNX worker — strictly no silent fallback)
  useEffect(() => {
    const isEngineGame = game && (game.mode === 'stockfish19' || game.mode === 'maia3');
    if (!isEngineGame || game.outcome.status !== 'ongoing') {
      setEngineThinking(false);
      return;
    }
    const turn = new Chess(game.currentFen).turn();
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
        setEngineError(`Engine returned an invalid move (${bestMoveUci}).`);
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
          setEngineError(
            err instanceof Error
              ? `Maia-3 unavailable: ${err.message}`
              : 'Maia-3 could not return a move.'
          );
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
        setEngineError(
          err instanceof Error
            ? err.message
            : 'The chess engine could not return a move.'
        );
      });

    return () => {
      controller.abort();
      sharedStockfish.stopCurrentSearch();
    };
  }, [game?.id, game?.currentFen, game?.outcome.status, game?.mode, game?.playerColor]);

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

      const c = new Chess(latest.currentFen);
      const activeSide = c.turn();
      const currentMs = activeSide === 'w' ? latest.whiteMs : latest.blackMs;
      const nextMs = Math.max(0, currentMs - delta);

      if (nextMs === 0) {
        const flagResult = adjudicateFlag(c, activeSide);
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
          Choose a parlor opponent, Stockfish Elo, or Pass and Play from Home to sit down at the board.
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
  const captured = computeCapturedMaterial(displayedFen);

  const handlePlayerMove = (mv: BoardMoveAttempt): boolean => {
    if (!interactive) return false;
    const next = applyCommittedMove(game, mv);
    if (!next) return false;
    gameRef.current = next;
    setScrubPly(null);
    if (next.outcome.status !== 'ongoing') {
      onFinishAndArchiveGame(next);
    } else {
      onUpdateGame(next);
    }
    return true;
  };

  const handleSanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSanError(null);
    if (!interactive) return;
    try {
      const probe = new Chess(game.currentFen);
      const parsed = probe.move(sanInput.trim());
      handlePlayerMove({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion,
      });
      setSanInput('');
    } catch {
      setSanError(`"${sanInput.trim()}" is not a legal move in this position.`);
    }
  };

  const handleUndo = () => {
    if (game.moves.length === 0 || game.outcome.status !== 'ongoing') return;
    const popCount =
      game.mode !== 'pass_and_play' &&
      liveChess.turn() === game.playerColor &&
      game.moves.length >= 2
        ? 2
        : 1;
    const remainingMoves = game.moves.slice(0, game.moves.length - popCount);
    const replay = new Chess(game.initialFen);
    for (const m of remainingMoves) {
      replay.move({ from: m.from, to: m.to, promotion: m.promotion });
    }
    setScrubPly(null);
    setPremove(null);
    setEngineError(null);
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
    const activeTurn = liveChess.turn();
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
    const pgn = exportPgnSevenTagRoster({
      white:
        game.mode === 'pass_and_play'
          ? 'White (Local)'
          : game.playerColor === 'w'
          ? 'Player'
          : game.opponentLabel,
      black:
        game.mode === 'pass_and_play'
          ? 'Black (Local)'
          : game.playerColor === 'b'
          ? 'Player'
          : game.opponentLabel,
      result: game.resultToken,
      initialFen: game.initialFen,
      moves: game.moves,
    });
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `levis-castle-${game.id}.pgn`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('PGN exported');
  };

  const handleExportPng = async () => {
    const success = await exportPositionPng({
      fen: displayedFen,
      orientation: orientation === 'w' ? 'white' : 'black',
      theme: settings.boardPalette,
      title: "Levi's Castle",
      subtitle: `vs ${game.opponentLabel} (${game.resultToken})`,
      lastMoveUci: displayedLastMoveUci,
    });
    if (success) onNotify('Position image exported');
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
    const isTurn = liveChess.turn() === color && game.outcome.status === 'ongoing';
    const ms = color === 'w' ? game.whiteMs : game.blackMs;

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
            <div className="flex items-center gap-2">
              <span className="truncate text-xs font-semibold text-[var(--color-ivory)]">
                {label}
              </span>
              {!isPlayer && engineThinking && isTurn && (
                <span className="font-mono-tabular text-[11px] font-medium text-[var(--color-brass-text)]">
                  {game.mode === 'maia3' && maiaState.progress
                    ? maiaState.progress.phase === 'fetching'
                      ? `Loading ${maiaState.progress.percent}%...`
                      : maiaState.progress.phase === 'verifying'
                      ? 'Verifying...'
                      : 'Starting...'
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

      {/* EU AI Act Art. 50 disclosure header */}
      {game.mode !== 'pass_and_play' && !zenMode && (
        <div className="lr-bevel-card flex flex-wrap items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-xs text-[var(--color-ivory-muted)]">
          <span>{EU_AI_ACT_DISCLOSURE}</span>
          <span className="font-mono-tabular font-semibold text-[var(--color-brass-text)]">
            {game.mode === 'maia3' ? 'Maia-3 (5M)' : 'Stockfish 19'} · {game.timeControl.label}
          </span>
        </div>
      )}

      {game.mode === 'maia3' && maiaState.progress && (
        <div
          role="status"
          data-testid="maia3-play-progress"
          className="lr-bevel-card flex flex-col gap-1.5 rounded-lg border border-[var(--color-brass)]/45 px-3.5 py-2.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[var(--color-ivory)]">
              {maiaState.progress.message}
            </span>
            <span className="font-mono-tabular text-[var(--color-brass-text)]">
              {maiaState.progress.percent}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-parlor-bg)]">
            <div
              className="h-full rounded-full bg-[var(--color-brass)] transition-[width] duration-150"
              style={{ width: `${Math.max(4, maiaState.progress.percent)}%` }}
            />
          </div>
        </div>
      )}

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
            onClick={() => {
              setEngineError(null);
              onUpdateGame({ ...game, updatedAtIso: new Date().toISOString() });
            }}
            className="lr-press rounded-md bg-[var(--color-brass)] px-3 py-1 font-semibold text-[var(--color-brass-ink)]"
          >
            Retry engine move
          </button>
        </div>
      )}

      {/* Main Board & Side Deck */}
      <div className={`grid grid-cols-1 ${zenMode ? 'mx-auto w-full max-w-[620px]' : 'lg:grid-cols-12'} items-start gap-5`}>
        <div className={`${zenMode ? '' : 'mx-auto w-full max-w-[560px] lg:col-span-7'} flex min-w-0 flex-col gap-3`}>
          {renderPlayerStrip(topColor)}

          <div className="flex items-stretch gap-1.5">
            {showLiveEval && liveEvalScore && (
              <EvalBar
                whiteCp={liveEvalScore.whiteCp}
                whiteMate={liveEvalScore.whiteMate}
                orientation={orientation === 'w' ? 'white' : 'black'}
              />
            )}

            <div className="min-w-0 flex-1">
              <ChessBoard
                fen={displayedFen}
                orientation={orientation === 'w' ? 'white' : 'black'}
                theme={settings.boardPalette}
                interactive={interactive}
                allowedColor={game.mode === 'pass_and_play' ? 'both' : game.playerColor === 'w' ? 'white' : 'black'}
                showCoordinates={settings.showCoordinates}
                lastMoveUci={displayedLastMoveUci}
                premoveSquares={premove ? { from: premove.from, to: premove.to } : null}
                onMove={(from, to, promotion) => handlePlayerMove({ from, to, promotion })}
                label={`Active match vs ${game.opponentLabel}`}
              />
            </div>
          </div>

          {renderPlayerStrip(bottomColor)}

          {/* Match Outcome Banner */}
          {game.outcome.status !== 'ongoing' && (
            <div className="lr-bevel-card lr-border-beam flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-brass)] p-4">
              <div>
                <p className="font-display text-base font-bold text-[var(--color-ivory)]">
                  {game.outcome.status === 'checkmate'
                    ? `Checkmate — ${game.outcome.winner === 'w' ? 'White' : 'Black'} wins (${game.resultToken})`
                    : game.outcome.status === 'resigned'
                    ? `${game.outcome.winner === 'w' ? 'White' : 'Black'} wins by resignation (${game.resultToken})`
                    : game.outcome.status === 'timeout'
                    ? `${game.outcome.winner === 'w' ? 'White' : 'Black'} wins on time (${game.resultToken})`
                    : `Draw — ${game.outcome.reason.replace(/_/g, ' ')} (${game.resultToken})`}
                </p>
                <p className="mt-0.5 text-xs text-[var(--color-ivory-subtle)]">
                  Saved locally to your device automatically.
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
                  onClick={() => setShowLiveEval((e) => !e)}
                  className={`lr-press inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${
                    showLiveEval
                      ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                      : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)]'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  Live eval
                </button>
                <button
                  type="button"
                  disabled={!claimableDraw || game.outcome.status !== 'ongoing'}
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

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPgn}
                  className="lr-press inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export PGN
                </button>
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="lr-press inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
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
                  <p className="text-xs text-[var(--color-crimson-accent)]">{sanError}</p>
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
                  No moves played yet. Drag a piece or type algebraic notation above.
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
                            {pair.w?.san}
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
                              {pair.b.san}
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
