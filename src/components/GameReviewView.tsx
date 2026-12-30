import {useEffect, useMemo, useRef, useState} from 'react';
import type {PieceSymbol, Square} from 'chess.js';
import {
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  ImageDown,
  Lightbulb,
  Printer,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type {
  MultiPvLine,
  PlayerColor,
  SavedGame,
} from '../../packages/contracts/src/index.ts';
import {
  EMPTY_EXTENDED_QUALITY_COUNTS,
  INITIAL_FEN,
  REVIEW_ENGINE_DISCLAIMER,
  buildMoveTreeFromMoves,
  classifyMove,
  classifyMoveQuality9Tier,
  computeAccuracyFromCpLoss,
  computePhaseAccuracies,
  detectGamePhase,
  estimatePerformanceRating,
  explainMoveDeterministically,
  extractMovesFromPgn,
  formatEvalLabel,
  type ExtendedMoveQuality,
  type GameReviewReport,
  type MoveClassification,
  type MoveTree,
  type ReviewedPly,
  type SideReviewSummary,
} from '../../packages/core/src/index.ts';
import {exportReviewScorecardPng} from '../adapters/boardExport.ts';
import type {BotWorkerClient} from '../adapters/botWorkerClient.ts';
import type {EngineRegistry} from '../adapters/engines/engineRegistry.ts';
import type {ExtendedBoardTheme} from '../adapters/localExtras.ts';
import {ChessBoard, type HintMoveOverlay} from './ChessBoard.tsx';
import {EvalBar} from './EvalBar.tsx';
import {InfoPopover} from './InfoPopover.tsx';

export interface GameReviewViewProps {
  readonly game: SavedGame;
  readonly workerClient: BotWorkerClient | null;
  readonly engineRegistry?: EngineRegistry | null;
  readonly stockfishInstalled?: boolean;
  readonly onOpenPacks?: () => void;
  readonly onSaveToStudy?: (title: string, tree: MoveTree) => void;
  readonly onOpenInAnalyze?: (pgn: string, title: string) => void;
  readonly theme: ExtendedBoardTheme;
  readonly showCoordinates: boolean;
  readonly showLegalMoves: boolean;
  readonly onBack: () => void;
}

type ReviewEngineSelection = 'stockfish-19' | 'pure-ts';

const CLASS_STYLE: Record<MoveClassification, string> = {
  Best: 'text-[var(--color-emerald-accent)]',
  Good: 'text-[#9ED3B6]',
  Inaccuracy: 'text-[#E5B85B]',
  Mistake: 'text-[#EB8A52]',
  Blunder: 'text-[var(--color-crimson-accent)]',
  'Missed Win': 'text-[#E06D94]',
};

const QUALITY_ORDER: readonly ExtendedMoveQuality[] = [
  'Brilliant',
  'Great',
  'Best',
  'Excellent',
  'Good',
  'Inaccuracy',
  'Mistake',
  'Blunder',
  'Missed Win',
];

const QUALITY_STYLE: Record<ExtendedMoveQuality, string> = {
  Brilliant: 'text-[#5CE1E6]',
  Great: 'text-[#7BB8FF]',
  Best: 'text-[var(--color-emerald-accent)]',
  Excellent: 'text-[#77D4A6]',
  Good: 'text-[#9ED3B6]',
  Inaccuracy: 'text-[#E5B85B]',
  Mistake: 'text-[#EB8A52]',
  Blunder: 'text-[var(--color-crimson-accent)]',
  'Missed Win': 'text-[#E06D94]',
};

const EMPTY_COUNTS: Record<MoveClassification, number> = {
  Best: 0,
  Good: 0,
  Inaccuracy: 0,
  Mistake: 0,
  Blunder: 0,
  'Missed Win': 0,
};

function summarizeSideLocal(plies: readonly ReviewedPly[], color: PlayerColor): SideReviewSummary {
  const counts: Record<MoveClassification, number> = {...EMPTY_COUNTS};
  const qualityCounts: Record<ExtendedMoveQuality, number> = {...EMPTY_EXTENDED_QUALITY_COUNTS};
  const sidePlies = plies.filter((p) => p.color === color);
  if (sidePlies.length === 0) {
    return {accuracyPct: 100, avgCpLoss: 0, counts, qualityCounts, estimatedPerfRating: 1500};
  }
  let totalLoss = 0;
  for (const ply of sidePlies) {
    counts[ply.classification] += 1;
    qualityCounts[ply.qualityTier ?? ply.classification] += 1;
    totalLoss += Math.min(600, ply.centipawnLoss);
  }
  const avgCpLoss = Math.round((totalLoss / sidePlies.length) * 10) / 10;
  const accuracyPct = computeAccuracyFromCpLoss(avgCpLoss);
  return {
    accuracyPct,
    avgCpLoss,
    counts,
    qualityCounts,
    estimatedPerfRating: estimatePerformanceRating(avgCpLoss, accuracyPct),
  };
}

export function GameReviewView({
  game,
  workerClient,
  engineRegistry = null,
  stockfishInstalled = false,
  onSaveToStudy,
  onOpenInAnalyze,
  theme,
  showCoordinates,
  showLegalMoves,
  onBack,
}: GameReviewViewProps) {
  const [reviewEngine, setReviewEngine] = useState<ReviewEngineSelection>(() =>
    stockfishInstalled ? 'stockfish-19' : 'pure-ts',
  );
  const [report, setReport] = useState<GameReviewReport | null>(null);
  const [multiPvByPly, setMultiPvByPly] = useState<Readonly<Record<number, readonly MultiPvLine[]>>>({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState({done: 0, total: Math.max(1, game.moveCount)});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedPly, setSelectedPly] = useState(0);
  const [orientation, setOrientation] = useState<PlayerColor>(game.playerColor);

  const reviewAbortRef = useRef<AbortController | null>(null);

  // Retry Mistakes drill state
  const [retryQueue, setRetryQueue] = useState<readonly ReviewedPly[]>([]);
  const [retryIdx, setRetryIdx] = useState(0);
  const [retryStatus, setRetryStatus] = useState<'idle' | 'asking' | 'correct' | 'wrong'>('idle');
  const [retryFixedCount, setRetryFixedCount] = useState(0);

  function cancelOngoingReview() {
    reviewAbortRef.current?.abort();
    reviewAbortRef.current = null;
    workerClient?.cancelReview();
  }

  async function runStockfishReview(controller: AbortController) {
    if (!engineRegistry) {
      return;
    }
    const extracted = extractMovesFromPgn(game.pgn);
    const records = extracted.records.slice(0, 120);
    const totalPlies = records.length;
    if (totalPlies === 0) {
      setIsAnalyzing(false);
      setErrorMsg('This game has no recorded moves to review yet.');
      return;
    }

    setProgress({done: 0, total: totalPlies});
    const evalSeriesCp: number[] = [];
    const plies: ReviewedPly[] = [];
    const linesMap: Record<number, readonly MultiPvLine[]> = {};

    const startRes = await engineRegistry.stockfish.evaluatePosition(
      {
        fen: extracted.startFen,
        multiPv: 3,
        depth: 10,
        movetimeMs: 220,
        timeoutMs: 5_000,
      },
      controller.signal,
    );
    if (controller.signal.aborted) {
      return;
    }
    if (!startRes.ok) {
      setIsAnalyzing(false);
      setErrorMsg(startRes.error.message);
      return;
    }

    let prevEvalScoreCp = startRes.value.scoreCp;
    let prevBestUci = startRes.value.bestMoveUci;
    let prevBestSan = startRes.value.bestMoveSan;
    evalSeriesCp.push(prevEvalScoreCp);
    linesMap[0] = startRes.value.lines;

    for (let i = 0; i < totalPlies; i += 1) {
      if (controller.signal.aborted) {
        return;
      }
      const rec = records[i];
      const fenBefore = i === 0 ? extracted.startFen : records[i - 1].fenAfter;
      const fenAfter = rec.fenAfter;

      const afterRes = await engineRegistry.stockfish.evaluatePosition(
        {
          fen: fenAfter,
          multiPv: 3,
          depth: 10,
          movetimeMs: 220,
          timeoutMs: 5_000,
        },
        controller.signal,
      );
      if (controller.signal.aborted) {
        return;
      }
      if (!afterRes.ok) {
        setIsAnalyzing(false);
        setErrorMsg(afterRes.error.message);
        return;
      }

      const color: PlayerColor = rec.color === 'w' ? 'white' : 'black';
      const sideSign = color === 'white' ? 1 : -1;
      const moverBeforeCp = sideSign * prevEvalScoreCp;
      const moverAfterCp = sideSign * afterRes.value.scoreCp;

      const {classification, centipawnLoss} = classifyMove({
        playedUci: rec.uci,
        bestMoveUci: prevBestUci,
        moverBeforeCp,
        moverAfterCp,
      });

      const qualityTier = classifyMoveQuality9Tier({
        playedUci: rec.uci,
        bestMoveUci: prevBestUci,
        fenBefore,
        moverBeforeCp,
        moverAfterCp,
        baseClassification: classification,
        centipawnLoss,
      });

      const phase = detectGamePhase(fenBefore, i + 1);
      const coach =
        classification === 'Inaccuracy' ||
        classification === 'Mistake' ||
        classification === 'Blunder' ||
        classification === 'Missed Win'
          ? explainMoveDeterministically({
              fenBefore,
              fenAfter,
              playedUci: rec.uci,
              playedSan: rec.san,
              color,
              evalBeforeCp: prevEvalScoreCp,
              evalAfterCp: afterRes.value.scoreCp,
              bestMoveSan: prevBestSan,
              centipawnLoss,
            })
          : null;

      const isRetryCandidate =
        classification === 'Mistake' ||
        classification === 'Blunder' ||
        classification === 'Missed Win';

      plies.push({
        ply: i + 1,
        moveNumber: Math.floor(i / 2) + 1,
        color,
        san: rec.san,
        uci: rec.uci,
        fenBefore,
        fenAfter,
        evalBeforeCp: prevEvalScoreCp,
        evalAfterCp: afterRes.value.scoreCp,
        bestMoveUci: prevBestUci,
        bestMoveSan: prevBestSan,
        centipawnLoss,
        classification,
        qualityTier,
        phase,
        coach,
        isRetryCandidate,
      });

      linesMap[i + 1] = afterRes.value.lines;
      evalSeriesCp.push(afterRes.value.scoreCp);
      prevEvalScoreCp = afterRes.value.scoreCp;
      prevBestUci = afterRes.value.bestMoveUci;
      prevBestSan = afterRes.value.bestMoveSan;
      setProgress({done: i + 1, total: totalPlies});
    }

    if (controller.signal.aborted) {
      return;
    }

    setMultiPvByPly(linesMap);
    setReport({
      totalPlies,
      analyzedPlies: plies.length,
      cancelled: false,
      engineLabel: 'Stockfish 19 Lite (GPL-3.0, Multi-PV Top-3)',
      plies,
      white: summarizeSideLocal(plies, 'white'),
      black: summarizeSideLocal(plies, 'black'),
      phases: computePhaseAccuracies(plies),
      evalSeriesCp,
      retryCandidates: plies.filter((p) => p.isRetryCandidate),
    });
    setSelectedPly(plies.length);
    setIsAnalyzing(false);
  }

  function startReview(explicitEngine?: ReviewEngineSelection) {
    const mode = explicitEngine ?? reviewEngine;
    cancelOngoingReview();

    if (!game.pgn.trim()) {
      setErrorMsg('This game has no recorded moves to review yet.');
      setIsAnalyzing(false);
      return;
    }

    const useStockfish = mode === 'stockfish-19' && Boolean(engineRegistry);

    setErrorMsg(null);
    setReport(null);
    setMultiPvByPly({});
    setRetryStatus('idle');
    setIsAnalyzing(true);
    setProgress({done: 0, total: Math.max(1, game.moveCount)});

    if (useStockfish) {
      const controller = new AbortController();
      reviewAbortRef.current = controller;
      void runStockfishReview(controller);
      return;
    }

    if (!workerClient) {
      setIsAnalyzing(false);
      setErrorMsg('Analysis worker unavailable.');
      return;
    }

    void workerClient
      .requestGameReview(
        game.pgn,
        (done, total) => {
          setProgress({done, total});
        },
        120,
      )
      .then((res) => {
        setIsAnalyzing(false);
        if (!res.ok) {
          setErrorMsg(res.error.message);
          return;
        }
        if (res.value) {
          setReport(res.value);
          setSelectedPly(res.value.plies.length);
        }
      });
  }

  useEffect(() => {
    startReview(reviewEngine);
    return () => {
      cancelOngoingReview();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id, reviewEngine]);

  function handleCancel() {
    cancelOngoingReview();
    setIsAnalyzing(false);
  }

  const activePlyObj = useMemo(() => {
    if (!report || selectedPly <= 0) return null;
    return report.plies[selectedPly - 1] ?? null;
  }, [report, selectedPly]);

  const currentEvalCp = useMemo(() => {
    if (!report) return 0;
    return report.evalSeriesCp[Math.min(selectedPly, report.evalSeriesCp.length - 1)] ?? 0;
  }, [report, selectedPly]);

  const activeMultiPvLines = useMemo(() => {
    return multiPvByPly[selectedPly] ?? [];
  }, [multiPvByPly, selectedPly]);

  const preMoveMultiPvLines = useMemo(() => {
    if (selectedPly <= 0) return [];
    return multiPvByPly[selectedPly - 1] ?? [];
  }, [multiPvByPly, selectedPly]);

  const retryActive = retryStatus !== 'idle' && retryQueue[retryIdx];

  const displayedFen = retryActive
    ? retryQueue[retryIdx].fenBefore
    : activePlyObj
      ? activePlyObj.fenAfter
      : report?.plies[0]?.fenBefore ?? INITIAL_FEN;

  const hintArrow: HintMoveOverlay | null = useMemo(() => {
    if (retryActive && retryStatus === 'correct' && retryQueue[retryIdx].bestMoveUci) {
      const u = retryQueue[retryIdx].bestMoveUci!;
      return {from: u.slice(0, 2) as Square, to: u.slice(2, 4) as Square};
    }
    if (
      !retryActive &&
      activePlyObj &&
      activePlyObj.bestMoveUci &&
      activePlyObj.bestMoveUci !== activePlyObj.uci
    ) {
      return {
        from: activePlyObj.bestMoveUci.slice(0, 2) as Square,
        to: activePlyObj.bestMoveUci.slice(2, 4) as Square,
      };
    }
    return null;
  }, [retryActive, retryStatus, retryQueue, retryIdx, activePlyObj]);

  function startRetryMistakes() {
    if (!report) return;
    const candidates = report.retryCandidates.filter((p) => p.bestMoveUci !== null);
    if (candidates.length === 0) return;
    setRetryQueue(candidates);
    setRetryIdx(0);
    setRetryFixedCount(0);
    setRetryStatus('asking');
    setOrientation(candidates[0].color);
  }

  function handleRetryMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (!retryActive || retryStatus !== 'asking') return;
    const uci = `${from}${to}${promotion ?? ''}`.toLowerCase();
    const expected = (retryActive.bestMoveUci ?? '').toLowerCase();
    if (uci === expected || uci.slice(0, 4) === expected.slice(0, 4)) {
      setRetryStatus('correct');
      setRetryFixedCount((n) => n + 1);
    } else {
      setRetryStatus('wrong');
    }
  }

  function advanceRetry() {
    if (retryIdx + 1 >= retryQueue.length) {
      setRetryStatus('idle');
      return;
    }
    const nextIdx = retryIdx + 1;
    setRetryIdx(nextIdx);
    setRetryStatus('asking');
    setOrientation(retryQueue[nextIdx].color);
  }

  // SVG Eval Graph coordinates
  const graphWidth = 420;
  const graphHeight = 84;
  const evalPoints = useMemo(() => {
    if (!report || report.evalSeriesCp.length < 2) return [];
    const maxCp = 700;
    const n = report.evalSeriesCp.length;
    return report.evalSeriesCp.map((cp, idx) => {
      const x = (idx / Math.max(1, n - 1)) * graphWidth;
      const clamped = Math.max(-maxCp, Math.min(maxCp, cp));
      const y = graphHeight / 2 - (clamped / maxCp) * (graphHeight / 2 - 6);
      return {x, y, idx, cp};
    });
  }, [report]);

  const polylineStr = evalPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaStr =
    evalPoints.length > 0
      ? `0,${graphHeight / 2} ${polylineStr} ${graphWidth},${graphHeight / 2}`
      : '';

  const effectiveDisclaimer =
    report?.engineLabel ??
    (reviewEngine === 'stockfish-19'
      ? 'Stockfish 19 Lite (GPL-3.0, Multi-PV Top-3)'
      : REVIEW_ENGINE_DISCLAIMER);

  return (
    <main className="mx-auto w-full max-w-[1440px] px-3 py-5 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-parlor-border)] pb-3 print:border-black/20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="print:hidden inline-flex min-h-[42px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-3 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back
          </button>
          <div>
            <h1 className="lr-heading-page font-semibold text-[var(--color-ivory)]">
              Game Review
            </h1>
            <p className="text-[11px] text-[var(--color-ivory-subtle)]">{effectiveDisclaimer}</p>
          </div>
        </div>

        <div className="print:hidden flex flex-wrap items-center gap-2">
          {/* Engine Mode Selector */}
          <div
            className="inline-flex rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-0.5 text-[11px]"
            role="group"
            aria-label="Review analysis engine"
          >
            <button
              type="button"
              data-testid="review-engine-ts"
              aria-pressed={reviewEngine === 'pure-ts'}
              onClick={() => setReviewEngine('pure-ts')}
              className={`min-h-[34px] rounded-[3px] px-2.5 font-medium transition-colors lg:min-h-[30px] ${
                reviewEngine === 'pure-ts'
                  ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                  : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              Pure-TS Fast
            </button>
            <button
              type="button"
              data-testid="review-engine-sf19"
              aria-pressed={reviewEngine === 'stockfish-19'}
              onClick={() => setReviewEngine('stockfish-19')}
              className={`inline-flex min-h-[34px] items-center gap-1 rounded-[3px] px-2.5 font-medium transition-colors lg:min-h-[30px] ${
                reviewEngine === 'stockfish-19'
                  ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                  : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              <Cpu className="h-3 w-3" aria-hidden="true" />
              Stockfish 19 (Top 3)
            </button>
          </div>

          {report && report.retryCandidates.length > 0 && (
            <button
              type="button"
              onClick={startRetryMistakes}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded bg-[var(--color-brass)] px-3 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)] lg:min-h-[34px]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Mistakes ({report.retryCandidates.length})
            </button>
          )}
          {report && (
            <button
              type="button"
              data-testid="review-export-scorecard-btn"
              onClick={() =>
                void exportReviewScorecardPng({
                  report,
                  whiteLabel: 'White',
                  blackLabel: 'Black',
                  resultLabel:
                    game.result === 'white'
                      ? '1-0'
                      : game.result === 'black'
                        ? '0-1'
                        : game.result === 'draw'
                          ? '1/2-1/2'
                          : '*',
                })
              }
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
            >
              <ImageDown className="h-3.5 w-3.5" aria-hidden="true" />
              Scorecard PNG
            </button>
          )}
          {report && onSaveToStudy && (
            <button
              type="button"
              onClick={() => {
                const tree = buildMoveTreeFromMoves(
                  INITIAL_FEN,
                  report.plies.map((p) => p.san),
                );
                onSaveToStudy(`Review · ${game.id.slice(-6)}`, tree);
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
            >
              <BookMarked className="h-3.5 w-3.5" aria-hidden="true" />
              Save Study
            </button>
          )}
          {onOpenInAnalyze && game.pgn.trim() && (
            <button
              type="button"
              onClick={() => onOpenInAnalyze(game.pgn, `Analysis · ${game.id.slice(-6)}`)}
              className="inline-flex min-h-[42px] items-center rounded border border-[var(--color-parlor-border)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
            >
              Analyze
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print
          </button>
          <button
            type="button"
            onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
            className="inline-flex min-h-[42px] items-center rounded border border-[var(--color-parlor-border)] px-3 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
          >
            Flip
          </button>
        </div>
      </div>

      {/* Streaming Progress / Error Banner */}
      {isAnalyzing && (
        <div
          className="mb-4 flex items-center justify-between gap-4 rounded-md border border-[var(--color-brass)]/40 bg-[var(--color-parlor-surface)] px-4 py-3"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="flex-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--color-ivory)]">
                {reviewEngine === 'stockfish-19' && stockfishInstalled
                  ? 'Analyzing moves with Stockfish 19 Multi-PV 3…'
                  : 'Analyzing moves off-thread…'}
              </span>
              <span className="font-mono-tabular text-[var(--color-brass)]">
                {progress.done} / {progress.total} plies
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-parlor-bg)]">
              <div
                className="h-full origin-left bg-[var(--color-brass)] transition-transform duration-150 motion-reduce:transition-none"
                style={{
                  transform: `scaleX(${Math.min(1, progress.done / Math.max(1, progress.total))})`,
                }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded border border-[var(--color-parlor-border-strong)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-crimson-accent)] hover:text-[var(--color-crimson-accent)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between rounded-md border border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 px-4 py-3 text-xs text-[var(--color-ivory)]"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => startReview()}
            className="inline-flex items-center gap-1 rounded border border-[var(--color-parlor-border-strong)] px-2.5 py-1 font-medium"
          >
            <RotateCcw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Board + Eval Bar */}
        <section className="flex flex-col items-center lg:col-span-7">
          <div className="lr-board-stage mx-auto flex items-stretch gap-2">
            <EvalBar
              scoreCp={currentEvalCp}
              orientation={orientation}
              loading={isAnalyzing}
              engineLabel={effectiveDisclaimer}
            />
            <div className="min-w-0 flex-1">
              <ChessBoard
                fen={displayedFen}
                orientation={orientation}
                theme={theme}
                showCoordinates={showCoordinates}
                showLegalMoves={showLegalMoves}
                interactive={Boolean(retryActive && retryStatus === 'asking')}
                allowedColor={retryActive ? retryActive.color : 'both'}
                lastMoveUci={retryActive ? null : activePlyObj?.uci ?? null}
                hintMove={hintArrow}
                onMove={handleRetryMove}
                label="Game review chessboard"
              />
            </div>
          </div>

          {/* Retry Mistakes interactive bar */}
          {retryActive && (
            <div className="mt-3 w-full max-w-[610px] rounded-md border border-[var(--color-brass)]/50 bg-[var(--color-parlor-surface)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono-tabular font-semibold uppercase tracking-[0.12em] text-[var(--color-brass)]">
                    Retry {retryIdx + 1} / {retryQueue.length}
                  </span>
                  <span className="ml-2 text-[var(--color-ivory-muted)]">
                    You played{' '}
                    <strong className="font-mono-tabular text-[var(--color-crimson-accent)]">
                      {retryActive.san}
                    </strong>{' '}
                    ({retryActive.classification}). Find a stronger move for {retryActive.color}!
                  </span>
                </div>
                <span className="font-mono-tabular text-[var(--color-emerald-accent)]">
                  Fixed: {retryFixedCount}
                </span>
              </div>
              {retryStatus === 'correct' && (
                <div className="mt-2 flex items-center justify-between rounded bg-[var(--color-emerald-accent)]/12 px-3 py-2 text-xs text-[var(--color-ivory)]">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-[var(--color-emerald-accent)]" />
                    Great find! Engine preferred{' '}
                    <strong className="font-mono-tabular">{retryActive.bestMoveSan}</strong>.
                  </span>
                  <button
                    type="button"
                    onClick={advanceRetry}
                    className="rounded bg-[var(--color-emerald-accent)] px-2.5 py-1 text-[11px] font-semibold text-[#102018]"
                  >
                    {retryIdx + 1 >= retryQueue.length ? 'Finish' : 'Next'}
                  </button>
                </div>
              )}
              {retryStatus === 'wrong' && (
                <div className="mt-2 flex items-center justify-between rounded bg-[var(--color-crimson-accent)]/12 px-3 py-2 text-xs text-[var(--color-ivory)]">
                  <span className="flex items-center gap-1.5">
                    <XCircle className="h-4 w-4 text-[var(--color-crimson-accent)]" />
                    Not the engine&apos;s best choice ({retryActive.bestMoveSan ?? 'try again'}).
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRetryStatus('asking')}
                      className="rounded border border-[var(--color-parlor-border-strong)] px-2 py-0.5 text-[11px]"
                    >
                      Try again
                    </button>
                    <button
                      type="button"
                      onClick={advanceRetry}
                      className="rounded bg-[var(--color-brass)] px-2 py-0.5 text-[11px] font-semibold text-[#171412]"
                    >
                      Skip
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Scrubber controls */}
          {report && !retryActive && (
            <div className="print:hidden mt-3 flex w-full max-w-[610px] items-center justify-between gap-2">
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={selectedPly === 0}
                  onClick={() => setSelectedPly(0)}
                  aria-label="Start of game"
                  className="flex h-8 w-9 items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] disabled:opacity-35"
                >
                  <ChevronFirst className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={selectedPly === 0}
                  onClick={() => setSelectedPly((p) => Math.max(0, p - 1))}
                  aria-label="Previous ply"
                  className="flex h-8 w-9 items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={selectedPly >= report.plies.length}
                  onClick={() => setSelectedPly((p) => Math.min(report.plies.length, p + 1))}
                  aria-label="Next ply"
                  className="flex h-8 w-9 items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={selectedPly >= report.plies.length}
                  onClick={() => setSelectedPly(report.plies.length)}
                  aria-label="End of game"
                  className="flex h-8 w-9 items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] disabled:opacity-35"
                >
                  <ChevronLast className="h-4 w-4" />
                </button>
              </div>
              <span className="font-mono-tabular text-xs text-[var(--color-ivory-muted)]">
                Eval {formatEvalLabel(currentEvalCp)} · Ply {selectedPly}/{report.plies.length}
              </span>
            </div>
          )}
        </section>

        {/* Right Review Dock: Accuracy, SVG Graph, Multi-PV Top-3, Move Breakdown */}
        <aside className="flex flex-col gap-4 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4 lg:col-span-5">
          {!report ? (
            <div className="py-10 text-center text-xs text-[var(--color-ivory-subtle)]">
              {isAnalyzing
                ? 'Computing evaluations and classifying moves…'
                : 'No review report loaded yet.'}
            </div>
          ) : (
            <>
              {/* Accuracy Cards */}
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    {label: 'White', summary: report.white},
                    {label: 'Black', summary: report.black},
                  ] as const
                ).map((side) => (
                  <div
                    key={side.label}
                    className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                        {side.label} Accuracy
                      </p>
                      <InfoPopover
                        label={`${side.label} estimated performance info`}
                        title="Estimated Performance (not FIDE)"
                        align="right"
                        body={`Heuristic single-game estimate derived purely from avg centipawn loss (${side.summary.avgCpLoss} cp) and accuracy (${side.summary.accuracyPct.toFixed(1)}%). Not an official FIDE, USCF, or Lichess rating.`}
                      />
                    </div>
                    <p className="font-mono-tabular mt-0.5 text-2xl font-semibold text-[var(--color-ivory)]">
                      {side.summary.accuracyPct.toFixed(1)}%
                    </p>
                    <p className="font-mono-tabular mt-0.5 text-[11px] text-[var(--color-ivory-subtle)]">
                      ACPL {side.summary.avgCpLoss}
                      {side.summary.estimatedPerfRating
                        ? ` · Est. ${side.summary.estimatedPerfRating}`
                        : ''}
                    </p>
                  </div>
                ))}
              </div>

              {/* Phase Accuracy Card (Opening / Middlegame / Endgame) */}
              {report.phases && report.phases.length > 0 && (
                <div
                  data-testid="review-phase-card"
                  className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3"
                >
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                    Phase Accuracy
                  </p>
                  <div className="space-y-2">
                    {report.phases.map((ph) => (
                      <div key={ph.phase} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                        <span className="col-span-3 font-medium capitalize text-[var(--color-ivory-muted)]">
                          {ph.phase}
                        </span>
                        <div className="col-span-9 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="w-3 text-[10px] text-[var(--color-ivory-subtle)]">W</span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#2a2420]">
                              {ph.whiteAccuracyPct !== null && (
                                <div
                                  className="h-full bg-[#EFE6D7]"
                                  style={{width: `${ph.whiteAccuracyPct}%`}}
                                />
                              )}
                            </div>
                            <span className="font-mono-tabular w-9 text-right text-[10px] text-[var(--color-ivory)]">
                              {ph.whiteAccuracyPct !== null ? `${ph.whiteAccuracyPct.toFixed(0)}%` : '—'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-3 text-[10px] text-[var(--color-ivory-subtle)]">B</span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#2a2420]">
                              {ph.blackAccuracyPct !== null && (
                                <div
                                  className="h-full bg-[var(--color-brass)]"
                                  style={{width: `${ph.blackAccuracyPct}%`}}
                                />
                              )}
                            </div>
                            <span className="font-mono-tabular w-9 text-right text-[10px] text-[var(--color-ivory)]">
                              {ph.blackAccuracyPct !== null ? `${ph.blackAccuracyPct.toFixed(0)}%` : '—'}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Clickable 9-Tier Move-Quality Pills (cycles matching moves) */}
              <div
                data-testid="review-quality-pills"
                className="flex flex-wrap gap-1.5"
              >
                {QUALITY_ORDER.map((tier) => {
                  const total =
                    (report.white.qualityCounts?.[tier] ?? 0) +
                    (report.black.qualityCounts?.[tier] ?? 0);
                  if (total === 0) return null;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => {
                        const matches = report.plies.filter(
                          (p) => (p.qualityTier ?? p.classification) === tier,
                        );
                        if (matches.length === 0) return;
                        const next =
                          matches.find((m) => m.ply > selectedPly) ?? matches[0];
                        setRetryStatus('idle');
                        setSelectedPly(next.ply);
                      }}
                      className={`font-mono-tabular inline-flex min-h-[30px] items-center gap-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-[10px] font-semibold hover:border-[var(--color-brass)] ${QUALITY_STYLE[tier]}`}
                    >
                      <span>{tier}</span>
                      <span className="text-[var(--color-ivory)]">{total}</span>
                    </button>
                  );
                })}
              </div>

              {/* Interactive SVG Eval Graph */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--color-ivory-subtle)]">
                  <span className="uppercase tracking-[0.12em]">Eval Advantage Graph</span>
                  <span>Click node to jump</span>
                </div>
                <svg
                  viewBox={`0 0 ${graphWidth} ${graphHeight}`}
                  className="h-[88px] w-full rounded border border-[var(--color-parlor-border)] bg-[#1A1613]"
                  role="img"
                  aria-label="Evaluation advantage graph across plies"
                >
                  <line
                    x1="0"
                    y1={graphHeight / 2}
                    x2={graphWidth}
                    y2={graphHeight / 2}
                    stroke="rgba(244,232,211,0.18)"
                    strokeDasharray="3 3"
                  />
                  {areaStr && <polygon points={areaStr} fill="rgba(200,155,75,0.16)" />}
                  {polylineStr && (
                    <polyline
                      points={polylineStr}
                      fill="none"
                      stroke="#C89B4B"
                      strokeWidth="1.8"
                    />
                  )}
                  {evalPoints.map((pt) => (
                    <circle
                      key={pt.idx}
                      cx={pt.x}
                      cy={pt.y}
                      r={pt.idx === selectedPly ? 4.5 : 3}
                      fill={pt.idx === selectedPly ? '#38B882' : '#F4EDE1'}
                      opacity={pt.idx === selectedPly ? 1 : 0.65}
                      className="cursor-pointer"
                      onClick={() => {
                        setRetryStatus('idle');
                        setSelectedPly(pt.idx);
                      }}
                    >
                      <title>{`Ply ${pt.idx}: ${formatEvalLabel(pt.cp)}`}</title>
                    </circle>
                  ))}
                </svg>
              </div>

              {/* Active Move Detail + Multi-PV Top-3 Engine Lines */}
              {(activePlyObj || activeMultiPvLines.length > 0) && (
                <div
                  data-testid="review-active-detail"
                  className="space-y-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 py-2.5 text-xs"
                >
                  {activePlyObj && (
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tabular font-semibold text-[var(--color-ivory)]">
                          {activePlyObj.moveNumber}.
                          {activePlyObj.color === 'black' ? '..' : ''} {activePlyObj.san}
                        </span>
                        <span className={`font-semibold ${CLASS_STYLE[activePlyObj.classification]}`}>
                          {activePlyObj.classification}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--color-ivory-muted)]">
                        Loss:{' '}
                        <span className="font-mono-tabular">{activePlyObj.centipawnLoss} cp</span>
                        {activePlyObj.bestMoveSan &&
                          activePlyObj.bestMoveUci !== activePlyObj.uci && (
                            <>
                              {' · '}Best engine line:{' '}
                              <strong className="font-mono-tabular text-[var(--color-emerald-accent)]">
                                {activePlyObj.bestMoveSan}
                              </strong>
                            </>
                          )}
                      </p>
                      {activePlyObj.coach && (
                        <p
                          data-testid="review-coach-line"
                          className="mt-2 flex items-start gap-1.5 rounded border border-[var(--color-brass)]/35 bg-[var(--color-brass-dim)] px-2.5 py-2 text-[11px] leading-relaxed text-[var(--color-ivory)]"
                        >
                          <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-brass)]" />
                          <span>{activePlyObj.coach.summary}</span>
                        </p>
                      )}
                    </div>
                  )}

                  {(preMoveMultiPvLines.length > 0 || activeMultiPvLines.length > 0) && (
                    <div
                      data-testid="review-multipv-lines"
                      className="space-y-1 border-t border-[var(--color-parlor-border)] pt-2"
                    >
                      <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--color-ivory-subtle)]">
                        {preMoveMultiPvLines.length > 0
                          ? 'Stockfish 19 Top-3 Engine Alternatives'
                          : 'Stockfish 19 Top-3 Engine Lines'}
                      </span>
                      <ol className="space-y-0.5">
                        {(preMoveMultiPvLines.length > 0
                          ? preMoveMultiPvLines
                          : activeMultiPvLines
                        ).map((line) => (
                          <li
                            key={line.rank}
                            className="font-mono-tabular flex items-baseline justify-between gap-2 text-[11px]"
                          >
                            <span className="truncate text-[var(--color-ivory)]">
                              <span className="mr-1 text-[var(--color-ivory-subtle)]">
                                #{line.rank}
                              </span>
                              {line.pvSan.join(' ')}
                            </span>
                            <span className="shrink-0 font-semibold text-[var(--color-brass)]">
                              {formatEvalLabel(line.scoreCp)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}

              {/* Move Classification List */}
              <div className="lr-scroll max-h-[250px] overflow-y-auto rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-1.5">
                <table className="w-full text-left text-xs">
                  <thead className="text-[10px] uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                    <tr>
                      <th className="px-2 py-1">Ply</th>
                      <th className="px-2 py-1">Move</th>
                      <th className="px-2 py-1">Eval</th>
                      <th className="px-2 py-1 text-right">Label</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-parlor-border)]/50">
                    {report.plies.map((p) => {
                      const active = p.ply === selectedPly;
                      return (
                        <tr
                          key={p.ply}
                          onClick={() => {
                            setRetryStatus('idle');
                            setSelectedPly(p.ply);
                          }}
                          className={`cursor-pointer ${
                            active
                              ? 'bg-[var(--color-brass-dim)]'
                              : 'hover:bg-[var(--color-parlor-surface)]'
                          }`}
                        >
                          <td className="font-mono-tabular px-2 py-1 text-[var(--color-ivory-subtle)]">
                            {p.moveNumber}.{p.color === 'black' ? '..' : ''}
                          </td>
                          <td className="font-mono-tabular px-2 py-1 font-medium text-[var(--color-ivory)]">
                            {p.san}
                          </td>
                          <td className="font-mono-tabular px-2 py-1 text-[var(--color-ivory-muted)]">
                            {formatEvalLabel(p.evalAfterCp)}
                          </td>
                          <td
                            className={`px-2 py-1 text-right font-medium ${CLASS_STYLE[p.classification]}`}
                          >
                            {p.classification}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
