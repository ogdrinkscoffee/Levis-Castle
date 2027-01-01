import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { BookOpen, Crown, Eye, Flame, Lock, Puzzle, RotateCcw, Upload } from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import { SlidingTabs } from '../components/ParlorMotion';
import { soundEngine } from '../adapters/sound';
import {
  defaultSm2Card,
  effectiveStreak,
  localEpochDay,
  parseOpeningPackFile,
  parsePuzzlePackFile,
  recordStreakDay,
  sm2Next,
  updateGlicko2,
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
  onNotify: (msg: string) => void;
}

export function TrainingScreen({
  puzzleState,
  openingState,
  visionBest,
  lowBatteryMode = false,
  boardPalette = 'walnut',
  onUpdatePuzzles,
  onUpdateOpenings,
  onUpdateVisionBest,
  onNotify,
}: TrainingScreenProps) {
  const [tab, setTab] = useState<'puzzles' | 'openings' | 'endgames' | 'vision'>('puzzles');
  const [importError, setImportError] = useState<string | null>(null);
  const [puzzlePaste, setPuzzlePaste] = useState('');
  const [openingPaste, setOpeningPaste] = useState('');

  // Puzzle session
  const [puzzleIndex, setPuzzleIndex] = useState(0);
  const [puzzlePly, setPuzzlePly] = useState(0);
  const [puzzleFeedback, setPuzzleFeedback] = useState<'idle' | 'correct' | 'wrong' | 'solved'>('idle');
  const [ratedThisPuzzle, setRatedThisPuzzle] = useState(false);

  // Opening session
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
  const [visionPrompt, setVisionPrompt] = useState(() => generateVisionPrompt('find_square'));
  const [visionStreak, setVisionStreak] = useState(0);
  const [visionScore, setVisionScore] = useState(0);
  const [visionAttempts, setVisionAttempts] = useState(0);
  const [visionFeedback, setVisionFeedback] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current !== null) window.clearTimeout(replyTimerRef.current);
    };
  }, []);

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
    } else {
      soundEngine.playError();
      setVisionStreak(0);
    }
  };

  const today = localEpochDay();
  const activeStreak = effectiveStreak(puzzleState.streak, today);

  const currentPuzzle = puzzleState.puzzles[puzzleIndex] ?? null;
  const currentOpening = openingState.lines[openingIndex] ?? null;

  const currentPuzzleFen = useMemo(() => {
    if (!currentPuzzle) return new Chess().fen();
    try {
      const c = new Chess(currentPuzzle.fen);
      for (let i = 0; i < puzzlePly && i < currentPuzzle.movesUci.length; i += 1) {
        const uci = currentPuzzle.movesUci[i];
        c.move({
          from: uci.slice(0, 2) as Square,
          to: uci.slice(2, 4) as Square,
          promotion: (uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        });
      }
      return c.fen();
    } catch (err) {
      console.warn('[TrainingScreen] Failed to replay puzzle position:', err);
      return currentPuzzle.fen;
    }
  }, [currentPuzzle, puzzlePly]);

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

  const handleImportPuzzles = (raw: string, sourceName: string) => {
    setImportError(null);
    const res = parsePuzzlePackFile(raw, sourceName);
    if (res.error) {
      setImportError(res.error);
      return;
    }
    const existingIds = new Set(puzzleState.puzzles.map((p) => p.id));
    const uniqueNew = res.items.filter((p) => !existingIds.has(p.id));
    const nextPuzzles = [...puzzleState.puzzles, ...uniqueNew];
    onUpdatePuzzles({ ...puzzleState, puzzles: nextPuzzles });
    setPuzzlePaste('');
    setPuzzleIndex(0);
    setPuzzlePly(0);
    setPuzzleFeedback('idle');
    setRatedThisPuzzle(false);
    onNotify(`Imported ${res.items.length} puzzles`);
  };

  const handleImportOpenings = (raw: string, sourceName: string) => {
    setImportError(null);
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
    onNotify(`Imported ${res.items.length} opening lines`);
  };

  const handlePuzzleMove = (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
    if (!currentPuzzle || puzzleFeedback === 'solved') return false;
    const expectedUci = currentPuzzle.movesUci[puzzlePly];
    const playedUci = `${from}${to}${promotion ?? ''}`;
    if (playedUci !== expectedUci) {
      setPuzzleFeedback('wrong');
      soundEngine.playPuzzleFailed();
      if (!ratedThisPuzzle) {
        setRatedThisPuzzle(true);
        const nextRating = updateGlicko2(puzzleState.rating, [
          { opponent: { rating: currentPuzzle.rating, rd: currentPuzzle.rd, volatility: 0.06 }, score: 0 },
        ]);
        onUpdatePuzzles({
          ...puzzleState,
          rating: nextRating,
          failedIds: Array.from(new Set([...puzzleState.failedIds, currentPuzzle.id])),
        });
      }
      return false;
    }

    let nextPly = puzzlePly + 1;
    // Automatically advance opponent reply if another move follows
    if (nextPly < currentPuzzle.movesUci.length - 1) {
      nextPly += 1;
    }
    if (nextPly >= currentPuzzle.movesUci.length) {
      setPuzzlePly(currentPuzzle.movesUci.length);
      setPuzzleFeedback('solved');
      soundEngine.playPuzzleSolved();
      if (!ratedThisPuzzle) {
        setRatedThisPuzzle(true);
        const nextRating = updateGlicko2(puzzleState.rating, [
          { opponent: { rating: currentPuzzle.rating, rd: currentPuzzle.rd, volatility: 0.06 }, score: 1 },
        ]);
        const nextStreak = recordStreakDay(puzzleState.streak, today);
        onUpdatePuzzles({
          ...puzzleState,
          rating: nextRating,
          streak: nextStreak,
          solvedIds: Array.from(new Set([...puzzleState.solvedIds, currentPuzzle.id])),
        });
      }
      onNotify('Puzzle solved');
      return true;
    }

    setPuzzlePly(nextPly);
    setPuzzleFeedback('correct');
    soundEngine.playMove();
    return true;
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
    if (file.size > 5 * 1024 * 1024) {
      setImportError('This file is too large (max 5 MB).');
      return;
    }
    try {
      const text = await file.text();
      if (kind === 'puzzles') handleImportPuzzles(text, file.name);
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
            Practice tactics and build your opening repertoire.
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

      {importError && (
        <div
          role="alert"
          className="lr-bevel-card rounded-lg border border-[var(--color-crimson-accent)]/60 p-3 text-xs text-[var(--color-crimson-accent)]"
        >
          {importError}
        </div>
      )}

      {tab === 'puzzles' ? (
        <div className="flex flex-col gap-5">
          {/* Glicko-2 and Streak Metric Strip */}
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
              <p className="text-xs text-[var(--color-ivory-subtle)]">Solved count</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--color-ivory)]">
                {puzzleState.solvedIds.length}
              </p>
            </div>
          </div>

          {!currentPuzzle ? (
            <section className="lr-bevel-card flex flex-col gap-4 rounded-xl p-5">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-brass-text)]" />
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
                    No puzzles loaded yet
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                    Upload a JSON puzzle file or paste puzzles below to start practicing tactics.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="lr-press inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]">
                  <Upload className="h-3.5 w-3.5" />
                  Import .json puzzle file
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => handleFileChange(e, 'puzzles')}
                    className="sr-only"
                  />
                </label>
              </div>

              <textarea
                rows={3}
                value={puzzlePaste}
                onChange={(e) => setPuzzlePaste(e.target.value)}
                placeholder="Paste puzzle JSON here"
                className="font-mono-tabular w-full rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
              />
              {puzzlePaste.trim() && (
                <div>
                  <button
                    type="button"
                    onClick={() => handleImportPuzzles(puzzlePaste, 'pasted-json')}
                    className="lr-press rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                  >
                    Load puzzles
                  </button>
                </div>
              )}
            </section>
          ) : (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="min-w-0 lg:col-span-7">
                <div className="mx-auto max-w-[560px]">
                  <ChessBoard
                    fen={currentPuzzleFen}
                    orientation={currentPuzzle.fen.trim().split(/\s+/)[1] === 'b' ? 'black' : 'white'}
                    theme={boardPalette}
                    interactive={puzzleFeedback !== 'solved'}
                    onMove={(from, to, promo) => handlePuzzleMove(from, to, promo)}
                    label={`Rated puzzle ${currentPuzzle.id}`}
                  />
                </div>
              </div>

              <aside className="lr-bevel-card flex min-w-0 flex-col gap-3 rounded-xl p-4 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-xs font-semibold text-[var(--color-ivory-subtle)]">
                    Puzzle {puzzleIndex + 1} / {puzzleState.puzzles.length}
                  </span>
                  <span className="font-mono-tabular text-xs font-bold text-[var(--color-brass-text)]">
                    Target {currentPuzzle.rating} Elo
                  </span>
                </div>

                <p className="text-sm font-semibold text-[var(--color-ivory)]">
                  Find the best continuation for{' '}
                  {currentPuzzleFen.trim().split(/\s+/)[1] === 'b' ? 'Black' : 'White'}.
                </p>

                {puzzleFeedback === 'wrong' && (
                  <p className="text-xs font-medium text-[var(--color-crimson-accent)]">
                    Not the strongest move. Try another line on the board.
                  </p>
                )}
                {puzzleFeedback === 'correct' && (
                  <p className="text-xs font-medium text-[var(--color-emerald-accent)]">
                    Strong move — keep going to finish the tactic.
                  </p>
                )}
                {puzzleFeedback === 'solved' && (
                  <p className="text-xs font-semibold text-[var(--color-emerald-accent)]">
                    Solved cleanly. Rating and daily streak updated.
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPuzzleIndex((i) => (i + 1) % puzzleState.puzzles.length);
                      setPuzzlePly(0);
                      setPuzzleFeedback('idle');
                      setRatedThisPuzzle(false);
                    }}
                    className="lr-press min-h-[40px] rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
                  >
                    Next puzzle
                  </button>
                  <label className="lr-press inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]">
                    <Upload className="h-3.5 w-3.5" />
                    Import puzzles
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => handleFileChange(e, 'puzzles')}
                      className="sr-only"
                    />
                  </label>
                </div>
              </aside>
            </div>
          )}
        </div>
      ) : tab === 'openings' ? (
        /* Openings SM-2 Tab */
        <div className="flex flex-col gap-5">
          {!currentOpening ? (
            <section className="lr-bevel-card flex flex-col gap-4 rounded-xl p-5">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-brass-text)]" />
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
                    No opening repertoire imported
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                    Import your PGN repertoire or JSON opening lines below to practice moves with spaced repetition.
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
                    onChange={(e) => handleFileChange(e, 'openings')}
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
                    onChange={(e) => handleFileChange(e, 'openings')}
                    className="sr-only"
                  />
                </label>
              </aside>
            </div>
          )}
        </div>
      ) : tab === 'endgames' ? (
        /* Endgame Sparring Drill Lab */
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12" data-testid="endgames-tab">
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
      ) : (
        /* Board Vision Trainer */
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12" data-testid="vision-tab">
          <div className="mx-auto w-full max-w-[560px] min-w-0 lg:col-span-7">
            <ChessBoard
              fen="8/8/8/8/8/8/8/8 w - - 0 1"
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
