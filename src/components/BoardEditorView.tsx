import {useEffect, useMemo, useState} from 'react';
import type {Color, PieceSymbol, Square} from 'chess.js';
import {
  Activity,
  Check,
  Copy,
  Cpu,
  Eraser,
  Repeat2,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  BotDifficulty,
  EngineEvalResult,
  PlayerColor,
} from '../../packages/contracts/src/index.ts';
import {
  EXTENDED_BOT_PROFILES,
  MAX_FEN_LENGTH,
  buildCustomBotProfile,
  createEmptyEditableState,
  createStartingEditableState,
  formatEvalLabel,
  getBuiltInBotProfile,
  parseFenIntoEditableState,
  serializeEditableState,
  setEditableSquare,
  type BotSelectionId,
  type CastlingRights,
  type EditableBoardState,
  type SliderPlaystyle,
} from '../../packages/core/src/index.ts';
import type {EngineRegistry} from '../adapters/engines/engineRegistry.ts';
import type {ExtendedBoardTheme} from '../adapters/localExtras.ts';
import {ChessBoard, type HintMoveOverlay} from './ChessBoard.tsx';
import {ChessPiece} from './ChessPiece.tsx';
import {EvalBar} from './EvalBar.tsx';

export interface BoardEditorViewProps {
  readonly theme: ExtendedBoardTheme;
  readonly showCoordinates: boolean;
  readonly selectedBotId: BotSelectionId;
  readonly customElo: number;
  readonly customPlaystyle: SliderPlaystyle;
  readonly engineRegistry?: EngineRegistry | null;
  readonly stockfishInstalled?: boolean;
  readonly onOpenPacks?: () => void;
  readonly onLaunchFromFen: (
    fen: string,
    mode: 'vs_bot' | 'pass_and_play',
    difficulty: BotDifficulty,
    playerColor: PlayerColor,
    botProfileId?: BotSelectionId,
  ) => void;
}

type ToolSelection =
  | {readonly kind: 'piece'; readonly color: Color; readonly type: PieceSymbol}
  | {readonly kind: 'erase'};

type EditorEvalEngine = 'off' | 'pure-ts' | 'stockfish-19';

const PALETTE_PIECES: readonly PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];
const EP_OPTIONS = ['-', 'a3', 'b3', 'c3', 'd3', 'e3', 'f3', 'g3', 'h3', 'a6', 'b6', 'c6', 'd6', 'e6', 'f6', 'g6', 'h6'] as const;

export function BoardEditorView({
  theme,
  showCoordinates,
  selectedBotId,
  customElo,
  customPlaystyle,
  engineRegistry = null,
  stockfishInstalled = false,
  onOpenPacks,
  onLaunchFromFen,
}: BoardEditorViewProps) {
  const [boardState, setBoardState] = useState<EditableBoardState>(() =>
    createStartingEditableState(),
  );
  const [tool, setTool] = useState<ToolSelection>({kind: 'piece', color: 'w', type: 'q'});
  const [orientation, setOrientation] = useState<PlayerColor>('white');
  const [fenInput, setFenInput] = useState(() => serializeEditableState(createStartingEditableState()));
  const [fenError, setFenError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [botId, setBotId] = useState<BotSelectionId>(selectedBotId);

  const [evalEngine, setEvalEngine] = useState<EditorEvalEngine>('off');
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalResult, setEvalResult] = useState<EngineEvalResult | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);

  const currentFen = useMemo(() => serializeEditableState(boardState), [boardState]);
  const validation = useMemo(() => parseFenIntoEditableState(currentFen), [currentFen]);

  const resolvedBot = useMemo(() => {
    if (botId === 'custom') {
      return buildCustomBotProfile(customElo, customPlaystyle);
    }
    return getBuiltInBotProfile(botId) ?? EXTENDED_BOT_PROFILES[4];
  }, [botId, customElo, customPlaystyle]);

  // Run live off-thread evaluation whenever enabled on a valid FEN (RULE-06 AbortController cleanup).
  useEffect(() => {
    if (evalEngine === 'off' || !validation.ok || !engineRegistry) {
      setEvalLoading(false);
      if (evalEngine === 'off') {
        setEvalResult(null);
        setEvalError(null);
      }
      return;
    }

    const controller = new AbortController();
    setEvalLoading(true);
    setEvalError(null);

    const timer = window.setTimeout(() => {
      const provider =
        evalEngine === 'stockfish-19' ? engineRegistry.stockfish : engineRegistry.pureTs;
      void provider
        .evaluatePosition(
          {
            fen: currentFen,
            depth: evalEngine === 'stockfish-19' ? 12 : 3,
            multiPv: evalEngine === 'stockfish-19' ? 3 : 1,
            timeoutMs: evalEngine === 'stockfish-19' ? 8_000 : 4_500,
          },
          controller.signal,
        )
        .then((res) => {
          if (controller.signal.aborted) return;
          setEvalLoading(false);
          if (!res.ok) {
            if (res.error.code !== 'ABORTED') {
              setEvalError(res.error.message);
            }
            return;
          }
          setEvalResult(res.value);
        });
    }, 120);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [currentFen, evalEngine, engineRegistry, validation.ok]);

  const bestMoveArrow: HintMoveOverlay | null = useMemo(() => {
    if (evalEngine === 'off' || !evalResult?.bestMoveUci) return null;
    const u = evalResult.bestMoveUci;
    if (u.length < 4) return null;
    return {
      from: u.slice(0, 2) as Square,
      to: u.slice(2, 4) as Square,
    };
  }, [evalEngine, evalResult]);

  function applyState(next: EditableBoardState) {
    setBoardState(next);
    setFenInput(serializeEditableState(next));
    setFenError(null);
  }

  function handleSquareClick(square: Square) {
    if (tool.kind === 'erase') {
      applyState(setEditableSquare(boardState, square, null));
    } else {
      applyState(setEditableSquare(boardState, square, {color: tool.color, type: tool.type}));
    }
  }

  function handleLoadFenPaste() {
    const res = parseFenIntoEditableState(fenInput);
    if (!res.ok) {
      setFenError(res.error.message);
      return;
    }
    setBoardState(res.value);
    setFenInput(serializeEditableState(res.value));
    setFenError(null);
  }

  function handleCastlingToggle(key: keyof CastlingRights) {
    applyState({
      ...boardState,
      castling: {...boardState.castling, [key]: !boardState.castling[key]},
    });
  }

  async function handleCopyFen() {
    try {
      await navigator.clipboard.writeText(currentFen);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore restricted clipboard errors.
    }
  }

  const evalLabel =
    evalEngine === 'stockfish-19'
      ? 'Stockfish 19 Lite (GPL-3.0) position evaluation'
      : 'Pure-TS engine position evaluation';

  return (
    <main className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-6 px-3 py-5 sm:px-6 lg:grid-cols-12 lg:items-start lg:gap-8 lg:px-8">
      {/* Editor Board + Live Eval Bar */}
      <section className="flex flex-col items-center lg:col-span-7">
        <div className="lr-board-stage mx-auto">
          <div className="mb-2 flex min-h-[40px] flex-wrap items-center justify-between gap-2 px-1">
            <h1 className="lr-heading-page font-semibold text-[var(--color-ivory)]">
              Board Editor
            </h1>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyState(createStartingEditableState())}
                className="inline-flex min-h-[40px] items-center gap-1 rounded border border-[var(--color-parlor-border)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[32px]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => applyState(createEmptyEditableState())}
                className="inline-flex min-h-[40px] items-center gap-1 rounded border border-[var(--color-parlor-border)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-crimson-accent)] hover:text-[var(--color-crimson-accent)] lg:min-h-[32px]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
              <button
                type="button"
                onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
                className="inline-flex min-h-[40px] items-center gap-1 rounded border border-[var(--color-parlor-border)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[32px]"
              >
                <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                Flip
              </button>
            </div>
          </div>

          <div className="flex items-stretch gap-2">
            {evalEngine !== 'off' && (
              <EvalBar
                scoreCp={evalResult?.scoreCp ?? 0}
                orientation={orientation}
                loading={evalLoading}
                visible
                engineLabel={evalLabel}
              />
            )}
            <div className="min-w-0 flex-1">
              <ChessBoard
                fen={currentFen}
                orientation={orientation}
                theme={theme}
                showCoordinates={showCoordinates}
                showLegalMoves={false}
                interactive={false}
                hintMove={bestMoveArrow}
                editorOnSquareClick={handleSquareClick}
                onMove={() => undefined}
                label="Board editor grid"
              />
            </div>
          </div>

          <p className="mt-2 text-center text-xs text-[var(--color-ivory-subtle)]">
            Select a piece or Eraser, then tap squares to place or remove pieces.
          </p>
        </div>
      </section>

      {/* Palette, Live Eval & FEN Controls */}
      <aside className="flex flex-col gap-4 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4 lg:col-span-5">
        {/* Live Engine Evaluation Panel */}
        <div
          data-testid="editor-live-eval-panel"
          className="space-y-2 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ivory)]">
              <Activity className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
              Live Position Eval
            </span>
            <div
              className="inline-flex rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-0.5 text-[11px]"
              role="group"
              aria-label="Live editor evaluation engine"
            >
              {(
                [
                  {id: 'off', label: 'Off', testId: 'editor-eval-off'},
                  {id: 'pure-ts', label: 'TS Fast', testId: 'editor-eval-ts'},
                  {id: 'stockfish-19', label: 'Stockfish 19', testId: 'editor-eval-sf19'},
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={opt.testId}
                  aria-pressed={evalEngine === opt.id}
                  onClick={() => setEvalEngine(opt.id)}
                  className={`min-h-[28px] rounded-[3px] px-2 font-medium transition-colors ${
                    evalEngine === opt.id
                      ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                      : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {evalEngine !== 'off' && (
            <div className="space-y-1.5 pt-1 text-xs">
              {!validation.ok ? (
                <p className="text-[11px] text-[var(--color-ivory-subtle)]">
                  Place valid White &amp; Black kings to run live evaluation.
                </p>
              ) : evalError ? (
                <p role="alert" className="text-[11px] text-[var(--color-crimson-accent)]">
                  {evalError}
                </p>
              ) : (
                <>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono-tabular font-semibold text-[var(--color-brass)]">
                      {evalLoading
                        ? evalEngine === 'stockfish-19' && !stockfishInstalled
                          ? 'Activating Stockfish 19…'
                          : 'Calculating…'
                        : evalResult
                          ? `Eval ${formatEvalLabel(evalResult.scoreCp)} · Depth ${evalResult.depth}`
                          : 'Waiting…'}
                    </span>
                    {evalResult?.bestMoveSan && (
                      <span className="font-mono-tabular text-[var(--color-emerald-accent)]">
                        Best: {evalResult.bestMoveSan}
                      </span>
                    )}
                  </div>

                  {evalResult && evalResult.lines.length > 0 && (
                    <ol
                      data-testid="editor-multipv-lines"
                      className="space-y-1 border-t border-[var(--color-parlor-border)] pt-1.5"
                    >
                      {evalResult.lines.map((line) => (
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
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Piece Palette */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--color-ivory)]">Spare Pieces</span>
            <button
              type="button"
              onClick={() => setTool({kind: 'erase'})}
              aria-pressed={tool.kind === 'erase'}
              className={`inline-flex min-h-[38px] items-center gap-1 rounded border px-3 text-xs font-medium lg:min-h-[30px] ${
                tool.kind === 'erase'
                  ? 'border-[var(--color-crimson-accent)] bg-[var(--color-crimson-accent)]/15 text-[var(--color-ivory)]'
                  : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              Erase
            </button>
          </div>

          {(['w', 'b'] as const).map((color) => (
            <div key={color} className="grid grid-cols-6 gap-1.5">
              {PALETTE_PIECES.map((type) => {
                const active =
                  tool.kind === 'piece' && tool.color === color && tool.type === type;
                return (
                  <button
                    key={`${color}-${type}`}
                    type="button"
                    aria-label={`${color === 'w' ? 'White' : 'Black'} ${type}`}
                    aria-pressed={active}
                    onClick={() => setTool({kind: 'piece', color, type})}
                    className={`flex min-h-[48px] items-center justify-center rounded border transition-colors ${
                      active
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)]'
                        : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] hover:border-[var(--color-parlor-border-strong)]'
                    }`}
                  >
                    <ChessPiece type={type} color={color} className="h-9 w-9" />
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Turn, Castling, En Passant */}
        <div className="grid grid-cols-2 gap-3 border-t border-[var(--color-parlor-border)] pt-3">
          <div>
            <span className="text-[11px] font-medium text-[var(--color-ivory-subtle)]">
              Side to Move
            </span>
            <div className="mt-1 grid grid-cols-2 gap-1">
              {(['white', 'black'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => applyState({...boardState, turn: side})}
                  aria-pressed={boardState.turn === side}
                  className={`min-h-[40px] rounded border text-xs font-medium capitalize lg:min-h-[34px] ${
                    boardState.turn === side
                      ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                      : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
                  }`}
                >
                  {side}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label
              htmlFor="lr-ep-select"
              className="text-[11px] font-medium text-[var(--color-ivory-subtle)]"
            >
              En Passant
            </label>
            <select
              id="lr-ep-select"
              value={boardState.enPassant ?? '-'}
              onChange={(e) =>
                applyState({
                  ...boardState,
                  enPassant: e.target.value === '-' ? null : (e.target.value as Square),
                })
              }
              className="font-mono-tabular mt-1 min-h-[40px] w-full rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-xs text-[var(--color-ivory)] lg:min-h-[34px]"
            >
              {EP_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <span className="text-[11px] font-medium text-[var(--color-ivory-subtle)]">
            Castling Rights
          </span>
          <div className="mt-1 grid grid-cols-4 gap-1.5">
            {(
              [
                {k: 'K', label: 'White O-O'},
                {k: 'Q', label: 'White O-O-O'},
                {k: 'k', label: 'Black O-O'},
                {k: 'q', label: 'Black O-O-O'},
              ] as const
            ).map((item) => (
              <label
                key={item.k}
                title={item.label}
                className="flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-xs text-[var(--color-ivory-muted)] lg:min-h-[32px]"
              >
                <input
                  type="checkbox"
                  checked={boardState.castling[item.k]}
                  onChange={() => handleCastlingToggle(item.k)}
                  className="h-4 w-4 accent-[var(--color-brass)]"
                />
                <span className="font-mono-tabular">{item.k}</span>
              </label>
            ))}
          </div>
        </div>

        {/* FEN Paste & Validation */}
        <div className="space-y-2 border-t border-[var(--color-parlor-border)] pt-3">
          <div className="flex items-center justify-between">
            <label
              htmlFor="lr-fen-input"
              className="text-xs font-semibold text-[var(--color-ivory)]"
            >
              FEN String
            </label>
            <button
              type="button"
              onClick={() => void handleCopyFen()}
              className="inline-flex min-h-[34px] items-center gap-1 text-xs text-[var(--color-ivory-muted)] hover:text-[var(--color-brass)]"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[var(--color-emerald-accent)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? 'Copied' : 'Copy FEN'}
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              id="lr-fen-input"
              type="text"
              maxLength={MAX_FEN_LENGTH + 20}
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              className="font-mono-tabular min-h-[42px] min-w-0 flex-1 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory)] lg:min-h-[36px]"
            />
            <button
              type="button"
              onClick={handleLoadFenPaste}
              className="min-h-[42px] shrink-0 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] px-3.5 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] lg:min-h-[36px]"
            >
              Load
            </button>
          </div>

          {fenError ? (
            <p
              role="alert"
              className="rounded border border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 px-2.5 py-2 text-xs text-[var(--color-ivory)]"
            >
              {fenError}
            </p>
          ) : !validation.ok ? (
            <p
              role="alert"
              className="rounded border border-[var(--color-crimson-accent)]/40 bg-[var(--color-crimson-accent)]/10 px-2.5 py-2 text-xs text-[var(--color-ivory-muted)]"
            >
              Invalid position: {validation.error.message}
            </p>
          ) : (
            <p className="text-[11px] text-[var(--color-emerald-accent)]">
              Position is valid and ready to play.
            </p>
          )}
        </div>

        {/* Launch Actions */}
        <div className="space-y-2.5 border-t border-[var(--color-parlor-border)] pt-3">
          <div>
            <label
              htmlFor="lr-editor-bot-select"
              className="mb-1 block text-xs font-medium text-[var(--color-ivory-muted)]"
            >
              Opponent Bot
            </label>
            <select
              id="lr-editor-bot-select"
              value={botId}
              onChange={(e) => setBotId(e.target.value as BotSelectionId)}
              className="min-h-[42px] w-full rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory)] lg:min-h-[36px]"
            >
              {EXTENDED_BOT_PROFILES.map((bot) => (
                <option key={bot.id} value={bot.id}>
                  {bot.name} (~{bot.estimatedElo} est., {bot.playstyleLabel})
                </option>
              ))}
              <option value="custom">
                Custom ({customElo} est., {customPlaystyle})
              </option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!validation.ok}
              onClick={() =>
                onLaunchFromFen(
                  currentFen,
                  'vs_bot',
                  resolvedBot.contractDifficulty,
                  boardState.turn,
                  botId,
                )
              }
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded bg-[var(--color-brass)] px-3 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)] disabled:opacity-40"
            >
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              Play vs {resolvedBot.name}
            </button>
            <button
              type="button"
              disabled={!validation.ok}
              onClick={() =>
                onLaunchFromFen(
                  currentFen,
                  'pass_and_play',
                  resolvedBot.contractDifficulty,
                  boardState.turn,
                )
              }
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40"
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Pass &amp; Play
            </button>
          </div>
        </div>
      </aside>
    </main>
  );
}
