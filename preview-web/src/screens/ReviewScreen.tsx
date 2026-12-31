import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  Play,
  RotateCw,
  Square as StopIcon,
  Upload,
} from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import { EvalBar } from '../components/EvalBar';
import { exportPositionPng } from '../adapters/boardExport';
import { parsePgnStrict } from '../core/chessEngine';
import { MOVE_TIER_META, type MoveTier } from '../core/reviewAndTraining';
import type {
  BoardPalette,
  CompletedGameRecord,
  GameReviewSummary,
  PlyReviewAnnotation,
} from '../core/storage';
import { sharedStockfish, type MultiPvLine } from '../engine/stockfishWorkerClient';

export interface ReviewScreenProps {
  games: CompletedGameRecord[];
  selectedGameId: string | null;
  initialCustomFen: string | null;
  reviewDepth: number;
  boardPalette?: BoardPalette;
  onSelectGame: (id: string) => void;
  onSaveReviewSummary: (gameId: string, summary: GameReviewSummary) => void;
  onPlayFromFen: (fen: string) => void;
  onNotify: (msg: string) => void;
}

function tierColor(tier: MoveTier): string {
  return `var(--tier-${MOVE_TIER_META[tier].tokenKey})`;
}

export function ReviewScreen({
  games,
  selectedGameId,
  initialCustomFen,
  reviewDepth,
  boardPalette = 'walnut',
  onSelectGame,
  onSaveReviewSummary,
  onPlayFromFen,
  onNotify,
}: ReviewScreenProps) {
  const [pgnPaste, setPgnPaste] = useState('');
  const [pgnError, setPgnError] = useState<string | null>(null);
  const [customReviewTarget, setCustomReviewTarget] = useState<{
    id: string;
    title: string;
    initialFen: string;
    moves: CompletedGameRecord['moves'];
    review?: GameReviewSummary;
  } | null>(null);
  const [selectedPly, setSelectedPly] = useState(0);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [quickEval, setQuickEval] = useState<{
    whiteCp: number;
    whiteMate: number | null;
    bestUci: string;
    lines: MultiPvLine[];
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const activeTarget = useMemo(() => {
    if (customReviewTarget) return customReviewTarget;
    const found = games.find((g) => g.id === selectedGameId) ?? games[0] ?? null;
    if (!found) return null;
    return {
      id: found.id,
      title: `vs ${found.opponentLabel} (${found.resultToken})`,
      initialFen: found.initialFen,
      moves: found.moves,
      review: found.review,
    };
  }, [customReviewTarget, games, selectedGameId]);

  useEffect(() => {
    if (activeTarget) {
      setSelectedPly(activeTarget.moves.length);
    }
  }, [activeTarget?.id]);

  // Quick live evaluation for standalone custom FEN
  useEffect(() => {
    if (!initialCustomFen) return;
    setCustomReviewTarget({
      id: `fen_analysis_${Date.now()}`,
      title: 'Custom Board Position',
      initialFen: initialCustomFen,
      moves: [],
    });
    setSelectedPly(0);
    const controller = new AbortController();
    sharedStockfish
      .evaluatePositionMultiPv(initialCustomFen, Math.min(12, reviewDepth), controller.signal, 2)
      .then((res) => {
        if (controller.signal.aborted) return;
        const turn = new Chess(initialCustomFen).turn();
        const sign = turn === 'w' ? 1 : -1;
        setQuickEval({
          whiteCp: res.pv1ScoreCp * sign,
          whiteMate: res.pv1MateIn !== null ? res.pv1MateIn * sign : null,
          bestUci: res.bestMoveUci,
          lines: res.lines,
        });
      })
      .catch(() => {
        // Canceled or quiet fail
      });
    return () => controller.abort();
  }, [initialCustomFen, reviewDepth]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const currentFen = useMemo(() => {
    if (!activeTarget) return new Chess().fen();
    if (selectedPly <= 0) return activeTarget.initialFen;
    return activeTarget.moves[selectedPly - 1]?.afterFen ?? activeTarget.initialFen;
  }, [activeTarget, selectedPly]);

  const currentLastMove = useMemo(() => {
    if (!activeTarget || selectedPly <= 0) return null;
    const mv = activeTarget.moves[selectedPly - 1];
    return mv ? { from: mv.from, to: mv.to } : null;
  }, [activeTarget, selectedPly]);

  const currentAnnotation: PlyReviewAnnotation | null = useMemo(() => {
    if (!activeTarget?.review || selectedPly <= 0) return null;
    return activeTarget.review.plies[selectedPly - 1] ?? null;
  }, [activeTarget, selectedPly]);

  const evalForBar = currentAnnotation
    ? { whiteCp: currentAnnotation.evalAfterWhiteCp, whiteMate: currentAnnotation.evalAfterWhiteMate }
    : quickEval
    ? { whiteCp: quickEval.whiteCp, whiteMate: quickEval.whiteMate }
    : { whiteCp: 0, whiteMate: null };

  const handleLoadPgn = () => {
    setPgnError(null);
    const parsed = parsePgnStrict(pgnPaste);
    if (!parsed.ok) {
      setPgnError(`${parsed.error.message} ${parsed.error.fixHint}`);
      return;
    }
    setCustomReviewTarget({
      id: `pgn_custom_${Date.now()}`,
      title: parsed.value.tags.Event || 'Imported PGN',
      initialFen: parsed.value.initialFen,
      moves: parsed.value.moves,
    });
    setSelectedPly(parsed.value.moves.length);
    setQuickEval(null);
    setPgnPaste('');
    onNotify('Loaded PGN for review');
  };

  const handleRunReview = async () => {
    if (!activeTarget || activeTarget.moves.length === 0) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setProgress({ done: 0, total: activeTarget.moves.length });

    try {
      const summary = await sharedStockfish.reviewGame({
        initialFen: activeTarget.initialFen,
        moves: activeTarget.moves,
        depth: Math.max(8, Math.min(14, reviewDepth)),
        signal: controller.signal,
        onProgress: (prog) => setProgress(prog),
      });

      if (customReviewTarget && activeTarget.id === customReviewTarget.id) {
        setCustomReviewTarget({ ...customReviewTarget, review: summary });
      } else {
        onSaveReviewSummary(activeTarget.id, summary);
      }
      onNotify('Game review completed');
    } catch (err) {
      if (!controller.signal.aborted) {
        setPgnError(err instanceof Error ? err.message : 'Stockfish review failed.');
      }
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  const tierCounts = useMemo(() => {
    const map: Partial<Record<MoveTier, number>> = {};
    if (!activeTarget?.review) return map;
    for (const p of activeTarget.review.plies) {
      map[p.tier] = (map[p.tier] ?? 0) + 1;
    }
    return map;
  }, [activeTarget?.review]);

  // Jump to the next move matching this tier
  const jumpToNextTierPly = (targetTier: MoveTier) => {
    if (!activeTarget?.review) return;
    const plies = activeTarget.review.plies;
    const start = selectedPly;
    for (let i = 1; i <= plies.length; i += 1) {
      const idx = (start + i - 1) % plies.length;
      if (plies[idx].tier === targetTier) {
        setSelectedPly(idx + 1);
        return;
      }
    }
  };

  const handleExportPng = async () => {
    const success = await exportPositionPng({
      fen: currentFen,
      orientation: flipped ? 'black' : 'white',
      theme: boardPalette,
      title: "Levi's Castle",
      subtitle: activeTarget ? `${activeTarget.title} (Ply ${selectedPly})` : 'Position Analysis',
      lastMoveUci: currentLastMove ? `${currentLastMove.from}${currentLastMove.to}` : null,
    });
    if (success) onNotify('Position image exported');
  };

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !activeTarget) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedPly((p) => Math.min(activeTarget.moves.length, p + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setSelectedPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setSelectedPly(activeTarget.moves.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTarget]);

  return (
    <div className="flex flex-col gap-5" data-testid="review-screen">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
            Game Review and Analysis
          </h1>
          <p className="text-sm text-[var(--color-ivory-muted)]">
            Move-by-move accuracy and analysis powered locally on your device.
          </p>
        </div>

        {games.length > 0 && (
          <select
            aria-label="Choose saved game to review"
            value={customReviewTarget ? '' : activeTarget?.id ?? ''}
            onChange={(e) => {
              setCustomReviewTarget(null);
              onSelectGame(e.target.value);
            }}
            className="min-h-[42px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
          >
            {customReviewTarget && <option value="">Custom position or PGN</option>}
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                vs {g.opponentLabel} · {g.resultToken} ({g.moves.length} plies)
              </option>
            ))}
          </select>
        )}
      </div>

      {pgnError && (
        <div
          role="alert"
          className="lr-bevel-card rounded-lg border border-[var(--color-crimson-accent)]/60 p-3 text-xs text-[var(--color-crimson-accent)]"
        >
          {pgnError}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="mx-auto flex w-full max-w-[560px] min-w-0 flex-col gap-3 lg:col-span-7">
          <div className="flex items-stretch gap-1.5">
            <EvalBar
              whiteCp={evalForBar.whiteCp}
              whiteMate={evalForBar.whiteMate}
              orientation={flipped ? 'black' : 'white'}
            />
            <div className="min-w-0 flex-1">
              <ChessBoard
                fen={currentFen}
                orientation={flipped ? 'black' : 'white'}
                theme={boardPalette}
                interactive={false}
                lastMoveUci={currentLastMove ? `${currentLastMove.from}${currentLastMove.to}` : null}
                label="Game Review Board"
              />
            </div>
          </div>

          {/* Transport Navigation Deck */}
          <div className="lr-bevel-card flex flex-wrap items-center justify-between gap-2 rounded-xl p-2.5">
            <div className="flex items-center gap-1 font-mono-tabular">
              <button
                type="button"
                aria-label="First move (Home)"
                onClick={() => setSelectedPly(0)}
                className="lr-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Previous move (Left arrow)"
                onClick={() => setSelectedPly((p) => Math.max(0, p - 1))}
                className="lr-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[60px] whitespace-nowrap text-center text-xs font-semibold text-[var(--color-ivory)]">
                {selectedPly} / {activeTarget ? activeTarget.moves.length : 0}
              </span>
              <button
                type="button"
                aria-label="Next move (Right arrow)"
                onClick={() =>
                  setSelectedPly((p) =>
                    activeTarget ? Math.min(activeTarget.moves.length, p + 1) : 0
                  )
                }
                className="lr-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Last move (End)"
                onClick={() =>
                  setSelectedPly(activeTarget ? activeTarget.moves.length : 0)
                }
                className="lr-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <ChevronsRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="lr-press inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                title="Flip board orientation"
                aria-label="Flip board"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Flip</span>
              </button>
              <button
                type="button"
                onClick={() => onPlayFromFen(currentFen)}
                className="lr-press inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <Play className="h-3.5 w-3.5" />
                Play from here
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                className="lr-press inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-2.5 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                title="Export position as high-res PNG"
                aria-label="Export position image"
              >
                <Camera className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
            </div>
          </div>

          {/* Interactive Evaluation Advantage Graph */}
          {activeTarget?.review && activeTarget.review.plies.length > 0 && (
            <div className="lr-bevel-card flex flex-col gap-2 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--color-ivory)]">Advantage evaluation graph</span>
                <span className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
                  Click point to jump
                </span>
              </div>
              <div className="relative h-20 w-full overflow-hidden rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)]">
                {/* Zero centerline */}
                <div className="absolute inset-x-0 top-1/2 h-px bg-[var(--color-parlor-border-strong)]" />
                <svg
                  viewBox={`0 0 ${activeTarget.review.plies.length} 100`}
                  preserveAspectRatio="none"
                  className="h-full w-full"
                >
                  <defs>
                    <linearGradient id="evalGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgba(200, 155, 75, 0.45)" />
                      <stop offset="50%" stopColor="transparent" />
                      <stop offset="100%" stopColor="rgba(56, 184, 130, 0.35)" />
                    </linearGradient>
                  </defs>
                  {/* Step path */}
                  <path
                    d={(() => {
                      const plies = activeTarget.review.plies;
                      const points = plies.map((p, idx) => {
                        const cp = p.evalAfterWhiteCp;
                        const frac = 0.5 - 0.46 * Math.tanh(cp / 400);
                        const y = Math.max(5, Math.min(95, frac * 100));
                        return `${idx},${y}`;
                      });
                      return `M 0,50 L ${points.join(' L ')}`;
                    })()}
                    fill="none"
                    stroke="var(--color-brass)"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  />
                  {/* Current ply marker */}
                  {selectedPly > 0 && (
                    <line
                      x1={selectedPly - 1}
                      y1="0"
                      x2={selectedPly - 1}
                      y2="100"
                      stroke="var(--color-ivory)"
                      strokeWidth="1"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </svg>
                {/* Clickable transparent buttons overlay */}
                <div className="absolute inset-0 flex">
                  {activeTarget.review.plies.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`Jump to ply ${idx + 1}`}
                      onClick={() => setSelectedPly(idx + 1)}
                      className="h-full flex-1 hover:bg-white/10"
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Aside: Review Engine Runner, Accuracy Cards, Tier Pills & Ply List */}
        <aside className="flex min-w-0 flex-col gap-4 lg:col-span-5">
          {/* Review Runner & Accuracy */}
          <div className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--color-ivory)]">
                  {activeTarget ? activeTarget.title : 'No game selected'}
                </h2>
                {quickEval?.bestUci && (
                  <p className="font-mono-tabular text-xs text-[var(--color-ivory-subtle)]">
                    Engine top move: {quickEval.bestUci}
                  </p>
                )}
              </div>

              {running ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="lr-press inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--color-crimson-accent)] px-3 text-xs font-semibold text-white"
                >
                  <StopIcon className="h-3.5 w-3.5" />
                  Stop ({progress?.done ?? 0}/{progress?.total ?? 0})
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!activeTarget || activeTarget.moves.length === 0}
                  onClick={handleRunReview}
                  className="lr-press inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--color-brass)] px-3.5 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)] disabled:opacity-40"
                >
                  <Cpu className="h-4 w-4" />
                  {activeTarget?.review ? 'Re-run review' : 'Run Stockfish review'}
                </button>
              )}
            </div>

            {activeTarget?.review && (
              <>
                <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--color-parlor-border)] pt-2.5">
                  <div className="rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3">
                    <p className="text-xs text-[var(--color-ivory-subtle)]">White accuracy</p>
                    <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--color-ivory)]">
                      {activeTarget.review.whiteAccuracy}%
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3">
                    <p className="text-xs text-[var(--color-ivory-subtle)]">Black accuracy</p>
                    <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--color-ivory)]">
                      {activeTarget.review.blackAccuracy}%
                    </p>
                  </div>
                </div>

                {/* Clickable 9-Tier Summary Pills */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(Object.keys(MOVE_TIER_META) as MoveTier[]).map((tier) => {
                    const count = tierCounts[tier] ?? 0;
                    if (count === 0) return null;
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => jumpToNextTierPly(tier)}
                        title={`Jump to next ${tier} ply`}
                        className="lr-press inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold hover:scale-105"
                        style={{
                          borderColor: tierColor(tier),
                          color: tierColor(tier),
                        }}
                      >
                        <span className="font-mono-tabular">{MOVE_TIER_META[tier].glyph}</span>
                        <span>{tier}</span>
                        <span className="font-mono-tabular rounded bg-black/25 px-1 py-0.2">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {currentAnnotation && (
              <div className="flex flex-col gap-1 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular font-bold text-[var(--color-ivory)]">
                    Ply {currentAnnotation.plyIndex + 1}: {currentAnnotation.san}
                  </span>
                  <span
                    className="rounded px-2 py-0.5 font-semibold"
                    style={{ color: tierColor(currentAnnotation.tier) }}
                  >
                    {currentAnnotation.glyph} {currentAnnotation.tier}
                  </span>
                </div>
                {currentAnnotation.bestMoveUci && (
                  <p className="font-mono-tabular text-[var(--color-ivory-subtle)]">
                    Engine best move: <span className="text-[var(--color-brass-text)]">{currentAnnotation.bestMoveUci}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Classified Ply Move Table */}
          <div className="lr-bevel-card flex flex-col gap-2 rounded-xl p-4">
            <h3 className="text-xs font-semibold text-[var(--color-ivory)]">
              Move classifications
            </h3>
            {!activeTarget || activeTarget.moves.length === 0 ? (
              <p className="py-4 text-xs text-[var(--color-ivory-subtle)]">
                Play a game or import a PGN below to inspect individual moves.
              </p>
            ) : (
              <div className="lr-scroll flex max-h-[240px] flex-col gap-1 overflow-y-auto rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-1.5">
                {activeTarget.moves.map((mv, i) => {
                  const ann = activeTarget.review?.plies[i];
                  const active = selectedPly === i + 1;
                  return (
                    <button
                      key={`${i}-${mv.uci}`}
                      type="button"
                      onClick={() => setSelectedPly(i + 1)}
                      className={`flex min-h-[34px] w-full items-center justify-between rounded px-2.5 font-mono-tabular text-xs ${
                        active
                          ? 'bg-[var(--color-brass)] font-bold text-[var(--color-brass-ink)]'
                          : 'text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)]'
                      }`}
                    >
                      <span>
                        {i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : `${Math.floor(i / 2) + 1}... `}
                        {mv.san}
                      </span>
                      {ann && (
                        <span
                          className="font-semibold"
                          style={{
                            color: active ? 'var(--color-brass-ink)' : tierColor(ann.tier),
                          }}
                        >
                          {ann.glyph} {ann.tier}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Collapsible Quick Paste PGN */}
          <details className="lr-bevel-card group rounded-xl p-4">
            <summary className="cursor-pointer list-none text-xs font-semibold text-[var(--color-ivory)] flex items-center justify-between gap-2">
              <span>Paste PGN to analyze</span>
              <span className="text-[11px] font-medium text-[var(--color-ivory-subtle)] group-open:hidden">
                Open
              </span>
              <span className="hidden text-[11px] font-medium text-[var(--color-ivory-subtle)] group-open:inline">
                Hide
              </span>
            </summary>
            <div className="mt-3 flex flex-col gap-2">
              <textarea
                id="review-pgn-paste"
                aria-label="Paste PGN to analyze"
                rows={3}
                value={pgnPaste}
                onChange={(e) => setPgnPaste(e.target.value)}
                placeholder='[Event "Match"] 1. e4 e5 2. Nf3 Nc6 *'
                className="font-mono-tabular w-full rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-2.5 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
              />
              <button
                type="button"
                disabled={!pgnPaste.trim()}
                onClick={handleLoadPgn}
                className="lr-press inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5" />
                Load PGN into Review
              </button>
            </div>
          </details>
        </aside>
      </div>
    </div>
  );
}
