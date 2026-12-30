import React, { useMemo, useState } from 'react';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { BookOpen, Flame, Lock, Puzzle, Upload } from 'lucide-react';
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
import type { BoardPalette, OpeningStoreState, PuzzleStoreState } from '../core/storage';

export interface TrainingScreenProps {
  puzzleState: PuzzleStoreState;
  openingState: OpeningStoreState;
  boardPalette?: BoardPalette;
  onUpdatePuzzles: (next: PuzzleStoreState) => void;
  onUpdateOpenings: (next: OpeningStoreState) => void;
  onNotify: (msg: string) => void;
}

export function TrainingScreen({
  puzzleState,
  openingState,
  boardPalette = 'walnut',
  onUpdatePuzzles,
  onUpdateOpenings,
  onNotify,
}: TrainingScreenProps) {
  const [tab, setTab] = useState<'puzzles' | 'openings'>('puzzles');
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

  const today = localEpochDay();
  const activeStreak = effectiveStreak(puzzleState.streak, today);

  const currentPuzzle = puzzleState.puzzles[puzzleIndex] ?? null;
  const currentOpening = openingState.lines[openingIndex] ?? null;

  const currentPuzzleFen = useMemo(() => {
    if (!currentPuzzle) return new Chess().fen();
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
  }, [currentPuzzle, puzzlePly]);

  const currentOpeningFen = useMemo(() => {
    if (!currentOpening) return new Chess().fen();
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
    const text = await file.text();
    if (kind === 'puzzles') handleImportPuzzles(text, file.name);
    else handleImportOpenings(text, file.name);
  };

  return (
    <div className="flex flex-col gap-5" data-testid="training-screen">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
            Puzzles and Opening Trainer
          </h1>
          <p className="text-sm text-[var(--color-ivory-muted)]">
            Train tactics with local Glicko-2 ratings or master your repertoire using SM-2 spaced repetition.
          </p>
        </div>

        <SlidingTabs<'puzzles' | 'openings'>
          tabs={[
            { id: 'puzzles', label: 'Rated Puzzles', icon: <Puzzle className="h-3.5 w-3.5" /> },
            { id: 'openings', label: 'Openings (SM-2)', icon: <BookOpen className="h-3.5 w-3.5" /> },
          ]}
          value={tab}
          onChange={setTab}
          className="w-[280px]"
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
              <p className="text-xs text-[var(--color-ivory-subtle)]">Glicko-2 rating</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--color-ivory)]">
                {Math.round(puzzleState.rating.rating)}
              </p>
            </div>
            <div className="lr-bevel-card rounded-xl p-3.5">
              <p className="text-xs text-[var(--color-ivory-subtle)]">Deviation (RD)</p>
              <p className="font-mono-tabular mt-1 text-xl font-bold text-[var(--color-ivory)]">
                ±{Math.round(puzzleState.rating.rd)}
              </p>
            </div>
            <div className="lr-bevel-card rounded-xl p-3.5">
              <p className="text-xs text-[var(--color-ivory-subtle)]">Daily streak</p>
              <p className="font-mono-tabular mt-1 inline-flex items-center gap-1.5 text-xl font-bold text-[var(--color-brass-text)]">
                <Flame className="h-4 w-4" />
                {activeStreak} d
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
                    No puzzle pack installed
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                    Levi&apos;s Castle does not generate fake puzzle moves. Import a verified local JSON puzzle pack
                    (array of <code className="font-mono-tabular text-[var(--color-brass-text)]">{`{ id, fen, moves, rating }`}</code>) to start rated tactical training.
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
                placeholder='Paste JSON puzzle array, e.g. [{"id":"p1","fen":"r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5","moves":["c4f7","e8f7"],"rating":1400}]'
                className="font-mono-tabular w-full rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
              />
              {puzzlePaste.trim() && (
                <div>
                  <button
                    type="button"
                    onClick={() => handleImportPuzzles(puzzlePaste, 'pasted-json')}
                    className="lr-press rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                  >
                    Validate and load puzzles
                  </button>
                </div>
              )}
            </section>
          ) : (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <div className="mx-auto max-w-[560px]">
                  <ChessBoard
                    fen={currentPuzzleFen}
                    orientation={new Chess(currentPuzzle.fen).turn() === 'w' ? 'white' : 'black'}
                    theme={boardPalette}
                    interactive={puzzleFeedback !== 'solved'}
                    onMove={(from, to, promo) => handlePuzzleMove(from, to, promo)}
                    label={`Rated puzzle ${currentPuzzle.id}`}
                  />
                </div>
              </div>

              <aside className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 lg:col-span-5">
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
                  {new Chess(currentPuzzleFen).turn() === 'w' ? 'White' : 'Black'}.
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
                    Solved cleanly. Glicko-2 rating and daily streak updated.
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
                    Add pack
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
      ) : (
        /* Openings SM-2 Tab */
        <div className="flex flex-col gap-5">
          {!currentOpening ? (
            <section className="lr-bevel-card flex flex-col gap-4 rounded-xl p-5">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-brass-text)]" />
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
                    No opening repertoire imported (SM-2 ready)
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                    Import your PGN repertoire or JSON opening lines below to practice moves and schedule reviews with SM-2 spaced repetition.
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
                    Validate and load repertoire
                  </button>
                </div>
              )}
            </section>
          ) : (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7">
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

              <aside className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 lg:col-span-5">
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
                  Progress: ply {openingPly} / {currentOpening.movesSan.length}
                </p>

                {openingStatus === 'wrong' && (
                  <p className="text-xs text-[var(--color-crimson-accent)]">
                    Deviation from repertoire line. Try the mainline move on the board.
                  </p>
                )}

                {openingStatus === 'completed' && (
                  <div className="flex flex-col gap-2 border-t border-[var(--color-parlor-border)] pt-2.5">
                    <p className="text-xs font-semibold text-[var(--color-emerald-accent)]">
                      Line completed. Rate your recall (SM-2):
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
      )}
    </div>
  );
}
