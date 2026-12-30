import {useEffect, useMemo, useRef, useState} from 'react';
import type {PieceSymbol, Square} from 'chess.js';
import {
  ArrowLeft,
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  Flag,
  Handshake,
  History,
  Lightbulb,
  List,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  Printer,
  Repeat2,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Square as StopIcon,
  StepForward,
  Upload,
  Users,
} from 'lucide-react';
import type {
  BotDifficulty,
  EngineKind,
  GameMode,
  PackRuntimeState,
  PlayerColor,
  SavedGame,
} from '../../packages/contracts/src/index.ts';
import {
  EXTENDED_BOT_PROFILES,
  INITIAL_FEN,
  TIME_CONTROLS,
  computeCapturedMaterial,
  extractMovesFromPgn,
  formatClockMs,
  formatEvalLabel,
  formatMovePairs,
  getGameOutcome,
  getKingInCheckSquare,
  getTurnColor,
  identifyOpeningFromRecords,
  resolveOpponentProfile,
  type BotSelectionId,
  type BuiltInBotId,
  type ClockState,
  type ExtendedBotStatsRow,
  type GameBotMeta,
  type SliderPlaystyle,
  type TimeControlId,
} from '../../packages/core/src/index.ts';
import type {ExtendedBoardTheme} from '../adapters/localExtras.ts';
import {BotPicker} from './BotPicker.tsx';
import {BotProfileEmblem} from './BotProfileEmblem.tsx';
import {ChessBoard, type HintMoveOverlay} from './ChessBoard.tsx';
import {ChessPiece} from './ChessPiece.tsx';
import {EvalBar} from './EvalBar.tsx';
import type {SidePreference} from './HomeView.tsx';
import {MobileBottomSheet} from './MobileBottomSheet.tsx';
import {SlidingTabs} from './ParlorMotion.tsx';

export type ExhibitionPace = 'fast' | 'normal' | 'slow';
export type DockTab = 'moves' | 'analysis' | 'opening' | 'controls';

export interface ExhibitionConfig {
  readonly active: boolean;
  readonly paused: boolean;
  readonly whiteBot: BuiltInBotId;
  readonly blackBot: BuiltInBotId;
  readonly pace: ExhibitionPace;
}

export interface GameViewProps {
  readonly game: SavedGame;
  readonly activeGameMeta?: GameBotMeta | null;
  readonly theme: ExtendedBoardTheme;
  readonly showCoordinates: boolean;
  readonly showLegalMoves: boolean;
  readonly autoPromoteQueen: boolean;
  readonly confirmMove: boolean;
  readonly showThreats: boolean;
  readonly showEvalBar: boolean;
  readonly hapticsEnabled: boolean;
  readonly lowBatteryMode: boolean;
  readonly evalScoreCp: number;
  readonly isEvalLoading: boolean;
  readonly zenMode: boolean;
  readonly orientation: PlayerColor;
  readonly isBotThinking: boolean;
  readonly isHintLoading: boolean;
  readonly isDrawEvaluating: boolean;
  readonly drawOfferMessage: string | null;
  readonly hintMove: HintMoveOverlay | null;
  readonly hintSan: string | null;
  readonly hintsUsedCount: number;
  readonly engineError: string | null;
  readonly copiedPgn: boolean;
  readonly autoFlipPassAndPlay: boolean;
  readonly clockState: ClockState;
  readonly timeControlId: TimeControlId;
  readonly exhibition: ExhibitionConfig;
  readonly selectedBotId: BotSelectionId;
  readonly customElo: number;
  readonly customPlaystyle: SliderPlaystyle;
  readonly engineMode?: EngineKind;
  readonly stockfishElo?: number;
  readonly stockfishUncapped?: boolean;
  readonly maiaElo?: number;
  readonly stockfishInstalled?: boolean;
  readonly maiaInstalled?: boolean;
  readonly stockfishState?: PackRuntimeState;
  readonly maiaState?: PackRuntimeState;
  readonly stockfishEloMin?: number;
  readonly stockfishEloMax?: number;
  readonly evalEngineLabel?: string;
  readonly botStats?: readonly ExtendedBotStatsRow[];
  readonly setupMode: GameMode;
  readonly setupDifficulty: BotDifficulty;
  readonly setupSide: SidePreference;
  readonly clearAnnotationsKey: number;
  readonly mobileSheetOpen: boolean;
  readonly onSetMobileSheetOpen: (open: boolean) => void;
  readonly onTimeControlChange: (id: TimeControlId) => void;
  readonly onToggleClockPause: () => void;
  readonly onPlayerMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  readonly onUndo: () => void;
  readonly onFlip: () => void;
  readonly onResign: () => void;
  readonly onOfferDraw: () => void;
  readonly onReviewGame: () => void;
  readonly onRequestHint: () => void;
  readonly onNewGame: (mode: GameMode, difficulty: BotDifficulty, side: SidePreference) => void;
  readonly onBranchFromPly: (ply: number) => void;
  readonly onThemeChange: (theme: ExtendedBoardTheme) => void;
  readonly onToggleAutoPromoteQueen: () => void;
  readonly onToggleConfirmMove: () => void;
  readonly onToggleShowThreats: () => void;
  readonly onToggleEvalBar: () => void;
  readonly onToggleHaptics: () => void;
  readonly onToggleLowBatteryMode: () => void;
  readonly onToggleZenMode: () => void;
  readonly onStartExhibition: (whiteBot: BuiltInBotId, blackBot: BuiltInBotId) => void;
  readonly onToggleExhibitionPause: () => void;
  readonly onStepExhibition: () => void;
  readonly onStopExhibition: () => void;
  readonly onExhibitionPaceChange: (pace: ExhibitionPace) => void;
  readonly onCopyPgn: () => void;
  readonly onDownloadPgn: () => void;
  readonly onOpenImportPgn: () => void;
  readonly onOpenHistory: () => void;
  readonly onSetupModeChange: (mode: GameMode) => void;
  readonly onSelectBuiltInBot: (botId: BuiltInBotId) => void;
  readonly onSelectCustomBot: () => void;
  readonly onCustomEloChange: (elo: number) => void;
  readonly onCustomPlaystyleChange: (style: SliderPlaystyle) => void;
  readonly onEngineModeChange?: (mode: EngineKind) => void;
  readonly onStockfishEloChange?: (elo: number) => void;
  readonly onStockfishUncappedChange?: (uncapped: boolean) => void;
  readonly onMaiaEloChange?: (elo: number) => void;
  readonly onOpenPacks?: () => void;
  readonly onRetryStockfish?: () => void;
  readonly onRetryMaia?: () => void;
  readonly onCancelMaia?: () => void;
  readonly onImportMaiaFile?: (file: File) => void;
  readonly onGoHome?: () => void;
  readonly onOpenAnalyze?: (fen: string, title?: string) => void;
  readonly onSetupSideChange: (side: SidePreference) => void;
}

const THEMES: readonly {id: ExtendedBoardTheme; label: string}[] = [
  {id: 'walnut', label: 'Walnut'},
  {id: 'slate', label: 'Slate'},
  {id: 'tournament', label: 'Felt'},
  {id: 'emerald', label: 'Emerald'},
  {id: 'ocean', label: 'Ocean'},
  {id: 'midnight', label: 'Midnight'},
];

const DOCK_TABS: readonly {id: DockTab; label: string}[] = [
  {id: 'moves', label: 'Moves'},
  {id: 'analysis', label: 'Analysis'},
  {id: 'opening', label: 'Opening'},
  {id: 'controls', label: 'Controls'},
];

const DESKTOP_DOCK_TABS: readonly {id: 'moves' | 'analysis' | 'controls'; label: string}[] = [
  {id: 'moves', label: 'Moves'},
  {id: 'analysis', label: 'Analysis'},
  {id: 'controls', label: 'Controls'},
];

const QUICK_OPENINGS: readonly {
  readonly san: string;
  readonly label: string;
  readonly from: Square;
  readonly to: Square;
}[] = [
  {san: 'e4', label: "King's Pawn", from: 'e2', to: 'e4'},
  {san: 'd4', label: "Queen's Pawn", from: 'd2', to: 'd4'},
  {san: 'Nf3', label: 'Réti Opening', from: 'g1', to: 'f3'},
];

export function GameView({
  game,
  activeGameMeta,
  theme,
  showCoordinates,
  showLegalMoves,
  autoPromoteQueen,
  confirmMove,
  showThreats,
  showEvalBar,
  hapticsEnabled,
  lowBatteryMode,
  evalScoreCp,
  isEvalLoading,
  zenMode,
  orientation,
  isBotThinking,
  isHintLoading,
  isDrawEvaluating,
  drawOfferMessage,
  hintMove,
  hintSan,
  hintsUsedCount,
  engineError,
  copiedPgn,
  autoFlipPassAndPlay,
  clockState,
  timeControlId,
  exhibition,
  selectedBotId,
  customElo,
  customPlaystyle,
  engineMode = 'pure-ts',
  stockfishElo = 1500,
  stockfishUncapped = false,
  maiaElo = 1500,
  stockfishInstalled = false,
  maiaInstalled = false,
  stockfishState,
  maiaState,
  stockfishEloMin = 1320,
  stockfishEloMax = 3190,
  evalEngineLabel = 'Computed off-thread with the built-in pure-TypeScript search engine.',
  botStats,
  setupMode,
  setupDifficulty,
  setupSide,
  clearAnnotationsKey,
  mobileSheetOpen,
  onSetMobileSheetOpen,
  onTimeControlChange,
  onToggleClockPause,
  onPlayerMove,
  onUndo,
  onFlip,
  onResign,
  onOfferDraw,
  onReviewGame,
  onRequestHint,
  onNewGame,
  onBranchFromPly,
  onThemeChange,
  onToggleAutoPromoteQueen,
  onToggleConfirmMove,
  onToggleShowThreats,
  onToggleEvalBar,
  onToggleHaptics,
  onToggleLowBatteryMode,
  onToggleZenMode,
  onStartExhibition,
  onToggleExhibitionPause,
  onStepExhibition,
  onStopExhibition,
  onExhibitionPaceChange,
  onCopyPgn,
  onDownloadPgn,
  onOpenImportPgn,
  onOpenHistory,
  onSetupModeChange,
  onSelectBuiltInBot,
  onSelectCustomBot,
  onCustomEloChange,
  onCustomPlaystyleChange,
  onEngineModeChange,
  onStockfishEloChange,
  onStockfishUncappedChange,
  onMaiaEloChange,
  onOpenPacks,
  onRetryStockfish,
  onRetryMaia,
  onCancelMaia,
  onImportMaiaFile,
  onGoHome,
  onOpenAnalyze,
  onSetupSideChange,
}: GameViewProps) {
  const moveListEndRef = useRef<HTMLDivElement | null>(null);
  const [scrubPly, setScrubPly] = useState<number | null>(null);
  const [exhWhite, setExhWhite] = useState<BuiltInBotId>(exhibition.whiteBot);
  const [exhBlack, setExhBlack] = useState<BuiltInBotId>(exhibition.blackBot);
  const [desktopTab, setDesktopTab] = useState<DockTab>('moves');
  const [tabletRightTab, setTabletRightTab] = useState<'controls' | 'analysis' | 'opening'>('controls');
  const [mobileSheetTab, setMobileSheetTab] = useState<DockTab>('moves');

  const {records, startFen} = useMemo(() => {
    try {
      return extractMovesFromPgn(game.pgn);
    } catch {
      return {records: [], startFen: INITIAL_FEN};
    }
  }, [game.pgn]);

  useEffect(() => {
    setScrubPly(null);
  }, [game.id, records.length]);

  const effectivePly =
    scrubPly === null ? records.length : Math.max(0, Math.min(records.length, scrubPly));
  const isInspectingPast = effectivePly < records.length;

  const displayedFen =
    effectivePly === 0
      ? records.length > 0
        ? startFen
        : game.fen
      : records[effectivePly - 1].fenAfter;
  const displayedLastMoveUci =
    effectivePly > 0 ? records[effectivePly - 1].uci : null;
  const displayedRecords = useMemo(
    () => records.slice(0, effectivePly),
    [records, effectivePly],
  );

  const opening = useMemo(() => identifyOpeningFromRecords(displayedRecords), [displayedRecords]);
  const movePairs = useMemo(() => formatMovePairs(records), [records]);
  const captured = useMemo(() => computeCapturedMaterial(displayedFen), [displayedFen]);
  const turnColor = getTurnColor(game.fen);
  const displayedTurnColor = getTurnColor(displayedFen);
  const inCheck = useMemo(() => getKingInCheckSquare(displayedFen) !== null, [displayedFen]);
  const outcome = useMemo(() => getGameOutcome(game.fen, game.pgn), [game.fen, game.pgn]);

  useEffect(() => {
    if (!isInspectingPast) {
      moveListEndRef.current?.scrollIntoView({block: 'nearest'});
    }
  }, [records.length, isInspectingPast]);

  const activeBotProfile = useMemo(
    () =>
      resolveOpponentProfile({
        botProfileId: activeGameMeta?.botProfileId,
        difficulty: game.botDifficulty,
        targetElo: activeGameMeta?.targetElo,
        playstyle: activeGameMeta?.playstyle,
      }),
    [activeGameMeta, game.botDifficulty],
  );

  const isFlagged = game.mode === 'pass_and_play' && clockState.flaggedColor !== null;
  const isFinished = game.status !== 'in_progress' || outcome.isOver || isFlagged;
  const clockActive = game.mode === 'pass_and_play' && clockState.controlId !== 'off';

  const effectiveOrientation =
    game.mode === 'pass_and_play' && autoFlipPassAndPlay ? displayedTurnColor : orientation;

  const topColor: PlayerColor = effectiveOrientation === 'white' ? 'black' : 'white';
  const bottomColor: PlayerColor = effectiveOrientation;

  const opponentDisplayName = useMemo(() => {
    if (activeGameMeta?.engineKind === 'stockfish-19') {
      return 'Stockfish 19';
    }
    if (activeGameMeta?.engineKind === 'maia-2') {
      return 'Maia-2';
    }
    return activeBotProfile.name;
  }, [activeGameMeta?.engineKind, activeBotProfile.name]);

  const opponentDisplaySubtitle = useMemo(() => {
    if (activeGameMeta?.engineKind === 'stockfish-19') {
      return activeGameMeta.uncapped
        ? 'Max (Uncapped) · UCI'
        : `UCI Elo ${activeGameMeta.targetElo}`;
    }
    if (activeGameMeta?.engineKind === 'maia-2') {
      return `Target ${activeGameMeta.targetElo} · ONNX`;
    }
    return `~${activeBotProfile.estimatedElo} · ${activeBotProfile.playstyleLabel}`;
  }, [activeGameMeta, activeBotProfile]);

  const canRequestHint =
    !isFinished &&
    !isInspectingPast &&
    !isBotThinking &&
    !isHintLoading &&
    !exhibition.active &&
    (game.mode === 'pass_and_play' || turnColor === game.playerColor);

  function describeSeat(seatColor: PlayerColor): {
    name: string;
    subtitle: string;
    botId: BuiltInBotId | 'custom' | null;
    playstyle: SliderPlaystyle | 'tactical' | 'endgame';
  } {
    if (exhibition.active) {
      const id = seatColor === 'white' ? exhibition.whiteBot : exhibition.blackBot;
      const b = resolveOpponentProfile({botProfileId: id});
      return {
        name: b.name,
        subtitle: b.ratingLabel,
        botId: b.id,
        playstyle: b.playstyle,
      };
    }
    if (game.mode === 'pass_and_play') {
      return {
        name: seatColor === 'white' ? 'White' : 'Black',
        subtitle: 'Local player',
        botId: null,
        playstyle: 'balanced',
      };
    }
    if (seatColor === game.playerColor) {
      return {
        name: 'You',
        subtitle: seatColor === 'white' ? 'White' : 'Black',
        botId: null,
        playstyle: 'balanced',
      };
    }
    const isExternalEngine =
      activeGameMeta?.engineKind === 'stockfish-19' || activeGameMeta?.engineKind === 'maia-2';
    return {
      name: opponentDisplayName,
      subtitle: opponentDisplaySubtitle,
      botId: isExternalEngine ? null : activeBotProfile.id,
      playstyle: activeBotProfile.playstyle,
    };
  }

  function renderStrip(seatColor: PlayerColor) {
    const seat = describeSeat(seatColor);
    const isTurn = !isFinished && !isInspectingPast && turnColor === seatColor;
    const pieces = seatColor === 'white' ? captured.whiteCaptured : captured.blackCaptured;
    const adv = seatColor === 'white' ? captured.whiteAdvantage : -captured.whiteAdvantage;
    const seatInCheck = !isFinished && displayedTurnColor === seatColor && inCheck;
    const seatThinking =
      isTurn && isBotThinking && game.mode === 'vs_bot' && seatColor !== game.playerColor;

    const clockMs = seatColor === 'white' ? clockState.whiteMs : clockState.blackMs;
    const isLowTime = clockActive && clockMs < 10_000;
    const isSeatClockRunning =
      clockActive &&
      clockState.running &&
      !clockState.paused &&
      !isFinished &&
      clockState.activeColor === seatColor;

    return (
      <div
        className={`lr-landscape-strip flex h-12 items-center justify-between gap-2.5 rounded-lg border px-2.5 transition-colors ${
          seatInCheck
            ? 'border-[var(--color-crimson-accent)]/70 bg-[var(--color-crimson-accent)]/12 shadow-[inset_0_1px_0_rgba(255,220,220,0.08)]'
            : isTurn
              ? 'border-[var(--color-brass)]/65 bg-[var(--color-parlor-surface)] shadow-[inset_0_1px_0_rgba(255,236,192,0.12),0_0_18px_rgba(200,155,75,0.14)]'
              : 'lr-bevel-card'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {seat.botId ? (
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--color-parlor-elevated)] ring-1 ring-[var(--color-parlor-border)]">
              <BotProfileEmblem
                botId={seat.botId}
                playstyle={seat.playstyle}
                className="h-5 w-5 shrink-0"
              />
            </div>
          ) : (
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--color-parlor-elevated)] ring-1 ring-[var(--color-parlor-border)]">
              <span
                className={`h-3.5 w-3.5 rounded-full border ${
                  seatColor === 'white'
                    ? 'border-[#3E3128] bg-[#F5EFE4]'
                    : 'border-[#C8B9A6] bg-[#221F1D]'
                }`}
                aria-hidden="true"
              />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex min-w-0 items-baseline gap-1.5">
              <span className="truncate text-[13px] font-semibold leading-tight text-[var(--color-ivory)]">
                {seat.name}
              </span>
              <span
                className="font-mono-tabular hidden truncate text-[11px] text-[var(--color-ivory-subtle)] sm:inline"
                title={activeBotProfile.ratingDisclaimer}
              >
                {seat.subtitle}
              </span>
            </div>
            {pieces.length > 0 && (
              <div
                className="mt-0.5 hidden items-center -space-x-1 sm:flex"
                aria-label={`Captured ${pieces.length} pieces`}
              >
                {pieces.slice(0, 10).map((piece, idx) => (
                  <ChessPiece
                    key={`${seatColor}-${piece}-${idx}`}
                    type={piece}
                    color={seatColor === 'white' ? 'b' : 'w'}
                    className="h-3.5 w-3.5 opacity-90"
                  />
                ))}
                {adv > 0 && (
                  <span className="font-mono-tabular pl-2 text-[10px] font-semibold text-[var(--color-ivory-muted)]">
                    +{adv}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {seatInCheck ? (
            <span className="font-mono-tabular inline-flex items-center gap-1.5 rounded bg-[var(--color-crimson-accent)]/18 px-2 py-0.5 text-[11px] font-semibold text-[var(--color-crimson-accent)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-crimson-accent)]" aria-hidden="true" />
              Check
            </span>
          ) : seatThinking ? (
            <span className="font-mono-tabular inline-flex items-center gap-1.5 rounded bg-[var(--color-brass-dim)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-brass)]">
              <span className="lr-turn-dot h-1.5 w-1.5 rounded-full bg-[var(--color-brass)]" aria-hidden="true" />
              Thinking…
            </span>
          ) : isTurn ? (
            <span className="font-mono-tabular inline-flex items-center gap-1.5 rounded bg-[var(--color-brass-dim)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-brass)]">
              <span className="lr-turn-dot h-1.5 w-1.5 rounded-full bg-[var(--color-brass)]" aria-hidden="true" />
              {game.mode === 'vs_bot' && seatColor === game.playerColor ? 'Your turn' : 'Turn'}
            </span>
          ) : null}

          {clockActive && (
            <span
              aria-label={`${seatColor} clock`}
              className={`font-mono-tabular inline-flex h-8 w-[84px] items-center justify-center rounded-md border text-sm font-semibold shadow-inner ${
                isLowTime
                  ? 'border-[var(--color-crimson-accent)] bg-[var(--color-crimson-accent)]/18 text-[var(--color-crimson-accent)] ring-1 ring-[var(--color-crimson-accent)]/40'
                  : isSeatClockRunning
                    ? 'border-[var(--color-brass)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] ring-1 ring-[var(--color-brass)]/45'
                    : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)]'
              }`}
            >
              {formatClockMs(clockMs)}
            </span>
          )}
        </div>
      </div>
    );
  }

  const resultHeadline = (() => {
    if (game.result === 'white') {
      if (game.mode === 'vs_bot') {
        return game.playerColor === 'white' ? 'Victory' : `${opponentDisplayName} wins`;
      }
      return 'White wins';
    }
    if (game.result === 'black') {
      if (game.mode === 'vs_bot') {
        return game.playerColor === 'black' ? 'Victory' : `${opponentDisplayName} wins`;
      }
      return 'Black wins';
    }
    return 'Draw';
  })();

  const resultSubtext = (() => {
    if (game.status === 'abandoned') {
      return 'Game ended by resignation';
    }
    if (isFlagged) {
      return game.result === 'draw' ? 'Time expired with insufficient material' : 'Won on time';
    }
    switch (outcome.reason) {
      case 'checkmate':
        return 'By checkmate';
      case 'stalemate':
        return 'By stalemate';
      case 'insufficient_material':
        return 'Insufficient material';
      case 'threefold_repetition':
        return 'Threefold repetition';
      case 'fifty_move_rule':
        return 'Fifty-move rule';
      default:
        return `${game.moveCount} moves played`;
    }
  })();

  const allowedColor: PlayerColor | 'both' =
    game.mode === 'vs_bot' ? game.playerColor : 'both';

  function renderMoveListSection(compactHeight = false) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2.5">
        <div
          className={`lr-scroll lr-move-box flex-1 overflow-y-auto rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-2.5 ${
            compactHeight ? 'min-h-[130px] max-h-[210px]' : 'min-h-[160px]'
          }`}
        >
          {movePairs.length === 0 ? (
            <div className="flex h-full flex-col justify-between gap-3" data-testid="ply0-setup-card">
              <div className="space-y-3">
                {/* Compact opponent / match overview */}
                <div className="flex items-start gap-2.5 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-2.5">
                  {game.mode === 'vs_bot' &&
                  activeGameMeta?.engineKind !== 'stockfish-19' &&
                  activeGameMeta?.engineKind !== 'maia-2' ? (
                    <BotProfileEmblem
                      botId={activeBotProfile.id}
                      playstyle={activeBotProfile.playstyle}
                      className="h-8 w-8 shrink-0"
                    />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--color-parlor-elevated)] text-[var(--color-brass)]">
                      {game.mode === 'pass_and_play' ? (
                        <Users className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Cpu className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--color-ivory)]">
                      {exhibition.active
                        ? 'Bot vs Bot Exhibition'
                        : game.mode === 'vs_bot'
                          ? `${opponentDisplayName} · ${opponentDisplaySubtitle}`
                          : 'Local Pass & Play'}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[var(--color-ivory-muted)]">
                      {game.mode === 'vs_bot'
                        ? activeBotProfile.tagline
                        : 'Shared device board with optional Fischer clock.'}
                    </p>
                  </div>
                </div>

                {/* Quick Time Control Switcher */}
                {game.mode === 'pass_and_play' && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-[var(--color-ivory-subtle)]">
                      Time control
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {TIME_CONTROLS.slice(0, 6).map((tc) => (
                        <button
                          key={tc.id}
                          type="button"
                          onClick={() => onTimeControlChange(tc.id)}
                          aria-pressed={timeControlId === tc.id}
                          className={`lr-press font-mono-tabular min-h-[30px] rounded border text-[11px] font-medium ${
                            timeControlId === tc.id
                              ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                              : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                          }`}
                        >
                          {tc.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3 Quick Opening Starters */}
                {!exhibition.active && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-[var(--color-ivory-subtle)]">
                      {turnColor === 'white' &&
                      (game.mode === 'pass_and_play' || game.playerColor === 'white')
                        ? 'Open with a first move'
                        : 'Popular openings'}
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {QUICK_OPENINGS.map((op) => {
                        const canPlayOpening =
                          !isFinished &&
                          !isBotThinking &&
                          turnColor === 'white' &&
                          (game.mode === 'pass_and_play' || game.playerColor === 'white');
                        return (
                          <button
                            key={op.san}
                            type="button"
                            onClick={() => {
                              if (canPlayOpening) {
                                onPlayerMove(op.from, op.to);
                              } else if (onOpenAnalyze) {
                                onOpenAnalyze(displayedFen, `${op.san} · ${op.label}`);
                              }
                            }}
                            className="lr-press flex flex-col items-start rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-2.5 py-2 text-left hover:border-[var(--color-brass)] hover:bg-[var(--color-parlor-elevated)]"
                          >
                            <span className="font-mono-tabular text-xs font-semibold text-[var(--color-brass)]">
                              1. {op.san}
                            </span>
                            <span className="mt-0.5 truncate text-[10px] text-[var(--color-ivory-subtle)]">
                              {op.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-[var(--color-parlor-border)] pt-2 text-[11px] text-[var(--color-ivory-subtle)]">
                <span>Active engine</span>
                <span className="font-mono-tabular font-semibold text-[var(--color-ivory-muted)]">
                  {activeGameMeta?.engineKind === 'stockfish-19'
                    ? 'SF19'
                    : activeGameMeta?.engineKind === 'maia-2'
                      ? 'Maia-2'
                      : 'TS'}
                </span>
              </div>
            </div>
          ) : (
            <ol className="space-y-0.5 text-sm">
              {movePairs.map((pair, pairIdx) => {
                const whitePly = pairIdx * 2 + 1;
                const blackPly = pairIdx * 2 + 2;
                const whiteActive = effectivePly === whitePly;
                const blackActive = effectivePly === blackPly;
                return (
                  <li
                    key={pair.moveNumber}
                    className="grid grid-cols-[2.2rem_1fr_1fr] items-center rounded px-1 py-0.5"
                  >
                    <span className="font-mono-tabular text-xs text-[var(--color-ivory-subtle)]">
                      {pair.moveNumber}.
                    </span>
                    {pair.white ? (
                      <button
                        type="button"
                        onClick={() => setScrubPly(whitePly)}
                        className={`font-mono-tabular rounded px-1.5 py-1 text-left text-[13px] font-medium ${
                          whiteActive
                            ? 'bg-[var(--color-brass-dim)] text-[var(--color-ivory)] ring-1 ring-[var(--color-brass)]/60'
                            : 'text-[var(--color-ivory)] hover:bg-[var(--color-parlor-surface)]'
                        }`}
                      >
                        {pair.white.san}
                      </button>
                    ) : (
                      <span />
                    )}
                    {pair.black ? (
                      <button
                        type="button"
                        onClick={() => setScrubPly(blackPly)}
                        className={`font-mono-tabular rounded px-1.5 py-1 text-left text-[13px] ${
                          blackActive
                            ? 'bg-[var(--color-brass-dim)] text-[var(--color-ivory)] ring-1 ring-[var(--color-brass)]/60'
                            : 'text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-surface)]'
                        }`}
                      >
                        {pair.black.san}
                      </button>
                    ) : (
                      <span />
                    )}
                  </li>
                );
              })}
              <div ref={moveListEndRef} />
            </ol>
          )}
        </div>

        {/* Scrubber Navigation */}
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Move history navigation">
          <button
            type="button"
            disabled={effectivePly === 0}
            onClick={() => setScrubPly(0)}
            aria-label="Jump to starting position"
            className="flex min-h-[38px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-35 lg:min-h-[30px]"
          >
            <ChevronFirst className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={effectivePly === 0}
            onClick={() => setScrubPly(Math.max(0, effectivePly - 1))}
            aria-label="Previous move"
            className="flex min-h-[38px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-35 lg:min-h-[30px]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={effectivePly >= records.length}
            onClick={() =>
              setScrubPly(effectivePly + 1 >= records.length ? null : effectivePly + 1)
            }
            aria-label="Next move"
            className="flex min-h-[38px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-35 lg:min-h-[30px]"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!isInspectingPast}
            onClick={() => setScrubPly(null)}
            aria-label="Jump to live position"
            className="flex min-h-[38px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-35 lg:min-h-[30px]"
          >
            <ChevronLast className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Action Grid */}
        <div className="print:hidden grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={onRequestHint}
            disabled={!canRequestHint}
            title={`Engine suggestion (Hints used: ${hintsUsedCount})`}
            className="flex min-h-[42px] items-center justify-center gap-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] text-xs font-medium text-[var(--color-emerald-accent)] hover:border-[var(--color-emerald-accent)] disabled:opacity-40 lg:min-h-[36px]"
          >
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isHintLoading ? '…' : 'Hint'}</span>
          </button>
          <button
            type="button"
            onClick={onUndo}
            disabled={isFinished || records.length === 0 || exhibition.active}
            title="Undo move (cancels bot search if thinking)"
            className="flex min-h-[42px] items-center justify-center gap-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40 lg:min-h-[36px]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Undo
          </button>
          <button
            type="button"
            onClick={onFlip}
            className="flex min-h-[42px] items-center justify-center gap-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] lg:min-h-[36px]"
          >
            <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
            Flip
          </button>
          <button
            type="button"
            onClick={onResign}
            disabled={isFinished || exhibition.active}
            className="flex min-h-[42px] items-center justify-center gap-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] text-xs font-medium text-[var(--color-crimson-accent)] hover:border-[var(--color-crimson-accent)] disabled:opacity-40 lg:min-h-[36px]"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            Resign
          </button>
        </div>

        {/* Review & Offer Draw Row */}
        <div className="print:hidden grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onReviewGame}
            disabled={records.length === 0}
            title={
              records.length === 0
                ? 'Play at least 1 move to review'
                : 'Open full Game Review'
            }
            className={`lr-press flex min-h-[40px] items-center justify-center gap-1.5 rounded-md border text-xs font-medium lg:min-h-[36px] ${
              records.length === 0
                ? 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-subtle)] opacity-45'
                : isFinished || records.length >= 6
                  ? 'border-[var(--color-brass)]/60 bg-[var(--color-brass-dim)] text-[var(--color-brass)] hover:border-[var(--color-brass)]'
                  : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Review Game
          </button>
          {game.mode === 'vs_bot' && !exhibition.active ? (
            <button
              type="button"
              onClick={onOfferDraw}
              disabled={isFinished || isDrawEvaluating || isBotThinking}
              className="flex min-h-[40px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-40 lg:min-h-[34px]"
            >
              <Handshake className="h-3.5 w-3.5" aria-hidden="true" />
              {isDrawEvaluating ? 'Evaluating…' : 'Offer Draw'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleEvalBar}
              aria-pressed={showEvalBar}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded border text-xs font-medium lg:min-h-[34px] ${
                showEvalBar
                  ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                  : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)]'
              }`}
            >
              Eval Bar: {showEvalBar ? 'On' : 'Off'}
            </button>
          )}
        </div>

        {/* Clock pause & hints summary */}
        <div className="print:hidden flex min-h-[28px] items-center justify-between text-[11px] text-[var(--color-ivory-subtle)]">
          <span className="font-mono-tabular">Engine hints used: {hintsUsedCount}</span>
          {clockActive && !isFinished && (
            <button
              type="button"
              onClick={onToggleClockPause}
              className="inline-flex min-h-[32px] items-center gap-1 rounded border border-[var(--color-parlor-border)] px-2.5 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
            >
              {clockState.paused ? (
                <>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  Resume clock
                </>
              ) : (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  Pause clock
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  function renderAnalysisSection() {
    return (
      <div className="space-y-3">
        <div className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--color-ivory-muted)]">
              Estimated Balance
            </span>
            <span className="font-mono-tabular text-base font-semibold text-[var(--color-brass)]">
              {isEvalLoading ? 'Evaluating…' : formatEvalLabel(evalScoreCp)}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-[var(--color-ivory-subtle)]">
            {evalEngineLabel}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleEvalBar}
            aria-pressed={showEvalBar}
            className={`flex min-h-[40px] items-center justify-between rounded border px-3 text-xs font-medium ${
              showEvalBar
                ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)]'
            }`}
          >
            <span>Eval Bar</span>
            <span className="font-mono-tabular text-[11px]">{showEvalBar ? 'On' : 'Off'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleShowThreats}
            aria-pressed={showThreats}
            className={`flex min-h-[40px] items-center justify-between rounded border px-3 text-xs font-medium ${
              showThreats
                ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)]'
            }`}
          >
            <span>Threat Dots</span>
            <span className="font-mono-tabular text-[11px]">{showThreats ? 'On' : 'Off'}</span>
          </button>
        </div>

        {hintSan && (
          <div className="rounded border border-[var(--color-emerald-accent)]/40 bg-[var(--color-emerald-accent)]/10 px-3 py-2 text-xs text-[var(--color-ivory)]">
            Suggested move: <strong className="font-mono-tabular">{hintSan}</strong>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={onReviewGame}
            disabled={records.length === 0}
            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded bg-[var(--color-brass)] px-3 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)] disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Open Full Game Review
          </button>
          <button
            type="button"
            disabled={records.length === 0}
            onClick={() => onBranchFromPly(effectivePly)}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40"
          >
            Branch Pass &amp; Play From Ply {effectivePly}
          </button>
        </div>

        <div className="space-y-1.5 border-t border-[var(--color-parlor-border)] pt-3">
          <span className="text-[11px] font-medium text-[var(--color-ivory-subtle)]">
            PGN Scorecard Actions
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onCopyPgn}
              disabled={records.length === 0}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border)] text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-40"
            >
              {copiedPgn ? <Check className="h-3.5 w-3.5 text-[var(--color-emerald-accent)]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedPgn ? 'Copied' : 'Copy PGN'}
            </button>
            <button
              type="button"
              onClick={onDownloadPgn}
              disabled={records.length === 0}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border)] text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Download PGN
            </button>
            <button
              type="button"
              onClick={onOpenImportPgn}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border)] text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
            >
              <Upload className="h-3.5 w-3.5" />
              Import PGN
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border)] text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Sheet
            </button>
          </div>
        </div>
      </div>
    );
  }

  function renderOpeningSection() {
    return (
      <div className="space-y-3">
        <div className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3">
          {opening ? (
            <>
              <span className="font-mono-tabular text-xs font-semibold text-[var(--color-brass)]">
                ECO {opening.eco}
              </span>
              <h3 className="font-display mt-0.5 text-lg font-semibold text-[var(--color-ivory)]">
                {opening.name}
              </h3>
              <p className="font-mono-tabular mt-1 text-xs text-[var(--color-ivory-subtle)]">
                Matched at ply {effectivePly} of {records.length}
              </p>
            </>
          ) : (
            <p className="text-xs text-[var(--color-ivory-muted)]">
              Play opening moves to identify a named ECO line.
            </p>
          )}
        </div>

        <div className="space-y-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3">
          <h4 className="text-xs font-semibold text-[var(--color-ivory)]">Captured Material</h4>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--color-ivory-muted)]">White captures</span>
              <div className="flex items-center -space-x-1">
                {captured.whiteCaptured.length === 0 ? (
                  <span className="text-[var(--color-ivory-subtle)]">None</span>
                ) : (
                  captured.whiteCaptured.map((piece, idx) => (
                    <ChessPiece
                      key={`open-w-${piece}-${idx}`}
                      type={piece}
                      color="b"
                      className="h-4 w-4"
                    />
                  ))
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--color-ivory-muted)]">Black captures</span>
              <div className="flex items-center -space-x-1">
                {captured.blackCaptured.length === 0 ? (
                  <span className="text-[var(--color-ivory-subtle)]">None</span>
                ) : (
                  captured.blackCaptured.map((piece, idx) => (
                    <ChessPiece
                      key={`open-b-${piece}-${idx}`}
                      type={piece}
                      color="w"
                      className="h-4 w-4"
                    />
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  function renderControlsSection() {
    return (
      <div className="space-y-4">
        {/* New Game Setup */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--color-ivory)]">New Game</span>
            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex min-h-[32px] items-center gap-1 text-xs text-[var(--color-ivory-muted)] hover:text-[var(--color-brass)]"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              History
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Game mode">
            <button
              type="button"
              onClick={() => onSetupModeChange('vs_bot')}
              aria-pressed={setupMode === 'vs_bot'}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded border text-xs font-medium ${
                setupMode === 'vs_bot'
                  ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                  : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              vs Bot
            </button>
            <button
              type="button"
              onClick={() => onSetupModeChange('pass_and_play')}
              aria-pressed={setupMode === 'pass_and_play'}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded border text-xs font-medium ${
                setupMode === 'pass_and_play'
                  ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                  : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Pass &amp; Play
            </button>
          </div>

          {setupMode === 'vs_bot' ? (
            <>
              <BotPicker
                compact
                selectedBotId={selectedBotId}
                customElo={customElo}
                customPlaystyle={customPlaystyle}
                engineMode={engineMode}
                stockfishElo={stockfishElo}
                stockfishUncapped={stockfishUncapped}
                maiaElo={maiaElo}
                stockfishInstalled={stockfishInstalled}
                maiaInstalled={maiaInstalled}
                stockfishState={stockfishState}
                maiaState={maiaState}
                stockfishEloMin={stockfishEloMin}
                stockfishEloMax={stockfishEloMax}
                botStats={botStats}
                onSelectBuiltIn={onSelectBuiltInBot}
                onSelectCustom={onSelectCustomBot}
                onCustomEloChange={onCustomEloChange}
                onCustomPlaystyleChange={onCustomPlaystyleChange}
                onEngineModeChange={onEngineModeChange}
                onStockfishEloChange={onStockfishEloChange}
                onStockfishUncappedChange={onStockfishUncappedChange}
                onMaiaEloChange={onMaiaEloChange}
                onOpenPacks={onOpenPacks}
                onRetryStockfish={onRetryStockfish}
                onRetryMaia={onRetryMaia}
                onCancelMaia={onCancelMaia}
                onImportMaiaFile={onImportMaiaFile}
              />
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    {id: 'white', label: 'White'},
                    {id: 'black', label: 'Black'},
                    {id: 'random', label: 'Random'},
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSetupSideChange(opt.id)}
                    aria-pressed={setupSide === opt.id}
                    className={`flex min-h-[38px] items-center justify-center gap-1 rounded border text-xs ${
                      setupSide === opt.id
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {opt.id === 'random' ? (
                      <Shuffle className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          opt.id === 'white'
                            ? 'bg-[#F5EFE4]'
                            : 'border border-[#C8B9A6] bg-[#221F1D]'
                        }`}
                      />
                    )}
                    {opt.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <span className="text-[11px] text-[var(--color-ivory-subtle)]">Time control</span>
              <div className="grid grid-cols-5 gap-1" role="group" aria-label="Pass and play time control">
                {TIME_CONTROLS.map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => onTimeControlChange(tc.id)}
                    aria-pressed={timeControlId === tc.id}
                    className={`min-h-[36px] rounded border px-1 text-[10px] font-medium ${
                      timeControlId === tc.id
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {tc.id === 'off' ? 'Off' : tc.label.split(' ')[1]}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const needsMaiaImport =
                setupMode === 'vs_bot' && engineMode === 'maia-2' && !maiaInstalled;
              if (needsMaiaImport) {
                if (maiaState?.status === 'not_installed' && onRetryMaia) {
                  onRetryMaia();
                  return;
                }
                if (onOpenPacks) {
                  onSetMobileSheetOpen(false);
                  onOpenPacks();
                  return;
                }
              }
              onNewGame(setupMode, setupDifficulty, setupSide);
              onSetMobileSheetOpen(false);
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded bg-[var(--color-brass)] text-sm font-semibold text-[#171412] transition-colors hover:bg-[var(--color-brass-hover)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {setupMode === 'vs_bot' && engineMode === 'maia-2' && !maiaInstalled
              ? 'Load Maia-2 .onnx Model'
              : 'Start New Game'}
          </button>
        </div>

        {/* Bot vs Bot Exhibition Mode */}
        <div className="print:hidden space-y-2 border-t border-[var(--color-parlor-border)] pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--color-ivory)]">
              Bot vs Bot Exhibition
            </span>
            {exhibition.active && (
              <span className="font-mono-tabular text-[11px] font-semibold text-[var(--color-brass)]">
                {exhibition.paused ? 'Paused' : 'Running'}
              </span>
            )}
          </div>

          {!exhibition.active ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="White exhibition bot"
                value={exhWhite}
                onChange={(e) => setExhWhite(e.target.value as BuiltInBotId)}
                className="min-h-[38px] min-w-0 flex-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-xs text-[var(--color-ivory)]"
              >
                {EXTENDED_BOT_PROFILES.map((b) => (
                  <option key={b.id} value={b.id}>
                    W: {b.name} (~{b.estimatedElo})
                  </option>
                ))}
              </select>
              <select
                aria-label="Black exhibition bot"
                value={exhBlack}
                onChange={(e) => setExhBlack(e.target.value as BuiltInBotId)}
                className="min-h-[38px] min-w-0 flex-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-xs text-[var(--color-ivory)]"
              >
                {EXTENDED_BOT_PROFILES.map((b) => (
                  <option key={b.id} value={b.id}>
                    B: {b.name} (~{b.estimatedElo})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  onStartExhibition(exhWhite, exhBlack);
                  onSetMobileSheetOpen(false);
                }}
                className="min-h-[38px] shrink-0 rounded border border-[var(--color-brass)] bg-[var(--color-brass-dim)] px-3 text-xs font-semibold text-[var(--color-ivory)] hover:bg-[var(--color-brass)] hover:text-[#171412]"
              >
                Watch
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1">
                {(['fast', 'normal', 'slow'] as const).map((pace) => (
                  <button
                    key={pace}
                    type="button"
                    onClick={() => onExhibitionPaceChange(pace)}
                    aria-pressed={exhibition.pace === pace}
                    className={`min-h-[34px] rounded border text-xs capitalize ${
                      exhibition.pace === pace
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
                    }`}
                  >
                    {pace}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={onToggleExhibitionPause}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] text-xs text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                >
                  {exhibition.paused ? (
                    <>
                      <Play className="h-3 w-3" aria-hidden="true" /> Resume
                    </>
                  ) : (
                    <>
                      <Pause className="h-3 w-3" aria-hidden="true" /> Pause
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onStepExhibition}
                  disabled={!exhibition.paused || isFinished || isBotThinking}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded border border-[var(--color-parlor-border)] text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-40"
                >
                  <StepForward className="h-3 w-3" aria-hidden="true" /> Step
                </button>
                <button
                  type="button"
                  onClick={onStopExhibition}
                  className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded border border-[var(--color-parlor-border)] text-xs text-[var(--color-crimson-accent)] hover:border-[var(--color-crimson-accent)]"
                >
                  <StopIcon className="h-3 w-3" aria-hidden="true" /> Stop
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Assists & Low Battery */}
        <div className="print:hidden space-y-2 border-t border-[var(--color-parlor-border)] pt-3">
          <span className="text-xs font-semibold text-[var(--color-ivory)]">Board Assists</span>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            {(
              [
                {label: 'Eval Bar', value: showEvalBar, onClick: onToggleEvalBar},
                {label: 'Auto-Queen', value: autoPromoteQueen, onClick: onToggleAutoPromoteQueen},
                {label: 'Confirm Move', value: confirmMove, onClick: onToggleConfirmMove},
                {label: 'Threat Dots', value: showThreats, onClick: onToggleShowThreats},
                {label: 'Haptics', value: hapticsEnabled, onClick: onToggleHaptics},
                {label: 'Low Battery', value: lowBatteryMode, onClick: onToggleLowBatteryMode},
              ] as const
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={opt.onClick}
                aria-pressed={opt.value}
                className={`flex min-h-[36px] items-center justify-between rounded border px-2.5 font-medium ${
                  opt.value
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                    : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                }`}
              >
                <span>{opt.label}</span>
                <span className="font-mono-tabular text-[10px]">{opt.value ? 'ON' : 'OFF'}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Board Surface Switcher (6 palettes) */}
        <div className="print:hidden space-y-2 border-t border-[var(--color-parlor-border)] pt-3">
          <span className="text-xs font-semibold text-[var(--color-ivory)]">Board Palette</span>
          <div className="grid grid-cols-3 gap-1.5">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onThemeChange(t.id)}
                aria-pressed={theme === t.id}
                className={`min-h-[36px] rounded border px-2 text-xs font-medium ${
                  theme === t.id
                    ? 'border-[var(--color-brass)] bg-[var(--color-parlor-elevated)] text-[var(--color-brass)]'
                    : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <main
        className={`lr-landscape-grid mx-auto w-full px-3 pt-2 pb-[calc(76px+var(--safe-bottom))] sm:px-6 md:pb-8 lg:flex lg:items-center lg:justify-center lg:py-4 ${
          zenMode
            ? 'max-w-[820px] flex-col lg:min-h-[calc(var(--lr-full-vh)-var(--safe-top)-var(--safe-bottom))]'
            : 'max-w-[1440px] flex-col gap-4 lg:h-[calc(var(--lr-full-vh)-var(--lr-desktop-header-h)-var(--safe-top)-var(--safe-bottom))] lg:flex-row lg:items-stretch lg:gap-6 lg:overflow-hidden'
        }`}
      >
        {/* Slim 44px Phone Portrait Game Header */}
        {!zenMode && (
          <div
            data-testid="mobile-play-header"
            className="print:hidden lr-landscape-hide mb-2 flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-shell)] px-2 lg:hidden"
          >
            {onGoHome ? (
              <button
                type="button"
                onClick={onGoHome}
                aria-label="Back to Home"
                className="lr-press inline-flex min-h-[44px] min-w-[44px] items-center gap-1 rounded px-2 text-xs font-medium text-[var(--color-ivory)] hover:text-[var(--color-brass)]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Home
              </button>
            ) : (
              <span className="w-12" />
            )}
            <span className="truncate text-xs font-semibold text-[var(--color-ivory)]">
              {exhibition.active
                ? 'Bot Exhibition'
                : game.mode === 'vs_bot'
                  ? `vs ${opponentDisplayName}`
                  : 'Pass & Play'}
            </span>
            <button
              type="button"
              onClick={() => {
                setMobileSheetTab('controls');
                onSetMobileSheetOpen(true);
              }}
              aria-label="Game menu and setup"
              className="lr-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Board Stage Column */}
        <section
          className={`flex min-h-0 flex-1 flex-col items-center justify-center ${
            zenMode ? 'w-full' : ''
          }`}
        >
          <div className="lr-board-stage mx-auto flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              {zenMode && onGoHome && (
                <button
                  type="button"
                  onClick={onGoHome}
                  aria-label="Back to Home"
                  className="lr-press flex h-10 shrink-0 items-center gap-1 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-2.5 text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Home
                </button>
              )}
              <div className="min-w-0 flex-1">{renderStrip(topColor)}</div>
              <button
                type="button"
                onClick={onToggleZenMode}
                title={zenMode ? 'Exit Zen Mode (Esc)' : 'Zen / Focus Mode'}
                aria-label={zenMode ? 'Exit Zen mode' : 'Enter Zen mode'}
                className="print:hidden lr-press flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
              >
                {zenMode ? (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="lr-board-lamp flex items-stretch gap-2.5">
              {showEvalBar && (
                <EvalBar
                  scoreCp={evalScoreCp}
                  orientation={effectiveOrientation}
                  loading={isEvalLoading}
                  visible={showEvalBar}
                  engineLabel={evalEngineLabel}
                  hideOnShortLandscape
                />
              )}

              <div className="relative z-10 min-w-0 flex-1">
                <ChessBoard
                  fen={displayedFen}
                  orientation={effectiveOrientation}
                  theme={theme}
                  showCoordinates={showCoordinates}
                  showLegalMoves={showLegalMoves}
                  autoPromoteQueen={autoPromoteQueen}
                  confirmMove={confirmMove}
                  showThreats={showThreats}
                  interactive={!isFinished && !isBotThinking && !isInspectingPast && !exhibition.active}
                  allowedColor={allowedColor}
                  lastMoveUci={displayedLastMoveUci}
                  hintMove={isInspectingPast ? null : hintMove}
                  clearAnnotationsKey={clearAnnotationsKey}
                  onMove={onPlayerMove}
                  label={
                    exhibition.active
                      ? 'Bot vs Bot exhibition chessboard'
                      : game.mode === 'vs_bot'
                        ? `Game versus ${opponentDisplayName}`
                        : 'Local pass-and-play game'
                  }
                />

                {/* Game Outcome Overlay Modal */}
                {isFinished && !isInspectingPast && (
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Game result"
                    className="print:hidden absolute inset-0 z-20 flex items-center justify-center bg-black/58 p-2 sm:p-4"
                  >
                    <div className="lr-scroll max-h-full w-full max-w-[320px] overflow-y-auto rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-modal)] p-4 text-center shadow-2xl sm:p-5">
                      <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-brass)]">
                        Game Complete
                      </p>
                      <h2 className="font-display mt-1 text-2xl font-semibold text-[var(--color-ivory)] sm:text-3xl">
                        {resultHeadline}
                      </h2>
                      <p className="mt-1 text-sm text-[var(--color-ivory-muted)]">{resultSubtext}</p>

                      <dl className="mt-4 grid grid-cols-2 gap-3 border-y border-[var(--color-parlor-border)] py-3">
                        <div>
                          <dt className="text-[11px] text-[var(--color-ivory-subtle)]">Moves</dt>
                          <dd className="font-mono-tabular mt-0.5 text-lg font-semibold text-[var(--color-ivory)]">
                            {game.moveCount}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] text-[var(--color-ivory-subtle)]">Mode</dt>
                          <dd className="mt-0.5 truncate text-sm font-medium text-[var(--color-ivory)]">
                            {exhibition.active
                              ? 'Exhibition'
                              : game.mode === 'vs_bot'
                                ? opponentDisplayName
                                : 'Pass & Play'}
                          </dd>
                        </div>
                      </dl>

                      <div className="mt-4 flex flex-col gap-2">
                        {records.length > 0 && (
                          <button
                            type="button"
                            onClick={onReviewGame}
                            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded bg-[var(--color-brass)] text-sm font-semibold text-[#171412] transition-colors hover:bg-[var(--color-brass-hover)]"
                          >
                            <Sparkles className="h-4 w-4" aria-hidden="true" />
                            Review Game
                          </button>
                        )}
                        <button
                          type="button"
                          data-start="true"
                          onClick={() =>
                            onNewGame(game.mode, game.botDifficulty ?? setupDifficulty, game.playerColor)
                          }
                          className="min-h-[42px] w-full rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                        >
                          Play Again
                        </button>
                        <button
                          type="button"
                          onClick={onOpenHistory}
                          className="min-h-[40px] w-full rounded border border-[var(--color-parlor-border)] text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                        >
                          View Saved Games
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {renderStrip(bottomColor)}

            {/* Fixed-height scrubber status strip (Zero-CLS; tutorial text removed) */}
            <div className="print:hidden lr-landscape-hide flex h-6 items-center justify-between px-1 text-xs">
              {isInspectingPast ? (
                <>
                  <span className="font-mono-tabular text-[var(--color-brass)]">
                    Reviewing ply {effectivePly} of {records.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onBranchFromPly(effectivePly)}
                      className="rounded border border-[var(--color-parlor-border-strong)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                    >
                      Branch here
                    </button>
                    <button
                      type="button"
                      onClick={() => setScrubPly(null)}
                      className="rounded bg-[var(--color-brass)] px-2 py-0.5 text-[11px] font-semibold text-[#171412]"
                    >
                      Live
                    </button>
                  </div>
                </>
              ) : (
                <span className="truncate text-[11px] text-[var(--color-ivory-subtle)]">
                  {engineError ? (
                    <span className="text-[var(--color-crimson-accent)]" role="alert">
                      {engineError}
                    </span>
                  ) : drawOfferMessage ? (
                    <span className="text-[var(--color-brass)]">{drawOfferMessage}</span>
                  ) : hintSan ? (
                    <span className="text-[var(--color-emerald-accent)]">
                      Engine suggestion: <strong className="font-mono-tabular">{hintSan}</strong>
                    </span>
                  ) : zenMode ? (
                    'Zen Focus active · Esc to exit'
                  ) : null}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Desktop (>=1024px) & Landscape Phone (height<=500px) Fixed-Width Right Dock */}
        {!zenMode && (
          <aside className="lr-landscape-dock lr-bevel-card hidden min-h-0 flex-col rounded-xl p-3.5 lg:flex lg:w-[376px] lg:shrink-0 xl:w-[412px]">
            {/* Compact Header with Back-to-Home Chip + PGN Icon Buttons */}
            <div className="border-b border-[var(--color-parlor-border)] pb-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {onGoHome && (
                    <button
                      type="button"
                      onClick={onGoHome}
                      data-testid="game-back-home-btn"
                      aria-label="Back to Home"
                      title="Back to Home"
                      className="lr-press inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-[11px] font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden xl:inline">Home</span>
                    </button>
                  )}
                  <h2 className="truncate text-sm font-semibold text-[var(--color-ivory)]">
                    {exhibition.active
                      ? 'Bot Exhibition'
                      : game.mode === 'vs_bot'
                        ? `vs ${opponentDisplayName}`
                        : 'Pass & Play'}
                  </h2>
                </div>
                <div className="print:hidden flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={onCopyPgn}
                    disabled={records.length === 0}
                    className="lr-press inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-35"
                    aria-label="Copy PGN notation"
                    title="Copy PGN"
                  >
                    {copiedPgn ? (
                      <Check className="h-3.5 w-3.5 text-[var(--color-emerald-accent)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onDownloadPgn}
                    disabled={records.length === 0}
                    className="lr-press inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-35"
                    aria-label="Download PGN file"
                    title="Download .pgn"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onOpenImportPgn}
                    className="lr-press inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                    aria-label="Import PGN game"
                    title="Import PGN"
                  >
                    <Upload className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="lr-press inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                    aria-label="Print scorecard"
                    title="Print scorecard"
                  >
                    <Printer className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Compact Persistent Opening Strip */}
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate text-[var(--color-ivory-muted)]">
                  {opening ? (
                    <>
                      <span className="font-mono-tabular mr-1.5 font-semibold text-[var(--color-brass)]">
                        {opening.eco}
                      </span>
                      {opening.name}
                    </>
                  ) : isFinished ? (
                    `${resultHeadline} · ${resultSubtext}`
                  ) : (
                    'Starting position'
                  )}
                </span>
                <span className="font-mono-tabular shrink-0 text-[var(--color-ivory-subtle)]">
                  Ply {game.moveCount}
                </span>
              </div>
            </div>

            {/* 3-Tab Sliding Dock Selector (Moves | Analysis | Controls) */}
            <SlidingTabs<'moves' | 'analysis' | 'controls'>
              ariaLabel="Game panel sections"
              value={desktopTab === 'opening' ? 'moves' : desktopTab}
              onChange={(t) => setDesktopTab(t)}
              className="mt-2.5"
              items={DESKTOP_DOCK_TABS.map((t) => ({id: t.id, label: t.label}))}
            />

            <div className="lr-scroll mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5">
              {(desktopTab === 'moves' || desktopTab === 'opening') && renderMoveListSection(false)}
              {desktopTab === 'analysis' && renderAnalysisSection()}
              {desktopTab === 'controls' && renderControlsSection()}
            </div>
          </aside>
        )}

        {/* Tablet Portrait (768px-1023px) 2-Column Dock Below Board */}
        {!zenMode && (
          <section
            aria-label="Tablet game controls"
            className="lr-landscape-hide hidden grid-cols-2 gap-4 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4 md:grid lg:hidden"
          >
            <div className="flex min-h-0 flex-col">{renderMoveListSection(true)}</div>

            <div className="flex min-h-0 flex-col border-l border-[var(--color-parlor-border)] pl-4">
              <div
                className="mb-3 grid grid-cols-3 gap-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-0.5"
                role="tablist"
                aria-label="Tablet dock sections"
              >
                {(['controls', 'analysis', 'opening'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tabletRightTab === t}
                    onClick={() => setTabletRightTab(t)}
                    className={`min-h-[36px] rounded-[3px] text-xs font-medium capitalize ${
                      tabletRightTab === t
                        ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                        : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="lr-scroll max-h-[340px] overflow-y-auto pr-1">
                {tabletRightTab === 'controls' && renderControlsSection()}
                {tabletRightTab === 'analysis' && renderAnalysisSection()}
                {tabletRightTab === 'opening' && renderOpeningSection()}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Phone Portrait (<768px) Pinned Bottom Game Action Bar */}
      {!zenMode && (
        <nav
          aria-label="Quick game actions"
          data-testid="mobile-game-bar"
          className="print:hidden lr-pb-safe lr-px-safe lr-landscape-hide fixed inset-x-0 bottom-0 z-30 border-t border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-shell)] px-2 pt-1.5 pb-1.5 md:hidden"
        >
          <div className="grid grid-cols-5 gap-1">
            <button
              type="button"
              onClick={onUndo}
              disabled={isFinished || records.length === 0 || exhibition.active}
              className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded text-[11px] font-medium text-[var(--color-ivory)] disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={onRequestHint}
              disabled={!canRequestHint}
              className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded text-[11px] font-medium text-[var(--color-emerald-accent)] disabled:opacity-40"
            >
              <Lightbulb className="h-4 w-4" aria-hidden="true" />
              <span>{isHintLoading ? 'Wait' : 'Hint'}</span>
            </button>
            <button
              type="button"
              onClick={onFlip}
              className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded text-[11px] font-medium text-[var(--color-ivory)]"
            >
              <Repeat2 className="h-4 w-4" aria-hidden="true" />
              <span>Flip</span>
            </button>
            <button
              type="button"
              data-testid="mobile-sheet-moves-btn"
              onClick={() => {
                setMobileSheetTab('moves');
                onSetMobileSheetOpen(true);
              }}
              className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded text-[11px] font-medium text-[var(--color-brass)]"
            >
              <List className="h-4 w-4" aria-hidden="true" />
              <span>Moves</span>
            </button>
            <button
              type="button"
              data-testid="mobile-sheet-controls-btn"
              onClick={() => {
                setMobileSheetTab('controls');
                onSetMobileSheetOpen(true);
              }}
              className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded text-[11px] font-medium text-[var(--color-ivory)]"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Setup</span>
            </button>
          </div>
        </nav>
      )}

      {/* Phone Portrait Bottom Sheet */}
      <MobileBottomSheet
        open={mobileSheetOpen}
        title={
          mobileSheetTab === 'moves'
            ? 'Moves & Actions'
            : mobileSheetTab === 'controls'
              ? 'Game Setup & Bots'
              : mobileSheetTab === 'analysis'
                ? 'Analysis & PGN'
                : 'Opening & Captures'
        }
        onClose={() => onSetMobileSheetOpen(false)}
      >
        <div
          className="mb-3 grid grid-cols-4 gap-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-0.5"
          role="tablist"
          aria-label="Game sheet sections"
        >
          {DOCK_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={mobileSheetTab === t.id}
              onClick={() => setMobileSheetTab(t.id)}
              className={`min-h-[38px] rounded-[3px] text-xs font-medium ${
                mobileSheetTab === t.id
                  ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                  : 'text-[var(--color-ivory-muted)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {mobileSheetTab === 'moves' && renderMoveListSection(true)}
        {mobileSheetTab === 'controls' && renderControlsSection()}
        {mobileSheetTab === 'analysis' && renderAnalysisSection()}
        {mobileSheetTab === 'opening' && renderOpeningSection()}
      </MobileBottomSheet>
    </>
  );
}
