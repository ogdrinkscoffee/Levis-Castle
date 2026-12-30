import {useEffect, useMemo, useRef, useState} from 'react';
import {Chess, type PieceSymbol, type Square} from 'chess.js';
import {BookOpen, CheckCircle2, Lightbulb, RotateCcw, Trophy} from 'lucide-react';
import type {PlayerColor} from '../../packages/contracts/src/index.ts';
import {
  ENDGAME_DRILLS,
  OPENING_TRAINER_LINES,
  getGameOutcome,
  getTurnColor,
  type EndgameDrill,
  type OpeningMasteryMap,
  type OpeningTrainerLine,
} from '../../packages/core/src/index.ts';
import type {BotWorkerClient} from '../adapters/botWorkerClient.ts';
import type {ExtendedBoardTheme} from '../adapters/localExtras.ts';
import {ChessBoard, type HintMoveOverlay} from './ChessBoard.tsx';

export interface TrainingViewProps {
  readonly theme: ExtendedBoardTheme;
  readonly showCoordinates: boolean;
  readonly showLegalMoves: boolean;
  readonly workerClient: BotWorkerClient | null;
  readonly openingMastery: OpeningMasteryMap;
  readonly endgameCompletions: Readonly<Record<string, number>>;
  readonly onRecordOpeningRun: (lineId: string, cleanRun: boolean) => void;
  readonly onCompleteEndgame: (drillId: string) => void;
}

type TrainingTab = 'openings' | 'endgames';

export function TrainingView({
  theme,
  showCoordinates,
  showLegalMoves,
  workerClient,
  openingMastery,
  endgameCompletions,
  onRecordOpeningRun,
  onCompleteEndgame,
}: TrainingViewProps) {
  const [tab, setTab] = useState<TrainingTab>('openings');

  // --- Opening Trainer state ---
  const [selectedLine, setSelectedLine] = useState<OpeningTrainerLine>(OPENING_TRAINER_LINES[0]);
  const [trainerSide, setTrainerSide] = useState<PlayerColor>('white');
  const [linePly, setLinePly] = useState(0);
  const [lineHadMistake, setLineHadMistake] = useState(false);
  const [lineStatus, setLineStatus] = useState<'playing' | 'wrong' | 'done'>('playing');
  const [lineHint, setLineHint] = useState<HintMoveOverlay | null>(null);

  const lineState = useMemo(() => {
    const chess = new Chess();
    let lastUci: string | null = null;
    for (let i = 0; i < Math.min(linePly, selectedLine.sans.length); i += 1) {
      const moved = chess.move(selectedLine.sans[i]);
      if (moved) {
        lastUci = `${moved.from}${moved.to}${moved.promotion ?? ''}`;
      }
    }
    return {fen: chess.fen(), lastUci};
  }, [selectedLine, linePly]);

  // Auto-play opponent book moves when it's opponent's turn
  useEffect(() => {
    if (tab !== 'openings' || lineStatus !== 'playing') return;
    if (linePly >= selectedLine.sans.length) {
      setLineStatus('done');
      onRecordOpeningRun(selectedLine.id, !lineHadMistake);
      return;
    }
    const turn = getTurnColor(lineState.fen);
    if (turn !== trainerSide) {
      const timer = window.setTimeout(() => {
        setLinePly((p) => p + 1);
      }, 280);
      return () => window.clearTimeout(timer);
    }
  }, [tab, lineStatus, linePly, selectedLine, lineState.fen, trainerSide, lineHadMistake, onRecordOpeningRun]);

  function resetOpeningLine(line = selectedLine, side = trainerSide) {
    setSelectedLine(line);
    setTrainerSide(side);
    setLinePly(0);
    setLineHadMistake(false);
    setLineStatus('playing');
    setLineHint(null);
  }

  function handleOpeningMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (lineStatus !== 'playing') return;
    const expectedSan = selectedLine.sans[linePly];
    if (!expectedSan) return;
    const chess = new Chess(lineState.fen);
    const moved = chess.move({from, to, promotion});
    if (!moved) return;

    if (moved.san === expectedSan) {
      setLineHint(null);
      const nextPly = linePly + 1;
      setLinePly(nextPly);
      if (nextPly >= selectedLine.sans.length) {
        setLineStatus('done');
        onRecordOpeningRun(selectedLine.id, !lineHadMistake);
      }
    } else {
      setLineHadMistake(true);
      setLineStatus('wrong');
      window.setTimeout(() => setLineStatus('playing'), 600);
    }
  }

  function showOpeningHint() {
    const expectedSan = selectedLine.sans[linePly];
    if (!expectedSan) return;
    const chess = new Chess(lineState.fen);
    const moved = chess.move(expectedSan);
    if (moved) {
      setLineHint({from: moved.from as Square, to: moved.to as Square});
    }
  }

  // --- Endgame Drills state ---
  const [selectedDrill, setSelectedDrill] = useState<EndgameDrill>(ENDGAME_DRILLS[0]);
  const [drillFen, setDrillFen] = useState(ENDGAME_DRILLS[0].fen);
  const [drillLastUci, setDrillLastUci] = useState<string | null>(null);
  const [drillMovesMade, setDrillMovesMade] = useState(0);
  const [drillStatus, setDrillStatus] = useState<'playing' | 'thinking' | 'won' | 'draw' | 'lost'>('playing');
  const drillFenRef = useRef(drillFen);

  useEffect(() => {
    drillFenRef.current = drillFen;
  }, [drillFen]);

  function startDrill(drill: EndgameDrill) {
    workerClient?.cancel();
    setSelectedDrill(drill);
    setDrillFen(drill.fen);
    setDrillLastUci(null);
    setDrillMovesMade(0);
    setDrillStatus('playing');
  }

  useEffect(() => {
    if (tab !== 'endgames' || drillStatus !== 'thinking' || !workerClient) return;
    const expected = drillFen;
    void workerClient.requestBotMove(expected, 'club', drillMovesMade + 7).then((res) => {
      if (drillFenRef.current !== expected) return;
      if (!res.ok || !res.value) {
        setDrillStatus('playing');
        return;
      }
      const chess = new Chess(expected);
      const moved = chess.move({
        from: res.value.from as Square,
        to: res.value.to as Square,
        promotion: res.value.promotion,
      });
      if (!moved) {
        setDrillStatus('playing');
        return;
      }
      const nextFen = chess.fen();
      setDrillFen(nextFen);
      setDrillLastUci(`${moved.from}${moved.to}${moved.promotion ?? ''}`);
      const outcome = getGameOutcome(nextFen, '');
      if (outcome.isOver) {
        if (outcome.result === 'draw') {
          setDrillStatus('draw');
          if (selectedDrill.goal === 'win_or_draw') {
            onCompleteEndgame(selectedDrill.id);
          }
        } else if (outcome.result === selectedDrill.playerColor) {
          setDrillStatus('won');
          onCompleteEndgame(selectedDrill.id);
        } else {
          setDrillStatus('lost');
        }
      } else {
        setDrillStatus('playing');
      }
    });
  }, [tab, drillStatus, drillFen, drillMovesMade, workerClient, selectedDrill, onCompleteEndgame]);

  function handleDrillMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (drillStatus !== 'playing') return;
    const chess = new Chess(drillFen);
    const moved = chess.move({from, to, promotion});
    if (!moved) return;
    const nextFen = chess.fen();
    setDrillFen(nextFen);
    setDrillLastUci(`${moved.from}${moved.to}${moved.promotion ?? ''}`);
    setDrillMovesMade((m) => m + 1);

    const outcome = getGameOutcome(nextFen, '');
    if (outcome.isOver) {
      if (outcome.result === selectedDrill.playerColor) {
        setDrillStatus('won');
        onCompleteEndgame(selectedDrill.id);
      } else if (outcome.result === 'draw') {
        setDrillStatus('draw');
        if (selectedDrill.goal === 'win_or_draw') {
          onCompleteEndgame(selectedDrill.id);
        }
      } else {
        setDrillStatus('lost');
      }
    } else {
      setDrillStatus('thinking');
    }
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] px-3 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-parlor-border)] pb-3">
        <div>
          <h1 className="lr-heading-page font-semibold text-[var(--color-ivory)]">
            Training Room
          </h1>
          <p className="text-xs text-[var(--color-ivory-muted)]">
            Drill 36 built-in ECO opening lines or practice 8 classic endgames against the engine.
          </p>
        </div>

        <div className="flex gap-1.5" role="tablist" aria-label="Training mode">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'openings'}
            onClick={() => setTab('openings')}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded border px-3 text-xs font-medium lg:min-h-[34px] ${
              tab === 'openings'
                ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Opening Trainer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'endgames'}
            onClick={() => setTab('endgames')}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded border px-3 text-xs font-medium lg:min-h-[34px] ${
              tab === 'endgames'
                ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            Endgame Drills
          </button>
        </div>
      </div>

      {tab === 'openings' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <section className="flex flex-col items-center lg:col-span-7">
            <div className="lr-board-stage mx-auto">
              <ChessBoard
                fen={lineState.fen}
                orientation={trainerSide}
                theme={theme}
                showCoordinates={showCoordinates}
                showLegalMoves={showLegalMoves}
                interactive={lineStatus === 'playing' && getTurnColor(lineState.fen) === trainerSide}
                allowedColor={trainerSide}
                lastMoveUci={lineState.lastUci}
                hintMove={lineHint}
                onMove={handleOpeningMove}
                label={`Opening trainer: ${selectedLine.name}`}
              />
            </div>
          </section>

          <aside className="flex flex-col gap-4 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4 lg:col-span-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-brass)]">
                  {selectedLine.eco}
                </p>
                <h2 className="font-display text-xl font-semibold text-[var(--color-ivory)]">
                  {selectedLine.name}
                </h2>
                <p className="font-mono-tabular mt-1 text-[11px] text-[var(--color-ivory-subtle)]">
                  Progress: {linePly} / {selectedLine.sans.length} plies
                </p>
              </div>
              <div className="flex gap-1">
                {(['white', 'black'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => resetOpeningLine(selectedLine, side)}
                    className={`rounded border px-2 py-1 text-[11px] capitalize ${
                      trainerSide === side
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </div>

            {lineStatus === 'wrong' && (
              <div className="rounded border border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 px-3 py-2 text-xs text-[var(--color-ivory)]">
                Off book! Try another move or use Hint.
              </div>
            )}
            {lineStatus === 'done' && (
              <div className="flex items-center gap-2 rounded border border-[var(--color-emerald-accent)]/50 bg-[var(--color-emerald-accent)]/12 px-3 py-2 text-xs text-[var(--color-ivory)]">
                <CheckCircle2 className="h-4 w-4 text-[var(--color-emerald-accent)]" />
                {lineHadMistake ? 'Line completed (with a retry).' : 'Clean run mastered!'}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={lineStatus === 'done'}
                onClick={showOpeningHint}
                className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40"
              >
                <Lightbulb className="h-3.5 w-3.5 text-[var(--color-brass)]" />
                Show Book Move
              </button>
              <button
                type="button"
                onClick={() => resetOpeningLine()}
                className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded bg-[var(--color-brass)] text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restart Line
              </button>
            </div>

            <div className="lr-scroll max-h-[300px] space-y-1 overflow-y-auto border-t border-[var(--color-parlor-border)] pt-3 pr-1">
              {OPENING_TRAINER_LINES.map((line) => {
                const active = line.id === selectedLine.id;
                const m = openingMastery[line.id];
                return (
                  <button
                    key={line.id}
                    type="button"
                    onClick={() => resetOpeningLine(line, trainerSide)}
                    className={`flex w-full items-center justify-between rounded border px-2.5 py-2 text-left text-xs ${
                      active
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-transparent bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:border-[var(--color-parlor-border-strong)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-mono-tabular mr-2 text-[10px] text-[var(--color-ivory-subtle)]">
                        {line.eco}
                      </span>
                      {line.name}
                    </span>
                    <span className="font-mono-tabular shrink-0 pl-2 text-[10px] text-[var(--color-emerald-accent)]">
                      {m?.cleanRuns ? `${m.cleanRuns}✓` : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <section className="flex flex-col items-center lg:col-span-7">
            <div className="lr-board-stage mx-auto">
              <ChessBoard
                fen={drillFen}
                orientation={selectedDrill.playerColor}
                theme={theme}
                showCoordinates={showCoordinates}
                showLegalMoves={showLegalMoves}
                interactive={drillStatus === 'playing'}
                allowedColor={selectedDrill.playerColor}
                lastMoveUci={drillLastUci}
                onMove={handleDrillMove}
                label={`Endgame drill: ${selectedDrill.title}`}
              />
            </div>
          </section>

          <aside className="flex flex-col gap-4 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-brass)]">
                  {selectedDrill.difficultyLabel}
                </span>
                <span className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
                  Moves: {drillMovesMade} / target {selectedDrill.targetMoves}
                </span>
              </div>
              <h2 className="font-display mt-1 text-xl font-semibold text-[var(--color-ivory)]">
                {selectedDrill.title}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                {selectedDrill.description}
              </p>
            </div>

            {drillStatus === 'thinking' && (
              <p className="text-xs text-[var(--color-brass)]">Engine responding…</p>
            )}
            {(drillStatus === 'won' || (drillStatus === 'draw' && selectedDrill.goal === 'win_or_draw')) && (
              <div className="flex items-center gap-2 rounded border border-[var(--color-emerald-accent)]/50 bg-[var(--color-emerald-accent)]/12 px-3 py-2 text-xs text-[var(--color-ivory)]">
                <CheckCircle2 className="h-4 w-4 text-[var(--color-emerald-accent)]" />
                Drill completed!
              </div>
            )}
            {(drillStatus === 'lost' || (drillStatus === 'draw' && selectedDrill.goal === 'checkmate')) && (
              <div className="rounded border border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 px-3 py-2 text-xs text-[var(--color-ivory)]">
                {drillStatus === 'draw' ? 'Stalemate / draw — try again for mate!' : 'Position lost — reset to retry.'}
              </div>
            )}

            <button
              type="button"
              onClick={() => startDrill(selectedDrill)}
              className="flex h-9 items-center justify-center gap-1.5 rounded bg-[var(--color-brass)] text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Drill
            </button>

            <div className="lr-scroll max-h-[300px] space-y-1.5 overflow-y-auto border-t border-[var(--color-parlor-border)] pt-3 pr-1">
              {ENDGAME_DRILLS.map((drill) => {
                const active = drill.id === selectedDrill.id;
                const completed = Boolean(endgameCompletions[drill.id]);
                return (
                  <button
                    key={drill.id}
                    type="button"
                    onClick={() => startDrill(drill)}
                    className={`flex w-full items-center justify-between rounded border px-3 py-2 text-left text-xs ${
                      active
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-transparent bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:border-[var(--color-parlor-border-strong)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    <span className="min-w-0 truncate">
                      <span className="block font-medium text-[var(--color-ivory)]">
                        {drill.title}
                      </span>
                      <span className="text-[10px] text-[var(--color-ivory-subtle)]">
                        {drill.difficultyLabel} · Target {drill.targetMoves} moves
                      </span>
                    </span>
                    {completed && (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-[var(--color-emerald-accent)]"
                        aria-label="Completed"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
