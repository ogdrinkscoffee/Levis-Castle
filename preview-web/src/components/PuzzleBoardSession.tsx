import React, { useEffect, useMemo, useState } from 'react';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { BookMarked, ChevronRight, Lightbulb, RotateCcw } from 'lucide-react';
import type { BookmarkDraft } from './BookmarkStudyModal';
import { ChessBoard } from './ChessBoard';
import { formatThemeLabel } from '../adapters/puzzleCatalogDb';
import { soundEngine } from '../adapters/sound';
import {
  recordStreakDay,
  updateGlicko2,
  type ImportedPuzzle,
} from '../core/reviewAndTraining';
import type { BoardPalette, PuzzleStoreState } from '../core/storage';

export interface PuzzleBoardSessionProps {
  puzzles: ImportedPuzzle[];
  activeIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  puzzleState: PuzzleStoreState;
  today: number;
  boardPalette: BoardPalette;
  onUpdateProgress: (next: PuzzleStoreState) => void;
  onBookmark?: (draft: BookmarkDraft) => void;
  onNotify: (msg: string) => void;
  labelPrefix?: string;
}

/**
 * Shared interactive puzzle solver honoring Lichess setup-move semantics:
 * puzzles with >= 2 UCI moves auto-apply movesUci[0] as the opponent's
 * triggering move (highlighting lastMove and orienting for the responder).
 */
export function PuzzleBoardSession({
  puzzles,
  activeIndex,
  onChangeIndex,
  puzzleState,
  today,
  boardPalette,
  onUpdateProgress,
  onBookmark,
  onNotify,
  labelPrefix = 'Rated puzzle',
}: PuzzleBoardSessionProps) {
  const safeIndex = puzzles.length > 0 ? Math.min(activeIndex, puzzles.length - 1) : 0;
  const currentPuzzle = puzzles[safeIndex] ?? null;

  // Standard Lichess convention: moves[0] is opponent's setup blunder for 2+ move puzzles.
  const startPly = currentPuzzle && currentPuzzle.movesUci.length >= 2 ? 1 : 0;

  const [ply, setPly] = useState<number>(startPly);
  const [feedback, setFeedback] = useState<'idle' | 'correct' | 'wrong' | 'solved'>('idle');
  const [ratedThisPuzzle, setRatedThisPuzzle] = useState(false);
  const [hintShown, setHintShown] = useState(false);

  // Reset solver state cleanly whenever the selected puzzle changes
  useEffect(() => {
    setPly(currentPuzzle && currentPuzzle.movesUci.length >= 2 ? 1 : 0);
    setFeedback('idle');
    setRatedThisPuzzle(false);
    setHintShown(false);
  }, [currentPuzzle?.id]);

  const { fen, lastMoveUci, orientation, expectedUci } = useMemo(() => {
    if (!currentPuzzle) {
      return {
        fen: new Chess().fen(),
        lastMoveUci: null as string | null,
        orientation: 'white' as const,
        expectedUci: null as string | null,
      };
    }
    try {
      const c = new Chess(currentPuzzle.fen);
      let last: string | null = null;
      const limit = Math.min(ply, currentPuzzle.movesUci.length);
      for (let i = 0; i < limit; i += 1) {
        const uci = currentPuzzle.movesUci[i];
        const mv = c.move({
          from: uci.slice(0, 2) as Square,
          to: uci.slice(2, 4) as Square,
          promotion: (uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        });
        if (mv) last = `${mv.from}${mv.to}`;
      }
      // Compute player orientation from the position right after setup move
      const baseChess = new Chess(currentPuzzle.fen);
      if (currentPuzzle.movesUci.length >= 2) {
        const s = currentPuzzle.movesUci[0];
        baseChess.move({
          from: s.slice(0, 2) as Square,
          to: s.slice(2, 4) as Square,
          promotion: (s[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        });
      }
      return {
        fen: c.fen(),
        lastMoveUci: last,
        orientation: (baseChess.turn() === 'b' ? 'black' : 'white') as 'white' | 'black',
        expectedUci: currentPuzzle.movesUci[ply] ?? null,
      };
    } catch (err) {
      console.warn('[PuzzleBoardSession] Failed to replay puzzle:', err);
      return {
        fen: currentPuzzle.fen,
        lastMoveUci: null,
        orientation: (currentPuzzle.fen.trim().split(/\s+/)[1] === 'b' ? 'black' : 'white') as
          | 'white'
          | 'black',
        expectedUci: currentPuzzle.movesUci[ply] ?? null,
      };
    }
  }, [currentPuzzle, ply]);

  if (!currentPuzzle) return null;

  const isSolvedBefore = puzzleState.solvedIds.includes(currentPuzzle.id);
  const sideLabel = orientation === 'black' ? 'Black' : 'White';
  const hintSquare = expectedUci ? expectedUci.slice(0, 2) : null;

  const handleMove = (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
    if (feedback === 'solved' || !expectedUci) return false;
    const playedUci = `${from}${to}${promotion ?? ''}`.toLowerCase();
    const expected = expectedUci.toLowerCase();
    if (playedUci !== expected) {
      setFeedback('wrong');
      soundEngine.playPuzzleFailed();
      if (!ratedThisPuzzle) {
        setRatedThisPuzzle(true);
        const nextRating = updateGlicko2(puzzleState.rating, [
          {
            opponent: { rating: currentPuzzle.rating, rd: currentPuzzle.rd, volatility: 0.06 },
            score: 0,
          },
        ]);
        onUpdateProgress({
          ...puzzleState,
          rating: nextRating,
          failedIds: Array.from(new Set([...puzzleState.failedIds, currentPuzzle.id])),
          puzzles: [],
        });
      }
      return false;
    }

    let nextPly = ply + 1;
    // Auto-play opponent reply if the puzzle has a continuation
    if (nextPly < currentPuzzle.movesUci.length - 1) {
      nextPly += 1;
    }
    setHintShown(false);

    if (nextPly >= currentPuzzle.movesUci.length) {
      setPly(currentPuzzle.movesUci.length);
      setFeedback('solved');
      soundEngine.playPuzzleSolved();
      if (!ratedThisPuzzle) {
        setRatedThisPuzzle(true);
        const nextRating = updateGlicko2(puzzleState.rating, [
          {
            opponent: { rating: currentPuzzle.rating, rd: currentPuzzle.rd, volatility: 0.06 },
            score: 1,
          },
        ]);
        const nextStreak = recordStreakDay(puzzleState.streak, today);
        onUpdateProgress({
          ...puzzleState,
          rating: nextRating,
          streak: nextStreak,
          solvedIds: Array.from(new Set([...puzzleState.solvedIds, currentPuzzle.id])),
          failedIds: puzzleState.failedIds.filter((id) => id !== currentPuzzle.id),
          puzzles: [],
        });
      }
      onNotify('Puzzle solved');
      return true;
    }

    setPly(nextPly);
    setFeedback('correct');
    soundEngine.playMove();
    return true;
  };

  const handleRetry = () => {
    setPly(startPly);
    setFeedback('idle');
    setHintShown(false);
  };

  const handleRevealStep = () => {
    if (!expectedUci || feedback === 'solved') return;
    if (!hintShown) {
      setHintShown(true);
      onNotify(`Hint: look at the piece on ${expectedUci.slice(0, 2)}`);
      return;
    }
    // Second click plays the move for the player without awarding a win
    setRatedThisPuzzle(true);
    let nextPly = ply + 1;
    if (nextPly < currentPuzzle.movesUci.length - 1) {
      nextPly += 1;
    }
    setHintShown(false);
    setPly(Math.min(nextPly, currentPuzzle.movesUci.length));
    setFeedback(nextPly >= currentPuzzle.movesUci.length ? 'solved' : 'correct');
    soundEngine.playMove();
  };

  const goNext = () => {
    if (puzzles.length === 0) return;
    onChangeIndex((safeIndex + 1) % puzzles.length);
  };

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <div className="min-w-0 lg:col-span-7">
        <div className="mx-auto max-w-[560px]">
          <ChessBoard
            fen={fen}
            orientation={orientation}
            theme={boardPalette}
            interactive={feedback !== 'solved'}
            lastMoveUci={lastMoveUci}
            onMove={(from, to, promo) => handleMove(from, to, promo)}
            label={`${labelPrefix} ${currentPuzzle.id}`}
          />
        </div>
      </div>

      <aside className="lr-bevel-card flex min-w-0 flex-col gap-3 rounded-xl p-4 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-tabular text-xs font-semibold text-[var(--color-ivory-subtle)]">
            Puzzle {safeIndex + 1} / {puzzles.length}
            {isSolvedBefore ? ' · Solved' : ''}
          </span>
          <span className="font-mono-tabular text-xs font-bold text-[var(--color-brass-text)]">
            Target {currentPuzzle.rating} Elo
          </span>
        </div>

        <p className="text-sm font-semibold text-[var(--color-ivory)]">
          Find the best continuation for {sideLabel}.
        </p>

        <p className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
          ID {currentPuzzle.id}
          {currentPuzzle.movesUci.length >= 2 ? ' · Opponent just moved' : ''}
        </p>

        {currentPuzzle.themes.length > 0 && (
          <div className="flex flex-wrap gap-1.5" aria-label="Puzzle themes">
            {currentPuzzle.themes.slice(0, 5).map((theme) => (
              <span
                key={theme}
                className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 py-0.5 text-[11px] text-[var(--color-ivory-muted)]"
              >
                {formatThemeLabel(theme)}
              </span>
            ))}
          </div>
        )}

        {currentPuzzle.openingTags && currentPuzzle.openingTags.length > 0 && (
          <p className="text-[11px] text-[var(--color-ivory-subtle)]">
            Opening: {currentPuzzle.openingTags.slice(0, 2).map((t) => t.replace(/_/g, ' ')).join(' · ')}
          </p>
        )}

        {hintShown && hintSquare && feedback !== 'solved' && (
          <p className="rounded-lg border border-[var(--color-brass)]/40 bg-[var(--color-brass-dim)] px-3 py-2 text-xs text-[var(--color-ivory)]">
            Start with the piece on <span className="font-mono-tabular font-bold">{hintSquare}</span>.
            Click <span className="font-semibold">Show move</span> again to play this step.
          </p>
        )}

        {feedback === 'wrong' && (
          <p className="text-xs font-medium text-[var(--color-crimson-accent)]">
            Not the strongest move. Try another line on the board or tap Hint.
          </p>
        )}
        {feedback === 'correct' && (
          <p className="text-xs font-medium text-[var(--color-emerald-accent)]">
            Strong move — opponent replied. Keep going to finish the tactic.
          </p>
        )}
        {feedback === 'solved' && (
          <p className="text-xs font-semibold text-[var(--color-emerald-accent)]">
            Solved cleanly. Rating and daily streak updated.
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={goNext}
            className="lr-press inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
          >
            Next puzzle
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          {feedback !== 'solved' && (
            <button
              type="button"
              onClick={handleRevealStep}
              className="lr-press inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
            >
              <Lightbulb className="h-3.5 w-3.5 text-[var(--color-brass-text)]" />
              {hintShown ? 'Show move' : 'Hint'}
            </button>
          )}

          {(feedback === 'wrong' || feedback === 'correct' || feedback === 'solved') && (
            <button
              type="button"
              onClick={handleRetry}
              className="lr-press inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}

          {onBookmark && (
            <button
              type="button"
              onClick={() => {
                let sanLine = '';
                try {
                  const c = new Chess(currentPuzzle.fen);
                  for (const uci of currentPuzzle.movesUci) {
                    c.move({
                      from: uci.slice(0, 2) as Square,
                      to: uci.slice(2, 4) as Square,
                      promotion: (uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
                    });
                  }
                  sanLine = c.pgn().replace(/^\s*\[[^\]]*\]\s*$/gm, '').replace(/\s*\*\s*$/, '').trim();
                } catch {
                  sanLine = currentPuzzle.movesUci.join(' ');
                }
                onBookmark({
                  title: `Puzzle ${currentPuzzle.id} (${currentPuzzle.rating})`,
                  fen: currentPuzzle.fen,
                  pgn: sanLine,
                  notes: `Rated ${currentPuzzle.rating} Elo. Find the best continuation for ${sideLabel}.`,
                  tags: ['puzzle', ...currentPuzzle.themes.slice(0, 4)],
                });
              }}
              className="lr-press inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
            >
              <BookMarked className="h-3.5 w-3.5" />
              Bookmark
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
