import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Crown,
  Database,
  Eye,
  Flame,
  Lock,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import { SlidingTabs } from '../components/ParlorMotion';
import { PuzzleBoardSession } from '../components/PuzzleBoardSession';
import type { BookmarkDraft } from '../components/BookmarkStudyModal';
import {
  bandForRating,
  clearPuzzleCatalog,
  fetchPuzzleBand,
  fetchPuzzleManifest,
  formatThemeLabel,
  getAllCachedPuzzles,
  getCatalogMeta,
  isEndgamePuzzleRecord,
  isOpeningPuzzleRecord,
  putPuzzlesBatch,
  saveCatalogMeta,
  type PuzzleManifest,
} from '../adapters/puzzleCatalogDb';
import { soundEngine } from '../adapters/sound';
import {
  defaultSm2Card,
  effectiveStreak,
  localEpochDay,
  parseOpeningPackFile,
  parsePuzzlePackFile,
  sm2Next,
  type ImportedPuzzle,
  type Sm2Quality,
} from '../core/reviewAndTraining';
import {
  ENDGAME_DRILLS,
  generateVisionPrompt,
  pickSimpleEndgameReply,
  type VisionMode,
} from '../core/trainingDrills';
import type {
  BoardPalette,
  OpeningStoreState,
  PuzzleStoreState,
  VisionBestScores,
} from '../core/storage';

export interface TrainingScreenProps {
  puzzleState: PuzzleStoreState;
  openingState: OpeningStoreState;
  visionBest: VisionBestScores;
  lowBatteryMode?: boolean;
  boardPalette?: BoardPalette;
  onUpdatePuzzles: (next: PuzzleStoreState) => void;
  onUpdateOpenings: (next: OpeningStoreState) => void;
  onUpdateVisionBest: (next: VisionBestScores) => void;
  onSaveToStudy?: (draft: BookmarkDraft) => void;
  onNotify: (msg: string) => void;
}

type StatusFilter = 'unsolved' | 'all' | 'missed';

export function TrainingScreen({
  puzzleState,
  openingState,
  visionBest,
  lowBatteryMode = false,
  boardPalette = 'walnut',
  onUpdatePuzzles,
  onUpdateOpenings,
  onUpdateVisionBest,
  onSaveToStudy,
  onNotify,
}: TrainingScreenProps) {
  const [tab, setTab] = useState<'puzzles' | 'openings' | 'endgames' | 'vision'>('puzzles');
  const [importError, setImportError] = useState<string | null>(null);
  const [importDiagnostics, setImportDiagnostics] = useState<string[]>([]);
  const [puzzlePaste, setPuzzlePaste] = useState('');
  const [openingPaste, setOpeningPaste] = useState('');
  const [datasetDrawerOpen, setDatasetDrawerOpen] = useState(false);

  // IndexedDB-backed puzzle catalog (keeps localStorage lean)
  const [manifest, setManifest] = useState<PuzzleManifest | null>(null);
  const [loadedBandIds, setLoadedBandIds] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<ImportedPuzzle[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [bundleBusy, setBundleBusy] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [datasetMode, setDatasetMode] = useState<'bundled' | 'custom' | 'mixed'>('bundled');

  // Filter state
  const [bandFilter, setBandFilter] = useState<string>('all');
  const [themeFilter, setThemeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('unsolved');

  // Active indices per slice
  const [puzzleIndex, setPuzzleIndex] = useState(0);
  const [openingMode, setOpeningMode] = useState<'puzzles' | 'repertoire'>(
    openingState.lines.length > 0 ? 'repertoire' : 'puzzles'
  );
  const [openingPuzzleIndex, setOpeningPuzzleIndex] = useState(0);
  const [endgameMode, setEndgameMode] = useState<'drills' | 'puzzles'>('drills');
  const [endgamePuzzleIndex, setEndgamePuzzleIndex] = useState(0);

  // Opening SM-2 session
  const [openingIndex, setOpeningIndex] = useState(0);
  const [openingPly, setOpeningPly] = useState(0);
  const [openingStatus, setOpeningStatus] = useState<'prompt' | 'wrong' | 'completed'>('prompt');

  // Endgame sparring session
  const [drillId, setDrillId] = useState<string>(ENDGAME_DRILLS[0].id);
  const activeDrill = useMemo(
    () => ENDGAME_DRILLS.find((d) => d.id === drillId) ?? ENDGAME_DRILLS[0],
    [drillId]
  );
  const [drillFen, setDrillFen] = useState<string>(activeDrill.fen);
  const [drillLastMove, setDrillLastMove] = useState<string | null>(null);
  const [drillHintVisible, setDrillHintVisible] = useState(false);
  const [drillStatus, setDrillStatus] = useState<'playing' | 'won' | 'draw' | 'lost'>('playing');
  const replyTimerRef = useRef<number | null>(null);

  // Board Vision session
  const [visionMode, setVisionMode] = useState<VisionMode>('find_square');
  const [visionUseRealPosition, setVisionUseRealPosition] = useState(false);
  const [visionPrompt, setVisionPrompt] = useState(() => generateVisionPrompt('find_square'));
  const [visionPositionIdx, setVisionPositionIdx] = useState(0);
  const [visionStreak, setVisionStreak] = useState(0);
  const [visionScore, setVisionScore] = useState(0);
  const [visionAttempts, setVisionAttempts] = useState(0);
  const [visionFeedback, setVisionFeedback] = useState<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (replyTimerRef.current !== null) window.clearTimeout(replyTimerRef.current);
    };
  }, []);

  const mergeIntoCatalog = useCallback((existing: ImportedPuzzle[], incoming: ImportedPuzzle[]) => {
    const byId = new Map<string, ImportedPuzzle>();
    for (const p of existing) byId.set(p.id, p);
    for (const p of incoming) byId.set(p.id, p);
    return Array.from(byId.values());
  }, []);

  // Load all remaining bundled shards into IndexedDB
  const loadFullBundledDataset = useCallback(
    async (knownManifest?: PuzzleManifest | null, replaceExisting = false, signal?: AbortSignal) => {
      setBundleBusy(true);
      setCatalogError(null);
      try {
        const activeManifest = knownManifest ?? (await fetchPuzzleManifest('/puzzles/index.json', signal));
        if (!mountedRef.current) return;
        setManifest(activeManifest);

        if (replaceExisting) {
          await clearPuzzleCatalog();
        }

        const existing = replaceExisting ? [] : await getAllCachedPuzzles();
        const prevLoaded = replaceExisting ? [] : loadedBandIds;
        let combined = existing;
        const nextLoaded = new Set<string>(prevLoaded);

        for (const band of activeManifest.bands) {
          if (signal?.aborted || !mountedRef.current) return;
          if (!replaceExisting && nextLoaded.has(band.id)) continue;
          const items = await fetchPuzzleBand(band, signal);
          await putPuzzlesBatch(items);
          combined = mergeIntoCatalog(combined, items);
          nextLoaded.add(band.id);
        }

        const finalLoaded = Array.from(nextLoaded);
        const nextMode: 'bundled' | 'custom' | 'mixed' = replaceExisting
          ? 'bundled'
          : datasetMode === 'custom'
          ? 'mixed'
          : datasetMode;

        await saveCatalogMeta({
          manifest: activeManifest,
          loadedBandIds: finalLoaded,
          datasetMode: nextMode,
          updatedAt: Date.now(),
        });

        if (!mountedRef.current) return;
        setCatalog(combined);
        setLoadedBandIds(finalLoaded);
        setDatasetMode(nextMode);
        setPuzzleIndex(0);
        setOpeningPuzzleIndex(0);
        setEndgamePuzzleIndex(0);
        onNotify(
          replaceExisting
            ? `Dataset reset to ${combined.length} Lichess CC0 puzzles`
            : `Loaded ${combined.length} rated puzzles`
        );
      } catch (err) {
        if (signal?.aborted || !mountedRef.current) return;
        const msg = err instanceof Error ? err.message : 'Could not load the bundled puzzle dataset.';
        setCatalogError(msg);
      } finally {
        if (mountedRef.current) {
          setBundleBusy(false);
          setCatalogLoading(false);
        }
      }
    },
    [datasetMode, loadedBandIds, mergeIntoCatalog, onNotify]
  );

  // Initial first-visit hydration: IndexedDB cache first, otherwise manifest + matching rating band
  // followed by non-blocking background prefetch of remaining shards.
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function hydrate() {
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const [meta, cached] = await Promise.all([getCatalogMeta(), getAllCachedPuzzles()]);
        if (cancelled || !mountedRef.current) return;

        // Migrate any legacy inline puzzles stored in older workspaces into IndexedDB
        if (puzzleState.puzzles.length > 0) {
          await putPuzzlesBatch(puzzleState.puzzles);
          const merged = mergeIntoCatalog(cached, puzzleState.puzzles);
          onUpdatePuzzles({ ...puzzleState, puzzles: [] });
          if (merged.length > 0) {
            setCatalog(merged);
            setDatasetMode(meta?.datasetMode ?? 'mixed');
            setLoadedBandIds(meta?.loadedBandIds ?? []);
            if (meta?.manifest) setManifest(meta.manifest);
            setCatalogLoading(false);
            return;
          }
        }

        if (cached.length > 0) {
          setCatalog(cached);
          setLoadedBandIds(meta?.loadedBandIds ?? []);
          setDatasetMode(meta?.datasetMode ?? 'bundled');
          if (meta?.manifest) {
            setManifest(meta.manifest);
          } else {
            fetchPuzzleManifest('/puzzles/index.json', controller.signal)
              .then((m) => {
                if (!cancelled && mountedRef.current) setManifest(m);
              })
              .catch(() => {});
          }
          setCatalogLoading(false);
          return;
        }

        // Fresh install: load manifest + matching rating band immediately for instant play
        const freshManifest = await fetchPuzzleManifest('/puzzles/index.json', controller.signal);
        if (cancelled || !mountedRef.current) return;
        setManifest(freshManifest);

        const initialBand = bandForRating(freshManifest.bands, puzzleState.rating.rating);
        if (!initialBand) {
          throw new Error('No rating bands available in puzzle manifest.');
        }
        const firstItems = await fetchPuzzleBand(initialBand, controller.signal);
        await putPuzzlesBatch(firstItems);
        await saveCatalogMeta({
          manifest: freshManifest,
          loadedBandIds: [initialBand.id],
          datasetMode: 'bundled',
          updatedAt: Date.now(),
        });
        if (cancelled || !mountedRef.current) return;

        setCatalog(firstItems);
        setLoadedBandIds([initialBand.id]);
        setDatasetMode('bundled');
        setCatalogLoading(false);

        // Gently fetch the remaining shards in the background so all filters & sub-tabs fill in
        const rest = freshManifest.bands.filter((b) => b.id !== initialBand.id);
        let running = firstItems;
        const doneIds = new Set<string>([initialBand.id]);
        for (const band of rest) {
          if (cancelled || controller.signal.aborted || !mountedRef.current) return;
          try {
            const items = await fetchPuzzleBand(band, controller.signal);
            await putPuzzlesBatch(items);
            running = mergeIntoCatalog(running, items);
            doneIds.add(band.id);
            await saveCatalogMeta({
              manifest: freshManifest,
              loadedBandIds: Array.from(doneIds),
              datasetMode: 'bundled',
              updatedAt: Date.now(),
            });
            if (!cancelled && mountedRef.current) {
              setCatalog(running);
              setLoadedBandIds(Array.from(doneIds));
            }
          } catch (bgErr) {
            if (!controller.signal.aborted) {
              console.warn(`[TrainingScreen] Background fetch for ${band.id} skipped:`, bgErr);
            }
          }
        }
      } catch (err) {
        if (cancelled || controller.signal.aborted || !mountedRef.current) return;
        setCatalogError(
          err instanceof Error ? err.message : 'Could not load the puzzle catalog.'
        );
        setCatalogLoading(false);
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // Intentionally run once on mount; manual refreshes call loadFullBundledDataset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ensure a selected band shard is fetched on demand if not yet cached
  const handleSelectBand = async (nextBandId: string) => {
    setBandFilter(nextBandId);
    setPuzzleIndex(0);
    if (nextBandId === 'all' || !manifest || loadedBandIds.includes(nextBandId)) return;
    const band = manifest.bands.find((b) => b.id === nextBandId);
    if (!band) return;
    setBundleBusy(true);
    setCatalogError(null);
    try {
      const items = await fetchPuzzleBand(band);
      await putPuzzlesBatch(items);
      const nextLoaded = Array.from(new Set([...loadedBandIds, band.id]));
      await saveCatalogMeta({
        manifest,
        loadedBandIds: nextLoaded,
        datasetMode,
        updatedAt: Date.now(),
      });
      setCatalog((prev) => mergeIntoCatalog(prev, items));
      setLoadedBandIds(nextLoaded);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : `Could not load ${band.label} puzzles.`);
    } finally {
      setBundleBusy(false);
    }
  };

  // Compute available themes from the active loaded catalog
  const themeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of catalog) {
      for (const t of p.themes) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 32)
      .map(([id, count]) => ({ id, count }));
  }, [catalog]);

  const solvedSet = useMemo(() => new Set(puzzleState.solvedIds), [puzzleState.solvedIds]);
  const failedSet = useMemo(() => new Set(puzzleState.failedIds), [puzzleState.failedIds]);

  const activeBandMeta = useMemo(
    () => (manifest?.bands.find((b) => b.id === bandFilter) ?? null),
    [manifest, bandFilter]
  );

  const filteredPuzzles = useMemo(() => {
    return catalog.filter((p) => {
      if (activeBandMeta) {
        if (p.rating < activeBandMeta.minRating || p.rating > activeBandMeta.maxRating) return false;
      }
      if (themeFilter !== 'all' && !p.themes.includes(themeFilter)) return false;
      if (statusFilter === 'unsolved' && solvedSet.has(p.id)) return false;
      if (statusFilter === 'missed' && !failedSet.has(p.id)) return false;
      return true;
    });
  }, [catalog, activeBandMeta, themeFilter, statusFilter, solvedSet, failedSet]);

  const openingPuzzles = useMemo(
    () => catalog.filter(isOpeningPuzzleRecord),
    [catalog]
  );

  const endgamePuzzles = useMemo(
    () => catalog.filter(isEndgamePuzzleRecord),
    [catalog]
  );

  const activeVisionFen = useMemo(() => {
    if (!visionUseRealPosition || catalog.length === 0) {
      return '8/8/8/8/8/8/8/8 w - - 0 1';
    }
    const p = catalog[visionPositionIdx % catalog.length];
    return p?.fen ?? '8/8/8/8/8/8/8/8 w - - 0 1';
  }, [visionUseRealPosition, catalog, visionPositionIdx]);

  const resetEndgameDrill = (id: string) => {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    const found = ENDGAME_DRILLS.find((d) => d.id === id) ?? ENDGAME_DRILLS[0];
    setDrillId(found.id);
    setDrillFen(found.fen);
    setDrillLastMove(null);
    setDrillHintVisible(false);
    setDrillStatus('playing');
  };

  const handleEndgameMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (drillStatus !== 'playing') return;
    let chess: Chess;
    try {
      chess = new Chess(drillFen);
    } catch (err) {
      console.warn('[TrainingScreen] Invalid drill FEN:', err);
      onNotify("This drill position couldn't be read. Try resetting the drill.");
      return;
    }
    let moved;
    try {
      moved = chess.move({ from, to, promotion });
    } catch {
      return;
    }
    if (!moved) return;
    setDrillFen(chess.fen());
    setDrillLastMove(`${from}${to}`);
    soundEngine.playMove();

    if (chess.isCheckmate()) {
      setDrillStatus('won');
      soundEngine.playPuzzleSolved();
      onNotify('Checkmate delivered');
      return;
    }
    if (chess.isDraw()) {
      setDrillStatus('draw');
      onNotify(activeDrill.goal === 'draw' ? 'Draw held' : 'Game ended in a draw');
      return;
    }

    const delayMs = lowBatteryMode ? 60 : 320;
    const postPlayerFen = chess.fen();
    replyTimerRef.current = window.setTimeout(() => {
      replyTimerRef.current = null;
      const reply = pickSimpleEndgameReply(postPlayerFen);
      if (!reply) return;
      try {
        const rChess = new Chess(postPlayerFen);
        const rm = rChess.move({
          from: reply.slice(0, 2) as Square,
          to: reply.slice(2, 4) as Square,
          promotion: reply[4] as PieceSymbol | undefined,
        });
        if (!rm) return;
        setDrillFen(rChess.fen());
        setDrillLastMove(`${rm.from}${rm.to}`);
        soundEngine.playMove();
        if (rChess.isCheckmate()) {
          setDrillStatus('lost');
        } else if (rChess.isDraw()) {
          setDrillStatus('draw');
        }
      } catch (err) {
        console.warn('[TrainingScreen] Endgame reply move failed:', err);
      }
    }, delayMs);
  };

  const handleVisionAnswer = (isCorrect: boolean, message: string) => {
    setVisionAttempts((a) => a + 1);
    setVisionFeedback(message);
    if (isCorrect) {
      soundEngine.playMove();
      const nextStreak = visionStreak + 1;
      setVisionStreak(nextStreak);
      setVisionScore((s) => s + 1);
      if (nextStreak > visionBest[visionMode]) {
        onUpdateVisionBest({ ...visionBest, [visionMode]: nextStreak });
      }
      setVisionPrompt(generateVisionPrompt(visionMode));
      if (visionUseRealPosition && catalog.length > 0) {
        setVisionPositionIdx((i) => (i + 1) % catalog.length);
      }
    } else {
      soundEngine.playError();
      setVisionStreak(0);
    }
  };

  const today = localEpochDay();
  const activeStreak = effectiveStreak(puzzleState.streak, today);

  const currentOpening = openingState.lines[openingIndex] ?? null;

  const currentOpeningFen = useMemo(() => {
    if (!currentOpening) return new Chess().fen();
    try {
      const c = new Chess(currentOpening.initialFen);
      for (let i = 0; i < openingPly && i < currentOpening.movesUci.length; i += 1) {
        const uci = currentOpening.movesUci[i];
        c.move({
          from: uci.slice(0, 2) as Square,
          to: uci.slice(2, 4) as Square,
          promotion: (uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        });
      }
      return c.fen();
    } catch (err) {
      console.warn('[TrainingScreen] Failed to replay opening line:', err);
      return currentOpening.initialFen;
    }
  }, [currentOpening, openingPly]);

  const handleImportPuzzles = async (raw: string, sourceName: string) => {
    setImportError(null);
    setImportDiagnostics([]);
    const res = parsePuzzlePackFile(raw, sourceName);
    if (res.error) {
      setImportError(res.error);
      setImportDiagnostics(res.errors);
      return;
    }
    try {
      await putPuzzlesBatch(res.items);
      const nextCatalog = mergeIntoCatalog(catalog, res.items);
      const nextMode: 'bundled' | 'custom' | 'mixed' = catalog.length === 0 ? 'custom' : 'mixed';
      await saveCatalogMeta({
        manifest,
        loadedBandIds,
        datasetMode: nextMode,
        updatedAt: Date.now(),
      });
      setCatalog(nextCatalog);
      setDatasetMode(nextMode);
      setPuzzlePaste('');
      setPuzzleIndex(0);
      setBandFilter('all');
      setThemeFilter('all');
      setStatusFilter('all');
      if (res.rejectedCount > 0) {
        setImportDiagnostics(res.errors);
      }
      onNotify(
        res.rejectedCount > 0
          ? `Imported ${res.items.length} puzzles (${res.rejectedCount} skipped)`
          : `Imported ${res.items.length} puzzles (${res.format.toUpperCase()})`
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Could not store imported puzzles.');
    }
  };

  const handleImportOpenings = (raw: string, sourceName: string) => {
    setImportError(null);
    setImportDiagnostics([]);
    const res = parseOpeningPackFile(raw, sourceName);
    if (res.error) {
      setImportError(res.error);
      return;
    }
    const existingIds = new Set(openingState.lines.map((l) => l.id));
    const uniqueNew = res.items.filter((l) => !existingIds.has(l.id));
    onUpdateOpenings({
      ...openingState,
      lines: [...openingState.lines, ...uniqueNew],
    });
    setOpeningPaste('');
    setOpeningIndex(0);
    setOpeningPly(0);
    setOpeningStatus('prompt');
    setOpeningMode('repertoire');
    onNotify(`Imported ${res.items.length} opening lines`);
  };

  const handleOpeningMove = (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
    if (!currentOpening || openingStatus === 'completed') return false;
    const expected = currentOpening.movesUci[openingPly];
    const played = `${from}${to}${promotion ?? ''}`;
    if (played !== expected) {
      setOpeningStatus('wrong');
      soundEngine.playError();
      return false;
    }
    const nextPly = openingPly + 1;
    setOpeningPly(nextPly);
    if (nextPly >= currentOpening.movesUci.length) {
      setOpeningStatus('completed');
      soundEngine.playPuzzleSolved();
    } else {
      setOpeningStatus('prompt');
      soundEngine.playMove();
    }
    return true;
  };

  const handleGradeOpening = (quality: Sm2Quality) => {
    if (!currentOpening) return;
    const existing = openingState.cards[currentOpening.id] ?? defaultSm2Card(today);
    const updated = sm2Next(existing, quality, today);
    onUpdateOpenings({
      ...openingState,
      cards: {
        ...openingState.cards,
        [currentOpening.id]: updated,
      },
    });
    const nextIdx = (openingIndex + 1) % openingState.lines.length;
    setOpeningIndex(nextIdx);
    setOpeningPly(0);
    setOpeningStatus('prompt');
    onNotify(`Next review in ${updated.intervalDays}d`);
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'puzzles' | 'openings'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const maxBytes = kind === 'puzzles' ? 25 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setImportError(`This file is too large (max ${kind === 'puzzles' ? '25' : '5'} MB).`);
      return;
    }
    try {
      const text = await file.text();
      if (kind === 'puzzles') await handleImportPuzzles(text, file.name);
      else handleImportOpenings(text, file.name);
    } catch (err) {
      console.warn('[TrainingScreen] Failed to read uploaded file:', err);
      setImportError('Could not read that file. Check file permissions and try again.');
    }
  };

  return (
    <div className="flex flex-col gap-5" data-testid="training-screen">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
            Puzzles and Opening Trainer
          </h1>
          <p className="text-sm text-[var(--color-ivory-muted)]">
            Practice rated CC0 Lichess tactics, openings, endgames, and board vision offline.
          </p>
        </div>

        <SlidingTabs<'puzzles' | 'openings' | 'endgames' | 'vision'>
          tabs={[
            { id: 'puzzles', label: 'Puzzles', icon: <Puzzle className="h-3.5 w-3.5" /> },
            { id: 'openings', label: 'Openings', icon: <BookOpen className="h-3.5 w-3.5" /> },
            { id: 'endgames', label: 'Endgames', icon: <Crown className="h-3.5 w-3.5" /> },
            { id: 'vision', label: 'Vision', icon: <Eye className="h-3.5 w-3.5" /> },
          ]}
          value={tab}
          onChange={setTab}
          className="w-full max-w-[440px]"
        />
      </div>

      {(importError || catalogError) && (
        <div
          role="alert"
          className="lr-bevel-card flex flex-col gap-1.5 rounded-lg border border-[var(--color-crimson-accent)]/60 p-3 text-xs text-[var(--color-crimson-accent)]"
        >
          <p className="font-semibold">{importError ?? catalogError}</p>
          {importDiagnostics.length > 0 && (
            <ul className="font-mono-tabular list-disc space-y-0.5 pl-4 text-[11px] text-[var(--color-ivory-muted)]">
              {importDiagnostics.slice(0, 6).map((line, i) => (
                <li key={`${i}-${line}`}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!importError && importDiagnostics.length > 0 && (
        <div
          role="status"
          className="lr-bevel-card flex flex-col gap-1 rounded-lg border border-[var(--color-brass)]/40 p-3 text-xs text-[var(--color-ivory)]"
        >
          <p className="font-semibold text-[var(--color-brass-text)]">
            Some entries were skipped during import:
          </p>
          <ul className="font-mono-tabular list-disc space-y-0.5 pl-4 text-[11px] text-[var(--color-ivory-muted)]">
            {importDiagnostics.slice(0, 6).map((line, i) => (
              <li key={`${i}-${line}`}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'puzzles' ? (
        <div className="flex flex-col gap-4">
          {/* Glicko-2, Streak & Dataset Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="lr-bevel-card rounded-xl p-3.5">
              <p className="text-xs text-[var(--color-ivory-subtle)]">Puzzle rating</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--color-ivory)]">
                {Math.round(puzzleState.rating.rating)}
              </p>
            </div>
            <div className="lr-bevel-card rounded-xl p-3.5">
              <p className="text-xs text-[var(--color-ivory-subtle)]">Rating certainty</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--color-ivory)]">
                ±{Math.round(puzzleState.rating.rd)}
              </p>
            </div>
            <div className="lr-bevel-card rounded-xl p-3.5">
              <p className="text-xs text-[var(--color-ivory-subtle)]">Daily streak</p>
              <p className="font-mono-tabular mt-1 inline-flex items-center gap-1.5 text-xl font-bold text-[var(--color-brass-text)]">
                <Flame className="h-4 w-4" />
                {activeStreak} {activeStreak === 1 ? 'day' : 'days'}
              </p>
            </div>
            <div className="lr-bevel-card rounded-xl p-3.5">
              <p className="text-xs text-[var(--color-ivory-subtle)]">Solved / Catalog</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--color-ivory)]">
                {puzzleState.solvedIds.length} / {catalog.length}
              </p>
            </div>
          </div>

          {/* Filter & Dataset Bar */}
          <div className="lr-bevel-card flex flex-wrap items-center gap-2.5 rounded-xl p-3">
            <label className="flex items-center gap-1.5 text-xs text-[var(--color-ivory-muted)]">
              <span>Rating</span>
              <select
                value={bandFilter}
                onChange={(e) => void handleSelectBand(e.target.value)}
                aria-label="Filter puzzles by rating band"
                className="font-mono-tabular rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
              >
                <option value="all">All bands ({catalog.length})</option>
                {(manifest?.bands ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label} ({b.count})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 text-xs text-[var(--color-ivory-muted)]">
              <span>Theme</span>
              <select
                value={themeFilter}
                onChange={(e) => {
                  setThemeFilter(e.target.value);
                  setPuzzleIndex(0);
                }}
                aria-label="Filter puzzles by theme"
                className="max-w-[190px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
              >
                <option value="all">All themes</option>
                {themeOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {formatThemeLabel(t.id)} ({t.count})
                  </option>
                ))}
              </select>
            </label>

            <div className="inline-flex rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-0.5" role="group" aria-label="Puzzle status filter">
              {(['unsolved', 'all', 'missed'] as StatusFilter[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setStatusFilter(s);
                    setPuzzleIndex(0);
                  }}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors ${
                    statusFilter === s
                      ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                      : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setDatasetDrawerOpen((v) => !v)}
              aria-expanded={datasetDrawerOpen}
              className="lr-press ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 py-1.5 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
            >
              <Database className="h-3.5 w-3.5 text-[var(--color-brass-text)]" />
              Import / Dataset
              {datasetDrawerOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* Collapsible Dataset & Multi-Format Importer Drawer */}
          {datasetDrawerOpen && (
            <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
                    Puzzle Dataset Manager
                  </h2>
                  <p className="text-xs text-[var(--color-ivory-muted)]">
                    Stored offline in IndexedDB ({catalog.length} puzzles · mode: {datasetMode}).
                    Source: Lichess Puzzle Database (CC0 1.0).
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={bundleBusy}
                    onClick={() => void loadFullBundledDataset(manifest, false)}
                    className="lr-keycap-primary-calm inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${bundleBusy ? 'animate-spin' : ''}`} />
                    Load 1,000 bundle
                  </button>
                  <button
                    type="button"
                    disabled={bundleBusy}
                    onClick={() => void loadFullBundledDataset(manifest, true)}
                    className="lr-keycap-secondary lr-keycap-danger-outline inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Reset dataset
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-parlor-border)] pt-3">
                <label className="lr-keycap-secondary inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg px-3.5 text-xs font-semibold">
                  <Upload className="h-3.5 w-3.5 text-[var(--color-brass-text)]" />
                  Import .json, .jsonl, or .csv file
                  <input
                    type="file"
                    accept=".json,.jsonl,.ndjson,.csv,application/json,text/csv,text/plain"
                    onChange={(e) => void handleFileChange(e, 'puzzles')}
                    className="sr-only"
                  />
                </label>
                <span className="text-[11px] text-[var(--color-ivory-subtle)]">
                  Accepts JSON array, {'{ "puzzles": [...] }'}, NDJSON/JSONL, or Lichess CSV (max 25 MB).
                </span>
              </div>

              <textarea
                rows={3}
                value={puzzlePaste}
                onChange={(e) => setPuzzlePaste(e.target.value)}
                placeholder="Paste puzzle JSON, { puzzles: [...] }, NDJSON lines, or Lichess CSV rows here"
                className="font-mono-tabular w-full rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
              />
              {puzzlePaste.trim() && (
                <div>
                  <button
                    type="button"
                    onClick={() => void handleImportPuzzles(puzzlePaste, 'pasted-pack')}
                    className="lr-keycap-secondary rounded-lg px-3.5 py-2 text-xs font-semibold"
                  >
                    Import pasted puzzles
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Active Puzzle Board */}
          {catalogLoading ? (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="mx-auto aspect-square w-full max-w-[560px] animate-pulse rounded-xl border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] lg:col-span-7" />
              <div className="h-[220px] animate-pulse rounded-xl border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] lg:col-span-5" />
            </div>
          ) : filteredPuzzles.length === 0 ? (
            <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-5">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-brass-text)]" />
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
                    {catalog.length === 0
                      ? 'Puzzle catalog is empty'
                      : 'No puzzles match your current filters'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                    {catalog.length === 0
                      ? 'Load the bundled 1,000 CC0 Lichess puzzle pack or import your own JSON/CSV dataset.'
                      : 'Clear your rating, theme, or status filter to keep solving.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {catalog.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBandFilter('all');
                      setThemeFilter('all');
                      setStatusFilter('all');
                      setPuzzleIndex(0);
                    }}
                    className="lr-press rounded-lg bg-[var(--color-brass)] px-4 py-2 text-xs font-semibold text-[var(--color-brass-ink)]"
                  >
                    Reset filters
                  </button>
                )}
                <button
                  type="button"
                  disabled={bundleBusy}
                  onClick={() => void loadFullBundledDataset(manifest, catalog.length === 0)}
                  className="lr-press rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-4 py-2 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                >
                  Load 1,000 bundle
                </button>
              </div>
            </section>
          ) : (
            <PuzzleBoardSession
              puzzles={filteredPuzzles}
              activeIndex={puzzleIndex}
              onChangeIndex={setPuzzleIndex}
              puzzleState={puzzleState}
              today={today}
              boardPalette={boardPalette}
              onUpdateProgress={onUpdatePuzzles}
              onBookmark={onSaveToStudy}
              onNotify={onNotify}
              labelPrefix="Rated puzzle"
            />
          )}
        </div>
      ) : tab === 'openings' ? (
        /* Openings Tab: Opening Puzzles (CC0 slice) + My Repertoire (SM-2) */
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOpeningMode('puzzles')}
              className={`lr-press rounded-lg px-3.5 py-2 text-xs font-semibold ${
                openingMode === 'puzzles'
                  ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                  : 'border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              Opening puzzles ({openingPuzzles.length})
            </button>
            <button
              type="button"
              onClick={() => setOpeningMode('repertoire')}
              className={`lr-press rounded-lg px-3.5 py-2 text-xs font-semibold ${
                openingMode === 'repertoire'
                  ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                  : 'border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              My repertoire ({openingState.lines.length})
            </button>
          </div>

          {openingMode === 'puzzles' ? (
            openingPuzzles.length === 0 ? (
              <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-5">
                <p className="text-sm font-semibold text-[var(--color-ivory)]">
                  {catalogLoading
                    ? 'Loading opening puzzles…'
                    : 'No opening-tagged puzzles are cached yet.'}
                </p>
                {!catalogLoading && (
                  <button
                    type="button"
                    disabled={bundleBusy}
                    onClick={() => void loadFullBundledDataset(manifest, false)}
                    className="lr-press self-start rounded-lg bg-[var(--color-brass)] px-4 py-2 text-xs font-semibold text-[var(--color-brass-ink)]"
                  >
                    Load 1,000 bundle
                  </button>
                )}
              </section>
            ) : (
              <PuzzleBoardSession
                puzzles={openingPuzzles}
                activeIndex={openingPuzzleIndex}
                onChangeIndex={setOpeningPuzzleIndex}
                puzzleState={puzzleState}
                today={today}
                boardPalette={boardPalette}
                onUpdateProgress={onUpdatePuzzles}
                onBookmark={onSaveToStudy}
                onNotify={onNotify}
                labelPrefix="Opening puzzle"
              />
            )
          ) : !currentOpening ? (
            <section className="lr-bevel-card flex flex-col gap-4 rounded-xl p-5">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-brass-text)]" />
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
                    No personal opening repertoire imported
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                    Import your PGN repertoire or JSON opening lines below for spaced repetition, or switch back to Opening puzzles to drill tactical traps immediately.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <label className="lr-press inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]">
                  <Upload className="h-3.5 w-3.5" />
                  Import .pgn or .json repertoire
                  <input
                    type="file"
                    accept=".pgn,.json,text/plain,application/json"
                    onChange={(e) => void handleFileChange(e, 'openings')}
                    className="sr-only"
                  />
                </label>
              </div>

              <textarea
                rows={3}
                value={openingPaste}
                onChange={(e) => setOpeningPaste(e.target.value)}
                placeholder='Paste PGN repertoire, e.g. [Event "Italian Game"] [ECO "C50"] 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *'
                className="font-mono-tabular w-full rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
              />
              {openingPaste.trim() && (
                <div>
                  <button
                    type="button"
                    onClick={() => handleImportOpenings(openingPaste, 'pasted-pgn')}
                    className="lr-press rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                  >
                    Load repertoire
                  </button>
                </div>
              )}
            </section>
          ) : (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-7">
                <div className="mx-auto max-w-[560px]">
                  <ChessBoard
                    fen={currentOpeningFen}
                    orientation="white"
                    theme={boardPalette}
                    interactive={openingStatus !== 'completed'}
                    onMove={(from, to, promo) => handleOpeningMove(from, to, promo)}
                    label={`Opening drill: ${currentOpening.name}`}
                  />
                </div>
              </div>

              <aside className="lr-bevel-card flex min-w-0 flex-col gap-3 rounded-xl p-4 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-xs font-bold text-[var(--color-brass-text)]">
                    {currentOpening.eco}
                  </span>
                  <span className="font-mono-tabular text-xs text-[var(--color-ivory-subtle)]">
                    Line {openingIndex + 1} / {openingState.lines.length}
                  </span>
                </div>

                <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
                  {currentOpening.name}
                </h2>
                <p className="font-mono-tabular text-xs text-[var(--color-ivory-muted)]">
                  Move {openingPly} / {currentOpening.movesSan.length}
                </p>

                {openingStatus === 'wrong' && (
                  <p className="text-xs text-[var(--color-crimson-accent)]">
                    Deviation from repertoire line. Try the mainline move on the board.
                  </p>
                )}

                {openingStatus === 'completed' && (
                  <div className="flex flex-col gap-2 border-t border-[var(--color-parlor-border)] pt-2.5">
                    <p className="text-xs font-semibold text-[var(--color-emerald-accent)]">
                      Line completed. Rate your recall:
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleGradeOpening(2)}
                        className="lr-press min-h-[38px] rounded-md border border-[var(--color-crimson-accent)]/50 bg-[var(--color-parlor-bg)] text-xs font-semibold text-[var(--color-crimson-accent)] hover:border-[var(--color-crimson-accent)]"
                      >
                        Again (1d)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGradeOpening(4)}
                        className="lr-press min-h-[38px] rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                      >
                        Good
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGradeOpening(5)}
                        className="lr-press min-h-[38px] rounded-md bg-[var(--color-brass)] text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
                      >
                        Easy
                      </button>
                    </div>
                  </div>
                )}

                <label className="lr-press mt-2 inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]">
                  <Upload className="h-3.5 w-3.5" />
                  Import more lines
                  <input
                    type="file"
                    accept=".pgn,.json,text/plain,application/json"
                    onChange={(e) => void handleFileChange(e, 'openings')}
                    className="sr-only"
                  />
                </label>
              </aside>
            </div>
          )}
        </div>
      ) : tab === 'endgames' ? (
        /* Endgame Tab: Classic Sparring Drills + Endgame Puzzles slice */
        <div className="flex flex-col gap-4" data-testid="endgames-tab">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEndgameMode('drills')}
              className={`lr-press rounded-lg px-3.5 py-2 text-xs font-semibold ${
                endgameMode === 'drills'
                  ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                  : 'border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              Classic drills ({ENDGAME_DRILLS.length})
            </button>
            <button
              type="button"
              onClick={() => setEndgameMode('puzzles')}
              className={`lr-press rounded-lg px-3.5 py-2 text-xs font-semibold ${
                endgameMode === 'puzzles'
                  ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                  : 'border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              Endgame puzzles ({endgamePuzzles.length})
            </button>
          </div>

          {endgameMode === 'puzzles' ? (
            endgamePuzzles.length === 0 ? (
              <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-5">
                <p className="text-sm font-semibold text-[var(--color-ivory)]">
                  {catalogLoading
                    ? 'Loading endgame puzzles…'
                    : 'No endgame-tagged puzzles are cached yet.'}
                </p>
                {!catalogLoading && (
                  <button
                    type="button"
                    disabled={bundleBusy}
                    onClick={() => void loadFullBundledDataset(manifest, false)}
                    className="lr-press self-start rounded-lg bg-[var(--color-brass)] px-4 py-2 text-xs font-semibold text-[var(--color-brass-ink)]"
                  >
                    Load 1,000 bundle
                  </button>
                )}
              </section>
            ) : (
              <PuzzleBoardSession
                puzzles={endgamePuzzles}
                activeIndex={endgamePuzzleIndex}
                onChangeIndex={setEndgamePuzzleIndex}
                puzzleState={puzzleState}
                today={today}
                boardPalette={boardPalette}
                onUpdateProgress={onUpdatePuzzles}
                onBookmark={onSaveToStudy}
                onNotify={onNotify}
                labelPrefix="Endgame puzzle"
              />
            )
          ) : (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="mx-auto w-full max-w-[560px] min-w-0 lg:col-span-7">
                <ChessBoard
                  fen={drillFen}
                  orientation={activeDrill.fen.trim().split(/\s+/)[1] === 'b' ? 'black' : 'white'}
                  theme={boardPalette}
                  interactive={drillStatus === 'playing'}
                  lastMoveUci={drillLastMove}
                  onMove={(from, to, promo) => handleEndgameMove(from, to, promo)}
                  label={`Endgame drill: ${activeDrill.title}`}
                />
              </div>

              <aside className="flex min-w-0 flex-col gap-4 lg:col-span-5">
                <div className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--color-brass-text)]">
                      {activeDrill.difficulty} · {activeDrill.goal === 'win' ? 'Goal: Win' : 'Goal: Draw'}
                    </span>
                    <button
                      type="button"
                      onClick={() => resetEndgameDrill(activeDrill.id)}
                      className="lr-press inline-flex items-center gap-1 rounded-lg border border-[var(--color-parlor-border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  </div>
                  <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
                    {activeDrill.title}
                  </h2>
                  <p className="text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                    {activeDrill.prompt}
                  </p>

                  {drillStatus === 'won' && (
                    <p className="text-xs font-semibold text-[var(--color-emerald-accent)]">
                      Drill converted with checkmate. Reset or pick another endgame below.
                    </p>
                  )}
                  {drillStatus === 'draw' && (
                    <p className="text-xs font-semibold text-[var(--color-brass-text)]">
                      {activeDrill.goal === 'draw'
                        ? 'Draw held successfully.'
                        : 'Drawn position reached. Try tightening the net next attempt.'}
                    </p>
                  )}
                  {drillStatus === 'lost' && (
                    <p className="text-xs font-semibold text-[var(--color-crimson-accent)]">
                      The defense broke through. Reset to try again.
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => setDrillHintVisible((v) => !v)}
                    className="lr-press self-start rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 py-1.5 text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                  >
                    {drillHintVisible ? 'Hide hint' : 'Show hint'}
                  </button>
                  {drillHintVisible && (
                    <p className="rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-2.5 text-xs leading-relaxed text-[var(--color-ivory)]">
                      {activeDrill.hint}
                    </p>
                  )}
                </div>

                <div className="lr-bevel-card flex flex-col gap-1.5 rounded-xl p-3">
                  <h3 className="px-1 text-xs font-semibold text-[var(--color-ivory)]">
                    Choose an endgame
                  </h3>
                  {ENDGAME_DRILLS.map((drill) => {
                    const selected = drill.id === activeDrill.id;
                    return (
                      <button
                        key={drill.id}
                        type="button"
                        onClick={() => resetEndgameDrill(drill.id)}
                        className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                          selected
                            ? 'bg-[var(--color-brass)] font-semibold text-[var(--color-brass-ink)]'
                            : 'text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)]'
                        }`}
                      >
                        <span className="truncate">{drill.title}</span>
                        <span
                          className={`shrink-0 text-[11px] ${
                            selected ? 'text-[var(--color-brass-ink)]/80' : 'text-[var(--color-ivory-subtle)]'
                          }`}
                        >
                          {drill.difficulty} · {drill.goal === 'win' ? 'Win' : 'Draw'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </aside>
            </div>
          )}
        </div>
      ) : (
        /* Board Vision Trainer (Empty board or Real Position from loaded CC0 dataset) */
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12" data-testid="vision-tab">
          <div className="mx-auto w-full max-w-[560px] min-w-0 lg:col-span-7">
            <ChessBoard
              fen={activeVisionFen}
              orientation="white"
              theme={boardPalette}
              showCoordinates={false}
              interactive={false}
              editorOnSquareClick={
                visionMode === 'find_square'
                  ? (sq) => {
                      const ok = sq === visionPrompt.targetSquare;
                      handleVisionAnswer(
                        ok,
                        ok
                          ? `Correct: ${sq}`
                          : `You clicked ${sq}. Find ${visionPrompt.targetSquare}.`
                      );
                    }
                  : undefined
              }
              label="Board vision trainer"
            />
          </div>

          <aside className="flex min-w-0 flex-col gap-4 lg:col-span-5">
            <div className="lr-bevel-card flex flex-col gap-4 rounded-xl p-5">
              <div className="flex items-center gap-2">
                {(['find_square', 'square_color'] as VisionMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setVisionMode(mode);
                      setVisionPrompt(generateVisionPrompt(mode));
                      setVisionFeedback(null);
                      setVisionStreak(0);
                    }}
                    className={`lr-press flex-1 rounded-lg px-3 py-2 text-xs font-semibold ${
                      visionMode === mode
                        ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                        : 'border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {mode === 'find_square' ? 'Find square' : 'Square color'}
                  </button>
                ))}
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 py-2 text-xs text-[var(--color-ivory)]">
                <span>Show real puzzle positions ({catalog.length})</span>
                <input
                  type="checkbox"
                  checked={visionUseRealPosition}
                  disabled={catalog.length === 0}
                  onChange={(e) => {
                    setVisionUseRealPosition(e.target.checked);
                    if (e.target.checked && catalog.length > 0) {
                      setVisionPositionIdx(Math.floor(Math.random() * catalog.length));
                    }
                  }}
                  className="h-4 w-4 accent-[var(--color-brass)]"
                />
              </label>

              <div className="flex flex-col items-center gap-1 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] py-6 text-center">
                <span className="text-xs text-[var(--color-ivory-subtle)]">
                  {visionMode === 'find_square' ? 'Click this square' : 'Is this square light or dark?'}
                </span>
                <span className="font-mono-tabular text-5xl font-bold tracking-tight text-[var(--color-ivory)]">
                  {visionPrompt.targetSquare}
                </span>
              </div>

              {visionMode === 'square_color' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const ok = visionPrompt.expectedColor === 'light';
                      handleVisionAnswer(
                        ok,
                        ok
                          ? `Correct: ${visionPrompt.targetSquare} is light`
                          : `${visionPrompt.targetSquare} is dark`
                      );
                    }}
                    className="lr-press min-h-[46px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[#EFE7D5] text-xs font-bold text-[#1D1611] hover:border-[var(--color-brass)]"
                  >
                    Light square
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ok = visionPrompt.expectedColor === 'dark';
                      handleVisionAnswer(
                        ok,
                        ok
                          ? `Correct: ${visionPrompt.targetSquare} is dark`
                          : `${visionPrompt.targetSquare} is light`
                      );
                    }}
                    className="lr-press min-h-[46px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[#2B2520] text-xs font-bold text-[#EFE7D5] hover:border-[var(--color-brass)]"
                  >
                    Dark square
                  </button>
                </div>
              )}

              {visionFeedback && (
                <p
                  className={`text-xs font-semibold ${
                    visionFeedback.startsWith('Correct')
                      ? 'text-[var(--color-emerald-accent)]'
                      : 'text-[var(--color-crimson-accent)]'
                  }`}
                >
                  {visionFeedback}
                </p>
              )}

              <div className="grid grid-cols-3 gap-2 border-t border-[var(--color-parlor-border)] pt-3 text-center">
                <div>
                  <p className="text-[11px] text-[var(--color-ivory-subtle)]">Score</p>
                  <p className="font-mono-tabular text-base font-bold text-[var(--color-ivory)]">
                    {visionScore}/{visionAttempts}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--color-ivory-subtle)]">Streak</p>
                  <p className="font-mono-tabular text-base font-bold text-[var(--color-brass-text)]">
                    {visionStreak}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--color-ivory-subtle)]">Best</p>
                  <p className="font-mono-tabular text-base font-bold text-[var(--color-ivory)]">
                    {visionBest[visionMode]}
                  </p>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
