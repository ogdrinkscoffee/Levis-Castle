import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  BookMarked,
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  Download,
  GitBranch,
  Play,
  RotateCw,
  Square as StopIcon,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import { EvalBar } from '../components/EvalBar';
import { VariantBadge } from '../components/VariantBadge';
import { VariantPocketTray } from '../components/VariantPocketTray';
import { exportPositionPng } from '../adapters/boardExport';
import { parsePgnStrict } from '../core/chessEngine';
import { MOVE_TIER_META, type MoveTier } from '../core/reviewAndTraining';
import { explainPlayedMove } from '../core/tacticsAndExplain';
import {
  buildOpeningExplorerIndex,
  exportPgnWithVariations,
  queryOpeningExplorer,
  tryPlayBranchMove,
  type ActiveBranch,
} from '../core/variationAndExplorer';
import type {
  BoardPalette,
  CompletedGameRecord,
  GameReviewSummary,
  PlyReviewAnnotation,
  ThemeMode,
} from '../core/storage';
import {
  computeFogVisibleSquares,
  createInitialVariantState,
  formatVariantPgnTags,
  getVariantKingInCheckSquare,
  getVariantTurn,
  parseVariantPgn,
  redactFogFenForViewer,
  redactFogMoveSanForViewer,
  replayVariantMoves,
} from '../variants/engine';
import {
  HILL_SQUARES,
  getVariantConfig,
  isStandardVariant,
  parseVariantIdFromPgnTag,
  sanitizeVariantId,
  type VariantId,
  type VariantRuntimeState,
} from '../variants/registry';
import { sharedStockfish, type MultiPvLine } from '../engine/stockfishWorkerClient';

export type ReviewCustomTargetInput =
  | string
  | {
      fen: string;
      variantId?: VariantId;
      variantState?: VariantRuntimeState;
      title?: string;
    };

export interface ReviewScreenProps {
  games: CompletedGameRecord[];
  selectedGameId: string | null;
  initialCustomFen: ReviewCustomTargetInput | null;
  reviewDepth: number;
  boardPalette?: BoardPalette;
  appTheme?: ThemeMode;
  onSelectGame: (id: string) => void;
  onSaveReviewSummary: (gameId: string, summary: GameReviewSummary) => void;
  onPlayFromFen: (
    target:
      | string
      | { fen: string; variantId?: VariantId; chess960Index?: number }
  ) => void;
  onSaveToStudy?: (payload: {
    title: string;
    fen: string;
    pgn?: string;
    notes: string;
    tags?: string[];
    linkedGameId?: string;
    variantId?: VariantId;
    variantState?: VariantRuntimeState;
  }) => void;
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
  appTheme = 'dark',
  onSelectGame,
  onSaveReviewSummary,
  onPlayFromFen,
  onSaveToStudy,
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
    variantId?: VariantId;
    initialVariantState?: VariantRuntimeState;
    isOngoing?: boolean;
    playerColor?: 'w' | 'b';
    mode?: CompletedGameRecord['mode'];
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
  const [branches, setBranches] = useState<ActiveBranch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const explorerIndex = useMemo(() => buildOpeningExplorerIndex(games), [games]);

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
      variantId: found.variantId,
      initialVariantState: found.initialVariantState,
      isOngoing: found.outcome.status === 'ongoing',
      playerColor: found.playerColor,
      mode: found.mode,
    };
  }, [customReviewTarget, games, selectedGameId]);

  const activeVariantId = sanitizeVariantId(activeTarget?.variantId);
  const isVariantTarget = !isStandardVariant(activeVariantId);
  const variantCfg = getVariantConfig(activeVariantId);
  const isFogOngoing = Boolean(
    isVariantTarget && activeVariantId === 'fogOfWar' && activeTarget?.isOngoing
  );

  const variantStates = useMemo<VariantRuntimeState[]>(() => {
    if (!activeTarget || !isVariantTarget) return [];
    const base =
      activeTarget.initialVariantState ??
      createInitialVariantState(activeVariantId, { fen: activeTarget.initialFen });
    return replayVariantMoves(base, activeTarget.moves);
  }, [activeTarget, isVariantTarget, activeVariantId]);

  const displayedVariantState: VariantRuntimeState | null = useMemo(() => {
    if (!isVariantTarget || variantStates.length === 0) return null;
    return variantStates[Math.max(0, Math.min(selectedPly, variantStates.length - 1))] ?? null;
  }, [isVariantTarget, variantStates, selectedPly]);

  useEffect(() => {
    if (activeTarget) {
      setSelectedPly(activeTarget.moves.length);
      setBranches([]);
      setActiveBranchId(null);
    }
  }, [activeTarget?.id]);

  // Quick live evaluation for standalone custom FEN (standard chess only)
  useEffect(() => {
    if (!initialCustomFen) return;
    const fenStr = typeof initialCustomFen === 'string' ? initialCustomFen : initialCustomFen.fen;
    const customVariantId =
      typeof initialCustomFen === 'string'
        ? 'standard'
        : sanitizeVariantId(initialCustomFen.variantId);
    const customTitle =
      typeof initialCustomFen === 'string'
        ? 'Custom Board Position'
        : initialCustomFen.title || `${getVariantConfig(customVariantId).name} Position`;
    const isCustomVariant = !isStandardVariant(customVariantId);
    const customInitialState = isCustomVariant
      ? (typeof initialCustomFen === 'object' && initialCustomFen.variantState
          ? initialCustomFen.variantState
          : createInitialVariantState(customVariantId, { fen: fenStr }))
      : undefined;

    setCustomReviewTarget({
      id: `fen_analysis_${Date.now()}`,
      title: customTitle,
      initialFen: fenStr,
      moves: [],
      ...(isCustomVariant ? { variantId: customVariantId, initialVariantState: customInitialState } : {}),
    });
    setSelectedPly(0);
    setQuickEval(null);
    if (isCustomVariant) {
      return;
    }

    const controller = new AbortController();
    sharedStockfish
      .evaluatePositionMultiPv(fenStr, Math.min(12, reviewDepth), controller.signal, 2)
      .then((res) => {
        if (controller.signal.aborted) return;
        const turn = fenStr.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
        const sign = turn === 'w' ? 1 : -1;
        setQuickEval({
          whiteCp: res.pv1ScoreCp * sign,
          whiteMate: res.pv1MateIn !== null ? res.pv1MateIn * sign : null,
          bestUci: res.bestMoveUci,
          lines: res.lines,
        });
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.warn('[ReviewScreen] Custom position analysis failed:', err);
        }
      });
    return () => controller.abort();
  }, [initialCustomFen, reviewDepth]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const activeBranch = useMemo(
    () => (activeBranchId ? branches.find((b) => b.id === activeBranchId) ?? null : null),
    [branches, activeBranchId]
  );

  const mainlineFen = useMemo(() => {
    if (!activeTarget) return new Chess().fen();
    if (isVariantTarget && displayedVariantState) return displayedVariantState.fen;
    if (selectedPly <= 0) return activeTarget.initialFen;
    return activeTarget.moves[selectedPly - 1]?.afterFen ?? activeTarget.initialFen;
  }, [activeTarget, isVariantTarget, displayedVariantState, selectedPly]);

  const currentFen = useMemo(() => {
    if (!isVariantTarget && activeBranch && activeBranch.moves.length > 0) {
      return activeBranch.moves[activeBranch.moves.length - 1].afterFen;
    }
    return mainlineFen;
  }, [isVariantTarget, activeBranch, mainlineFen]);

  const currentLastMove = useMemo(() => {
    if (!isVariantTarget && activeBranch && activeBranch.moves.length > 0) {
      const bm = activeBranch.moves[activeBranch.moves.length - 1];
      return { from: bm.from, to: bm.to };
    }
    if (!activeTarget || selectedPly <= 0) return null;
    const mv = activeTarget.moves[selectedPly - 1];
    return mv ? { from: mv.from, to: mv.to } : null;
  }, [isVariantTarget, activeBranch, activeTarget, selectedPly]);

  const fogViewerColor = useMemo(() => {
    if (!isFogOngoing || !displayedVariantState) return 'w' as const;
    return activeTarget?.mode === 'pass_and_play'
      ? getVariantTurn(displayedVariantState)
      : activeTarget?.playerColor ?? 'w';
  }, [isFogOngoing, displayedVariantState, activeTarget?.mode, activeTarget?.playerColor]);

  const fogVisibleSquares = useMemo(() => {
    if (!isFogOngoing || !displayedVariantState) return undefined;
    return computeFogVisibleSquares(displayedVariantState, fogViewerColor);
  }, [isFogOngoing, displayedVariantState, fogViewerColor]);

  const safeDisplayFen = useMemo(() => {
    if (isFogOngoing && fogVisibleSquares) {
      return redactFogFenForViewer(currentFen, fogVisibleSquares, fogViewerColor);
    }
    return currentFen;
  }, [isFogOngoing, fogVisibleSquares, currentFen, fogViewerColor]);

  const currentBlastSquares = useMemo(() => {
    if (!isVariantTarget || activeVariantId !== 'atomic' || !activeTarget || selectedPly <= 0) {
      return undefined;
    }
    return activeTarget.moves[selectedPly - 1]?.blastSquares;
  }, [isVariantTarget, activeVariantId, activeTarget, selectedPly]);

  const currentAnnotation: PlyReviewAnnotation | null = useMemo(() => {
    if (isVariantTarget || activeBranch || !activeTarget?.review || selectedPly <= 0) return null;
    return activeTarget.review.plies[selectedPly - 1] ?? null;
  }, [isVariantTarget, activeBranch, activeTarget, selectedPly]);

  const moveExplanation = useMemo(() => {
    if (isVariantTarget) return null;
    if (activeBranch && activeBranch.moves.length > 0) {
      const last = activeBranch.moves[activeBranch.moves.length - 1];
      const beforeFen =
        activeBranch.moves.length === 1
          ? activeBranch.baseFen
          : activeBranch.moves[activeBranch.moves.length - 2].afterFen;
      return {
        san: last.san,
        ...explainPlayedMove(beforeFen, last.uci, null),
      };
    }
    if (!activeTarget || selectedPly <= 0) return null;
    const mv = activeTarget.moves[selectedPly - 1];
    if (!mv) return null;
    const beforeFen =
      selectedPly === 1
        ? activeTarget.initialFen
        : activeTarget.moves[selectedPly - 2]?.afterFen ?? activeTarget.initialFen;
    return {
      san: mv.san,
      ...explainPlayedMove(beforeFen, `${mv.from}${mv.to}${mv.promotion ?? ''}`, currentAnnotation?.bestMoveUci),
    };
  }, [isVariantTarget, activeBranch, activeTarget, selectedPly, currentAnnotation?.bestMoveUci]);

  const explorerPos = useMemo(
    () => (isVariantTarget ? null : queryOpeningExplorer(explorerIndex, currentFen)),
    [isVariantTarget, explorerIndex, currentFen]
  );

  const evalForBar = currentAnnotation
    ? { whiteCp: currentAnnotation.evalAfterWhiteCp, whiteMate: currentAnnotation.evalAfterWhiteMate }
    : quickEval
    ? { whiteCp: quickEval.whiteCp, whiteMate: quickEval.whiteMate }
    : { whiteCp: 0, whiteMate: null };

  const handleBoardExploreMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (isVariantTarget) return;
    // If stepping along the mainline without an active branch, just advance the cursor
    if (!activeBranch && activeTarget && selectedPly < activeTarget.moves.length) {
      const nextMain = activeTarget.moves[selectedPly];
      const playedUci = `${from}${to}${promotion ?? ''}`;
      const mainUci = `${nextMain.from}${nextMain.to}${nextMain.promotion ?? ''}`;
      if (playedUci === mainUci) {
        setSelectedPly(selectedPly + 1);
        return;
      }
    }
    const baseFen = activeBranch ? activeBranch.baseFen : mainlineFen;
    const startPly = activeBranch ? activeBranch.startPly : selectedPly;
    const res = tryPlayBranchMove(activeBranch, startPly, baseFen, from, to, promotion);
    if (!res) return;
    if (activeBranch) {
      setBranches((prev) => prev.map((b) => (b.id === activeBranch.id ? res.nextBranch : b)));
    } else {
      setBranches((prev) => [...prev, res.nextBranch]);
      setActiveBranchId(res.nextBranch.id);
    }
  };

  const handleExportVariationPgn = () => {
    if (!activeTarget) return;
    if (isFogOngoing) {
      onNotify('Export is available once the Fog of War match ends.');
      return;
    }
    let pgn: string;
    if (isVariantTarget) {
      const headers = formatVariantPgnTags({
        variantId: activeVariantId,
        initialFen: activeTarget.initialFen,
        whiteName: 'White',
        blackName: activeTarget.title,
        resultToken: '*',
        chess960Index: activeTarget.initialVariantState?.chess960Index,
      });
      const pairs: string[] = [];
      for (let i = 0; i < activeTarget.moves.length; i += 2) {
        const num = Math.floor(i / 2) + 1;
        const w = activeTarget.moves[i]?.san ?? '';
        const b = activeTarget.moves[i + 1]?.san ?? '';
        pairs.push(b ? `${num}. ${w} ${b}` : `${num}. ${w}`);
      }
      pgn = `${headers.join('\n')}\n\n${pairs.join(' ')} *\n`.trim() + '\n';
    } else {
      pgn = exportPgnWithVariations({
        eventTitle: activeTarget.title,
        initialFen: activeTarget.initialFen,
        mainMoves: activeTarget.moves,
        branches,
        resultToken: '*',
      });
    }
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'levis-castle-review.pgn';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('PGN exported with variations');
  };

  const handleLoadPgn = () => {
    setPgnError(null);
    const variantTagMatch = /^\s*\[Variant\s+"([^"]*)"\]\s*$/im.exec(pgnPaste);
    const detectedVariantId = variantTagMatch
      ? parseVariantIdFromPgnTag(variantTagMatch[1])
      : 'standard';

    if (detectedVariantId !== 'standard') {
      const parsedVar = parseVariantPgn(pgnPaste);
      if (!parsedVar.ok) {
        setPgnError(`${parsedVar.error.message} ${parsedVar.error.fixHint}`);
        return;
      }
      setCustomReviewTarget({
        id: `pgn_custom_${Date.now()}`,
        title: parsedVar.value.tags.Event || `Imported ${getVariantConfig(parsedVar.value.variantId).name}`,
        initialFen: parsedVar.value.initialFen,
        moves: parsedVar.value.moves,
        variantId: parsedVar.value.variantId,
        initialVariantState: parsedVar.value.initialState,
      });
      setSelectedPly(parsedVar.value.moves.length);
      setQuickEval(null);
      setPgnPaste('');
      onNotify('Loaded variant PGN for review');
      return;
    }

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
    if (!activeTarget || isVariantTarget || activeTarget.moves.length === 0) return;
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
        console.error('[ReviewScreen] Review failed:', err);
        setPgnError("Couldn't finish reviewing this game right now.");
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
        setActiveBranchId(null);
        setSelectedPly(idx + 1);
        return;
      }
    }
  };

  const handleExportPng = async () => {
    if (isFogOngoing) {
      onNotify('Export is available once the Fog of War match ends.');
      return;
    }
    const success = await exportPositionPng({
      fen: safeDisplayFen,
      orientation: flipped ? 'black' : 'white',
      theme: boardPalette,
      appTheme,
      title: "Levi's Castle",
      subtitle: activeTarget ? `${activeTarget.title} (Move ${selectedPly})` : 'Position Analysis',
      lastMoveUci:
        !isFogOngoing && currentLastMove ? `${currentLastMove.from}${currentLastMove.to}` : null,
    });
    if (success) onNotify('Position image exported');
    else onNotify("Couldn't export position image.");
  };

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !activeTarget) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setActiveBranchId(null);
        setSelectedPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setActiveBranchId(null);
        setSelectedPly((p) => Math.min(activeTarget.moves.length, p + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveBranchId(null);
        setSelectedPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveBranchId(null);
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
            Move-by-move accuracy and evaluation for your games.
          </p>
        </div>

        {games.length > 0 && (
          <select
            aria-label="Choose saved game to review"
            value={customReviewTarget ? '' : activeTarget?.id ?? ''}
            onChange={(e) => {
              setCustomReviewTarget(null);
              setQuickEval(null);
              setBranches([]);
              setActiveBranchId(null);
              onSelectGame(e.target.value);
            }}
            className="min-h-[42px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
          >
            {customReviewTarget && <option value="">Custom position or PGN</option>}
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.variantId && g.variantId !== 'standard' ? `[${getVariantConfig(g.variantId).shortLabel}] ` : ''}
                vs {g.opponentLabel} · {g.resultToken} ({g.moves.length} moves)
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
          {isVariantTarget && (
            <div className="flex flex-wrap items-center gap-2">
              <VariantBadge
                variantId={activeVariantId}
                chess960Index={activeTarget?.initialVariantState?.chess960Index}
              />
              {activeVariantId === 'threeCheck' && displayedVariantState && (
                <span className="font-mono-tabular text-[11px] font-semibold text-[var(--color-brass-text)]">
                  Checks: W {displayedVariantState.checksGiven.w}/3 · B {displayedVariantState.checksGiven.b}/3
                </span>
              )}
            </div>
          )}

          {isVariantTarget && activeVariantId === 'crazyhouse' && displayedVariantState && (
            <VariantPocketTray
              color={flipped ? 'w' : 'b'}
              pocket={displayedVariantState.pockets[flipped ? 'w' : 'b']}
              selectedPiece={null}
              interactive={false}
              onSelectPiece={() => undefined}
            />
          )}

          <div className="flex items-stretch gap-1.5">
            {!isVariantTarget && (
              <EvalBar
                whiteCp={evalForBar.whiteCp}
                whiteMate={evalForBar.whiteMate}
                orientation={flipped ? 'black' : 'white'}
              />
            )}
            <div className="min-w-0 flex-1">
              <ChessBoard
                fen={safeDisplayFen}
                orientation={flipped ? 'black' : 'white'}
                theme={boardPalette}
                interactive={!isVariantTarget}
                variantMode={isVariantTarget}
                allowsKingPromotion={variantCfg.allowsKingPromotion}
                checkSquareOverride={
                  isVariantTarget && displayedVariantState && !isFogOngoing
                    ? getVariantKingInCheckSquare(displayedVariantState)
                    : undefined
                }
                hillSquares={activeVariantId === 'koth' ? HILL_SQUARES : undefined}
                blastSquares={currentBlastSquares}
                fogVisibleSquares={fogVisibleSquares}
                onMove={(from, to, promo) => handleBoardExploreMove(from, to, promo)}
                lastMoveUci={
                  !isFogOngoing && currentLastMove ? `${currentLastMove.from}${currentLastMove.to}` : null
                }
                label="Game Review Board"
              />
            </div>
          </div>

          {isVariantTarget && activeVariantId === 'crazyhouse' && displayedVariantState && (
            <VariantPocketTray
              color={flipped ? 'b' : 'w'}
              pocket={displayedVariantState.pockets[flipped ? 'b' : 'w']}
              selectedPiece={null}
              interactive={false}
              onSelectPiece={() => undefined}
            />
          )}

          {/* Transport Navigation Deck */}
          <div className="lr-bevel-card flex flex-wrap items-center justify-between gap-2 rounded-xl p-2.5">
            <div className="flex items-center gap-1 font-mono-tabular">
              <button
                type="button"
                aria-label="First move (Home)"
                onClick={() => {
                  setActiveBranchId(null);
                  setSelectedPly(0);
                }}
                className="lr-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Previous move (Left arrow)"
                onClick={() => {
                  setActiveBranchId(null);
                  setSelectedPly((p) => Math.max(0, p - 1));
                }}
                className="lr-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[60px] whitespace-nowrap text-center text-xs font-semibold text-[var(--color-ivory)]">
                {activeBranch ? 'Sideline' : `${selectedPly} / ${activeTarget ? activeTarget.moves.length : 0}`}
              </span>
              <button
                type="button"
                aria-label="Next move (Right arrow)"
                onClick={() => {
                  setActiveBranchId(null);
                  setSelectedPly((p) =>
                    activeTarget ? Math.min(activeTarget.moves.length, p + 1) : 0
                  );
                }}
                className="lr-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Last move (End)"
                onClick={() => {
                  setActiveBranchId(null);
                  setSelectedPly(activeTarget ? activeTarget.moves.length : 0);
                }}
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
                disabled={isFogOngoing}
                title={isFogOngoing ? 'Available after Fog of War match ends' : undefined}
                onClick={() =>
                  onPlayFromFen(
                    isVariantTarget
                      ? {
                          fen: currentFen,
                          variantId: activeVariantId,
                          chess960Index: activeTarget?.initialVariantState?.chess960Index,
                        }
                      : currentFen
                  )
                }
                className="lr-press inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                Play from here
              </button>
              {onSaveToStudy && (
                <button
                  type="button"
                  onClick={() => {
                    const movesSlice = activeTarget?.moves.slice(0, selectedPly) ?? [];
                    const pgnPairs: string[] = [];
                    for (let i = 0; i < movesSlice.length; i += 2) {
                      const num = Math.floor(i / 2) + 1;
                      const wMove = movesSlice[i];
                      const bMove = movesSlice[i + 1];
                      const wSan =
                        wMove && isFogOngoing && fogVisibleSquares
                          ? redactFogMoveSanForViewer(wMove, 'w', fogViewerColor, fogVisibleSquares)
                          : wMove?.san ?? '';
                      const bSan =
                        bMove && isFogOngoing && fogVisibleSquares
                          ? redactFogMoveSanForViewer(bMove, 'b', fogViewerColor, fogVisibleSquares)
                          : bMove?.san ?? '';
                      pgnPairs.push(bSan ? `${num}. ${wSan} ${bSan}` : `${num}. ${wSan}`);
                    }
                    const evalText = currentAnnotation
                      ? currentAnnotation.evalAfterWhiteMate !== null
                        ? `Eval #${currentAnnotation.evalAfterWhiteMate}`
                        : `Eval ${(currentAnnotation.evalAfterWhiteCp / 100 >= 0 ? '+' : '')}${(
                            currentAnnotation.evalAfterWhiteCp / 100
                          ).toFixed(2)}`
                      : '';
                    const tierText = currentAnnotation ? `(${currentAnnotation.tier})` : '';
                    const noteLines = [
                      [evalText, tierText].filter(Boolean).join(' '),
                      moveExplanation?.summary ?? '',
                      isFogOngoing && pgnPairs.length > 0
                        ? `Visible moves: ${pgnPairs.join(' ')}`
                        : '',
                    ].filter(Boolean);
                    onSaveToStudy({
                      title: activeTarget
                        ? `${activeTarget.title} move ${selectedPly}`
                        : 'Saved position',
                      fen: isFogOngoing
                        ? safeDisplayFen
                        : activeTarget?.initialFen ?? safeDisplayFen,
                      pgn: isFogOngoing ? '' : pgnPairs.join(' '),
                      notes: noteLines.join('\n'),
                      tags: [
                        'review',
                        ...(isVariantTarget ? ['variant', activeVariantId] : []),
                        ...(currentAnnotation ? [currentAnnotation.tier.toLowerCase()] : []),
                      ],
                      linkedGameId: customReviewTarget ? undefined : activeTarget?.id,
                      ...(isVariantTarget ? { variantId: activeVariantId } : {}),
                      ...(isVariantTarget && !isFogOngoing
                        ? {
                            variantState:
                              activeTarget?.initialVariantState ??
                              createInitialVariantState(activeVariantId, {
                                fen: activeTarget?.initialFen ?? safeDisplayFen,
                              }),
                          }
                        : {}),
                    });
                  }}
                  className="lr-press inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-2.5 text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                  title="Bookmark position to a study"
                  aria-label="Save to study"
                >
                  <BookMarked className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Bookmark</span>
                </button>
              )}
              <button
                type="button"
                disabled={isFogOngoing}
                title={isFogOngoing ? 'Available after Fog of War match ends' : 'Export position as high-res PNG'}
                onClick={handleExportPng}
                className="lr-press inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-2.5 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)] disabled:opacity-40"
                aria-label="Export position image"
              >
                <Camera className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
            </div>
          </div>

          {/* Sideline Variation Explorer bar */}
          {(branches.length > 0 || activeTarget) && (
            <div className="lr-bevel-card flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-[var(--color-brass-text)]" />
                {branches.length === 0 ? (
                  <span className="text-[var(--color-ivory-muted)]">
                    {isVariantTarget
                      ? 'Use the controls above to step through this variant game or export its PGN.'
                      : 'Move any piece on the board to try a sideline without changing the main game.'}
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveBranchId(null)}
                      className={`lr-press rounded px-2 py-1 text-[11px] font-semibold ${
                        !activeBranch
                          ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                          : 'border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                      }`}
                    >
                      Main line
                    </button>
                    {branches.map((br) => {
                      const active = br.id === activeBranch?.id;
                      return (
                        <div key={br.id} className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => setActiveBranchId(br.id)}
                            className={`lr-press rounded-l px-2 py-1 font-mono-tabular text-[11px] font-semibold ${
                              active
                                ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                                : 'border border-[var(--color-parlor-border)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]'
                            }`}
                          >
                            {br.label} ({br.moves.length})
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove variation ${br.label}`}
                            onClick={() => {
                              setBranches((prev) => prev.filter((item) => item.id !== br.id));
                              if (activeBranchId === br.id) setActiveBranchId(null);
                            }}
                            className="rounded-r border border-[var(--color-parlor-border)] px-1.5 py-1 text-[var(--color-ivory-subtle)] hover:text-[var(--color-crimson-accent)]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>

              {activeTarget && (
                <button
                  type="button"
                  disabled={isFogOngoing}
                  title={isFogOngoing ? 'Available after Fog of War match ends' : undefined}
                  onClick={handleExportVariationPgn}
                  className="lr-press inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40"
                >
                  <Download className="h-3 w-3" />
                  Export PGN
                </button>
              )}
            </div>
          )}

          {/* Interactive Evaluation Advantage Graph */}
          {activeTarget?.review && activeTarget.review.plies.length > 0 && (
            <div className="lr-bevel-card flex flex-col gap-2 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--color-ivory)]">Evaluation graph</span>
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
                      <stop offset="0%" stopColor="var(--color-brass)" stopOpacity="0.45" />
                      <stop offset="50%" stopColor="transparent" />
                      <stop offset="100%" stopColor="var(--color-emerald-accent)" stopOpacity="0.35" />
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
                      aria-label={`Jump to move ${idx + 1}`}
                      onClick={() => {
                        setActiveBranchId(null);
                        setSelectedPly(idx + 1);
                      }}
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
                    Suggested move: {quickEval.bestUci}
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
                  disabled={!activeTarget || isVariantTarget || activeTarget.moves.length === 0}
                  onClick={handleRunReview}
                  title={isVariantTarget ? 'Standard engine evaluation is unavailable for variants' : undefined}
                  className="lr-press inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--color-brass)] px-3.5 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)] disabled:opacity-40"
                >
                  <Cpu className="h-4 w-4" />
                  {activeTarget?.review ? 'Review again' : 'Review game'}
                </button>
              )}
            </div>

            {isVariantTarget && (
              <p
                data-testid="variant-review-notice"
                className="rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 py-2 text-xs text-[var(--color-ivory-muted)]"
              >
                Standard engine evaluation is unavailable for {variantCfg.name}. Step through the moves to inspect positions, checks, blasts, and pockets.
              </p>
            )}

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
                        title={`Jump to next ${tier} move`}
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
                    Move {currentAnnotation.plyIndex + 1}: {currentAnnotation.san}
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
                    Best move: <span className="text-[var(--color-brass-text)]">{currentAnnotation.bestMoveUci}</span>
                  </p>
                )}
              </div>
            )}
            {moveExplanation && (
              <div
                className="flex flex-col gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3 text-xs"
                data-testid="move-explanation-card"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--color-ivory)]">
                    Why {moveExplanation.san}?
                  </span>
                  {moveExplanation.labels.length > 0 && (
                    <span className="text-[11px] font-medium text-[var(--color-brass-text)]">
                      {moveExplanation.labels.slice(0, 3).join(' · ')}
                    </span>
                  )}
                </div>
                <p className="leading-relaxed text-[var(--color-ivory-muted)]">
                  {moveExplanation.summary}
                </p>
              </div>
            )}
          </div>

          {/* Personal Opening Explorer */}
          <div className="lr-bevel-card flex flex-col gap-2.5 rounded-xl p-4" data-testid="opening-explorer-card">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--color-ivory)]">
                Your opening explorer
              </h3>
              <span className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
                {explorerPos ? `${explorerPos.totalGames} ${explorerPos.totalGames === 1 ? 'game' : 'games'}` : '0 games'}
              </span>
            </div>

            {!explorerPos || explorerPos.moves.length === 0 ? (
              <p className="text-xs text-[var(--color-ivory-subtle)]">
                No saved games reach this exact position yet.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {explorerPos.moves.slice(0, 5).map((stat) => {
                  const wPct = Math.round((stat.whiteWins / stat.games) * 100);
                  const dPct = Math.round((stat.draws / stat.games) * 100);
                  const bPct = Math.max(0, 100 - wPct - dPct);
                  return (
                    <button
                      key={stat.uci}
                      type="button"
                      onClick={() =>
                        handleBoardExploreMove(
                          stat.uci.slice(0, 2) as Square,
                          stat.uci.slice(2, 4) as Square,
                          stat.uci[4] as PieceSymbol | undefined
                        )
                      }
                      className="flex items-center gap-2 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 py-2 text-left text-xs hover:border-[var(--color-brass)]"
                    >
                      <span className="font-mono-tabular w-12 font-semibold text-[var(--color-ivory)]">
                        {stat.san}
                      </span>
                      <span className="font-mono-tabular w-10 text-[11px] text-[var(--color-ivory-subtle)]">
                        {stat.games}g
                      </span>
                      <div
                        className="flex h-2.5 flex-1 overflow-hidden rounded-sm border border-[var(--color-parlor-border)]"
                        aria-label={`White ${wPct}%, Draw ${dPct}%, Black ${bPct}%`}
                      >
                        <div className="bg-[#EFE7D5]" style={{ width: `${wPct}%` }} />
                        <div className="bg-[#7F766B]" style={{ width: `${dPct}%` }} />
                        <div className="bg-[#2B2520]" style={{ width: `${bPct}%` }} />
                      </div>
                      <span className="font-mono-tabular w-9 text-right text-[11px] text-[var(--color-ivory-muted)]">
                        {wPct}%
                      </span>
                    </button>
                  );
                })}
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
                      onClick={() => {
                        setActiveBranchId(null);
                        setSelectedPly(i + 1);
                      }}
                      className={`flex min-h-[34px] w-full items-center justify-between rounded px-2.5 font-mono-tabular text-xs ${
                        active
                          ? 'bg-[var(--color-brass)] font-bold text-[var(--color-brass-ink)]'
                          : 'text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)]'
                      }`}
                    >
                      <span>
                        {i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : `${Math.floor(i / 2) + 1}... `}
                        {isFogOngoing && fogVisibleSquares
                          ? redactFogMoveSanForViewer(
                              mv,
                              i % 2 === 0 ? 'w' : 'b',
                              fogViewerColor,
                              fogVisibleSquares
                            )
                          : mv.san}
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
                Analyze PGN
              </button>
            </div>
          </details>
        </aside>
      </div>
    </div>
  );
}
