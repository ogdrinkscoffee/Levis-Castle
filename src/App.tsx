import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {PieceSymbol, Square} from 'chess.js';
import {Chess} from 'chess.js';
import {
  Award,
  BatteryCharging,
  BookMarked,
  BookOpen,
  Clock,
  Cloud,
  CloudOff,
  Compass,
  Cpu,
  Database,
  Grid2X2,
  History,
  Home,
  Microscope,
  PanelLeftClose,
  Puzzle,
  Scale,
  Search,
  Settings,
  Swords,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import {
  CURRENT_SCHEMA_VERSION,
  GUEST_UID,
  createInitialLocalSnapshot,
  type AuthUser,
  type BotDifficulty,
  type EngineKind,
  type GameMode,
  type LocalWorkspaceSnapshot,
  type PackId,
  type PackRuntimeState,
  type PlayerColor,
  type PuzzleAttempt,
  type SavedGame,
  type UserPreferences,
  type UserProfile,
} from '../packages/contracts/src/index.ts';
import {
  EXTENDED_BOT_PROFILES,
  INITIAL_FEN,
  STARTER_PUZZLES,
  advancePuzzleHint,
  applyMoveFromFen,
  buildCustomBotProfile,
  buildExportPgn,
  computePuzzleRatingUpdate,
  computeWorkspaceStats,
  countPendingSyncItems,
  createClockState,
  createMoveTree,
  createPuzzleRushState,
  enqueueSyncItem,
  extractMovesFromPgn,
  getDailyPuzzle,
  getGameOutcome,
  getKingInCheckSquare,
  getTurnColor,
  getUtcDateKey,
  mergeGames,
  mergePuzzleAttempts,
  pauseClock,
  reconcileSyncQueueAfterFlush,
  recordPuzzleRushOutcome,
  resolveFlagFallResult,
  resolveOpponentProfile,
  retryPuzzleAfterMistake,
  selectDueSyncItems,
  startOrResumeClock,
  startPuzzleSession,
  submitPuzzleMove,
  switchClockTurn,
  tickClock,
  tickPuzzleRush,
  togglePuzzleRushPause,
  transitionSyncItem,
  updateOpeningMastery,
  type BotSelectionId,
  type BuiltInBotId,
  type ClockState,
  type ImportedPgnGame,
  type MoveTree,
  type PuzzleRushMode,
  type PuzzleRushState,
  type PuzzleSessionState,
  type SliderPlaystyle,
  type StoredGameRecord,
  type TimeControlId,
} from '../packages/core/src/index.ts';
import {BotWorkerClient} from './adapters/botWorkerClient.ts';
import {EngineRegistry} from './adapters/engines/engineRegistry.ts';
import {
  getUnconfiguredFirebaseBundle,
  isFirebaseConfigured,
  loadFirebaseBundle,
  type FirebaseBundle,
} from './adapters/firebaseClient.ts';
import {
  clearLibraryState,
  createEmptyChapter,
  createEmptyStudy,
  loadLibraryState,
  saveLibraryState,
  type LibraryState,
  type Study,
} from './adapters/libraryStore.ts';
import {
  DEFAULT_LOCAL_EXTRAS,
  clearLocalExtras,
  loadLocalExtras,
  mapDisplayThemeToCloudTheme,
  saveLocalExtras,
  type ExtendedBoardTheme,
  type LocalExtrasState,
} from './adapters/localExtras.ts';
import {localStore} from './adapters/localStore.ts';
import {registerBackNavigationBridge} from './adapters/navigationBridge.ts';
import {packManager} from './adapters/packManager.ts';
import {soundEngine} from './adapters/sound.ts';
import type {HintMoveOverlay} from './components/ChessBoard.tsx';
import type {CommandPaletteAction} from './components/CommandPalette.tsx';
import type {ExhibitionConfig, ExhibitionPace} from './components/GameView.tsx';
import {HomeView, type SidePreference} from './components/HomeView.tsx';
import {MobileBottomSheet} from './components/MobileBottomSheet.tsx';
import {RookEmblem} from './components/RookEmblem.tsx';

// Lazy-load secondary & heavy gameplay views to keep initial entry bundle lean.
const GameView = lazy(() =>
  import('./components/GameView.tsx').then((m) => ({default: m.GameView})),
);
const AnalyzeView = lazy(() =>
  import('./components/AnalyzeView.tsx').then((m) => ({default: m.AnalyzeView})),
);
const DatabaseView = lazy(() =>
  import('./components/DatabaseView.tsx').then((m) => ({default: m.DatabaseView})),
);
const StudyView = lazy(() =>
  import('./components/StudyView.tsx').then((m) => ({default: m.StudyView})),
);
const ClockToolView = lazy(() =>
  import('./components/ClockToolView.tsx').then((m) => ({default: m.ClockToolView})),
);
const PuzzlesView = lazy(() =>
  import('./components/PuzzlesView.tsx').then((m) => ({default: m.PuzzlesView})),
);
const HistoryView = lazy(() =>
  import('./components/HistoryView.tsx').then((m) => ({default: m.HistoryView})),
);
const GameReviewView = lazy(() =>
  import('./components/GameReviewView.tsx').then((m) => ({default: m.GameReviewView})),
);
const BoardEditorView = lazy(() =>
  import('./components/BoardEditorView.tsx').then((m) => ({default: m.BoardEditorView})),
);
const TrainingView = lazy(() =>
  import('./components/TrainingView.tsx').then((m) => ({default: m.TrainingView})),
);
const StatsView = lazy(() =>
  import('./components/StatsView.tsx').then((m) => ({default: m.StatsView})),
);
const AccountModal = lazy(() =>
  import('./components/AccountModal.tsx').then((m) => ({default: m.AccountModal})),
);
const PackManagerModal = lazy(() =>
  import('./components/PackManagerModal.tsx').then((m) => ({default: m.PackManagerModal})),
);
const LicensesModal = lazy(() =>
  import('./components/LicensesModal.tsx').then((m) => ({default: m.LicensesModal})),
);
const PgnImportModal = lazy(() =>
  import('./components/PgnImportModal.tsx').then((m) => ({default: m.PgnImportModal})),
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette.tsx').then((m) => ({default: m.CommandPalette})),
);

type ViewMode =
  | 'home'
  | 'play'
  | 'analyze'
  | 'puzzles'
  | 'training'
  | 'database'
  | 'studies'
  | 'clock'
  | 'editor'
  | 'stats'
  | 'history'
  | 'review';

const EXHIBITION_PACE_MS: Record<ExhibitionPace, number> = {
  fast: 350,
  normal: 900,
  slow: 1800,
};

function createId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${rand}`;
}

function resolveSidePreference(side: SidePreference): PlayerColor {
  if (side === 'random') {
    return Math.random() < 0.5 ? 'white' : 'black';
  }
  return side;
}

function getPreviousUtcDateKey(todayKey: string): string {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - 1));
  return getUtcDateKey(dt);
}

function createSavedGameRecord(
  uid: string,
  mode: GameMode,
  playerColor: PlayerColor,
  botDifficulty: BotDifficulty | null,
  overrides?: Partial<SavedGame>,
): SavedGame {
  const now = Date.now();
  return {
    id: createId('game'),
    uid,
    mode,
    status: 'in_progress',
    result: 'none',
    playerColor,
    botDifficulty: mode === 'vs_bot' ? botDifficulty : null,
    fen: INITIAL_FEN,
    pgn: '',
    moveCount: 0,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version: 1,
    createdAtMs: now,
    updatedAtMs: now,
    ...overrides,
  };
}

function ViewLoadingFallback() {
  return (
    <main className="mx-auto flex min-h-[calc(var(--lr-full-vh)-56px)] w-full max-w-[1220px] items-center justify-center px-4">
      <p className="font-mono-tabular text-xs uppercase tracking-[0.16em] text-[var(--color-ivory-subtle)]">
        Loading view…
      </p>
    </main>
  );
}

export default function App() {
  const firebaseConfigured = useMemo(() => isFirebaseConfigured(), []);
  const [firebase, setFirebase] = useState<FirebaseBundle>(() => getUnconfiguredFirebaseBundle());
  const firebaseRef = useRef<FirebaseBundle>(firebase);

  useEffect(() => {
    firebaseRef.current = firebase;
  }, [firebase]);

  // Dynamically load the Firebase SDK chunk only when VITE_FIREBASE_* env vars are configured.
  useEffect(() => {
    if (!firebaseConfigured) {
      return;
    }
    let cancelled = false;
    void loadFirebaseBundle().then((bundle) => {
      if (!cancelled) {
        setFirebase(bundle);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [firebaseConfigured]);

  // Load validated local snapshot & extended local-only preferences once on mount.
  const [initialLoad] = useState(() => localStore.load());
  const [snapshot, setSnapshot] = useState<LocalWorkspaceSnapshot>(() =>
    initialLoad.ok ? initialLoad.value : createInitialLocalSnapshot(),
  );
  const [extras, setExtras] = useState<LocalExtrasState>(() => {
    const loaded = loadLocalExtras();
    if (
      typeof window !== 'undefined' &&
      !loaded.railCollapsedSetByUser &&
      window.innerWidth < 1366
    ) {
      return {...loaded, railCollapsed: true};
    }
    return loaded;
  });
  const [library, setLibrary] = useState<LibraryState>(() => loadLibraryState());
  const [analyzeSeed, setAnalyzeSeed] = useState<{
    readonly title: string;
    readonly tree: MoveTree | null;
    readonly pgn: string | null;
    readonly studyTarget: {readonly studyId: string; readonly chapterId: string} | null;
  }>({title: 'Analysis Board', tree: null, pgn: null, studyTarget: null});
  const [storageWarning, setStorageWarning] = useState<string | null>(() =>
    initialLoad.ok ? null : initialLoad.error.message,
  );

  const [view, setView] = useState<ViewMode>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        return 'play';
      }
    }
    return 'home';
  });
  const [reviewGameId, setReviewGameId] = useState<string | null>(null);
  const [externalReviewGame, setExternalReviewGame] = useState<SavedGame | null>(null);
  const [zenMode, setZenMode] = useState(false);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [packsOpen, setPacksOpen] = useState(false);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const [pgnImportOpen, setPgnImportOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  const [mobileGameSheetOpen, setMobileGameSheetOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [packStates, setPackStates] = useState<Readonly<Record<PackId, PackRuntimeState>>>(() =>
    packManager.getAllStates(),
  );

  const [setupMode, setSetupMode] = useState<GameMode>('vs_bot');
  const [setupDifficulty, setSetupDifficulty] = useState<BotDifficulty>(() =>
    resolveOpponentProfile({
      botProfileId: extras.selectedBotId,
      targetElo: extras.customElo,
      playstyle: extras.customPlaystyle,
    }).contractDifficulty,
  );
  const [setupSide, setSetupSide] = useState<SidePreference>('white');
  const [orientation, setOrientation] = useState<PlayerColor>('white');
  const [clearAnnotationsKey, setClearAnnotationsKey] = useState(0);

  const [isBotThinking, setIsBotThinking] = useState(false);
  const [isHintLoading, setIsHintLoading] = useState(false);
  const [isDrawEvaluating, setIsDrawEvaluating] = useState(false);
  const [drawOfferMessage, setDrawOfferMessage] = useState<string | null>(null);
  const [hintMove, setHintMove] = useState<HintMoveOverlay | null>(null);
  const [hintSan, setHintSan] = useState<string | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [copiedPgn, setCopiedPgn] = useState(false);

  // Live Eval Bar state
  const [evalScoreCp, setEvalScoreCp] = useState(0);
  const [isEvalLoading, setIsEvalLoading] = useState(false);

  // Bot vs Bot Exhibition Mode state
  const [exhibition, setExhibition] = useState<ExhibitionConfig>({
    active: false,
    paused: false,
    whiteBot: 'rowan',
    blackBot: 'marlowe',
    pace: 'normal',
  });
  const [exhibitionStepNonce, setExhibitionStepNonce] = useState(0);

  const [timeControlId, setTimeControlId] = useState<TimeControlId>('off');
  const [clockState, setClockState] = useState<ClockState>(() => createClockState('off'));

  // Puzzles & Puzzle Rush state
  const [puzzleIndex, setPuzzleIndex] = useState(0);
  const [puzzleSession, setPuzzleSession] = useState<PuzzleSessionState>(() =>
    startPuzzleSession(STARTER_PUZZLES[0], Date.now()),
  );
  const [lastRatingDelta, setLastRatingDelta] = useState<number | null>(null);
  const [rushState, setRushState] = useState<PuzzleRushState | null>(null);
  const rushAdvanceTimerRef = useRef<number | null>(null);

  const botWorkerRef = useRef<BotWorkerClient | null>(null);
  const engineRegistryRef = useRef<EngineRegistry | null>(null);
  const botAbortRef = useRef<AbortController | null>(null);
  const hintAbortRef = useRef<AbortController | null>(null);
  const botTimerRef = useRef<number | null>(null);
  const drawMsgTimerRef = useRef<number | null>(null);
  const botSeedRef = useRef(1);
  const activeGameIdRef = useRef<string | null>(null);
  const activeGameFenRef = useRef<string | null>(null);
  const lastLowTimeSecRef = useRef<number | null>(null);

  const latestQueueRef = useRef(snapshot.syncQueue);
  const userRef = useRef<AuthUser | null>(user);
  const syncInFlightRef = useRef(false);
  const flushDebounceRef = useRef<number | null>(null);
  const pulledUidRef = useRef<string | null>(null);
  const profileVersionRef = useRef(1);
  const profileCreatedAtRef = useRef(Date.now());
  const activeUid = user?.uid ?? GUEST_UID;

  // Create Web Workers & EngineRegistry once, hydrate offline packs, idle-prefetch SF19 & dispose on unmount (RULE-06).
  useEffect(() => {
    let disposed = false;
    let idleHandle: number | null = null;
    let idleTimeout: number | null = null;
    const client = new BotWorkerClient();
    const registry = new EngineRegistry(client);
    botWorkerRef.current = client;
    engineRegistryRef.current = registry;

    const unsubscribePacks = packManager.subscribe(() => {
      const nextStates = packManager.getAllStates();
      setPackStates(nextStates);
      if (nextStates['maia-2-blitz'].status === 'installed') {
        setExtras((prev) =>
          !prev.engineModeSetByUser && prev.engineMode !== 'maia-2'
            ? {...prev, engineMode: 'maia-2'}
            : prev,
        );
      }
    });

    void packManager.hydrate().then(() => {
      if (disposed) return;
      const hydrated = packManager.getAllStates();
      setPackStates(hydrated);
      if (hydrated['maia-2-blitz'].status === 'installed') {
        setExtras((prev) =>
          !prev.engineModeSetByUser && prev.engineMode !== 'maia-2'
            ? {...prev, engineMode: 'maia-2'}
            : prev,
        );
      }

      const startIdlePrefetch = () => {
        if (disposed) return;
        void packManager.ensureStockfishActive();
        const envMaiaUrl =
          typeof import.meta !== 'undefined' &&
          import.meta.env &&
          typeof import.meta.env.VITE_MAIA2_MODEL_URL === 'string'
            ? import.meta.env.VITE_MAIA2_MODEL_URL.trim()
            : '';
        if (envMaiaUrl && packManager.getState('maia-2-blitz').status === 'not_installed') {
          void packManager.ensureMaia2Active();
        }
      };

      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: {timeout: number}) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === 'function') {
        idleHandle = win.requestIdleCallback(startIdlePrefetch, {timeout: 1600});
      } else {
        idleTimeout = window.setTimeout(startIdlePrefetch, 900);
      }
    });

    return () => {
      disposed = true;
      const win = window as Window & {cancelIdleCallback?: (id: number) => void};
      if (idleHandle !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleHandle);
      }
      if (idleTimeout !== null) {
        window.clearTimeout(idleTimeout);
      }
      unsubscribePacks();
      if (botTimerRef.current !== null) window.clearTimeout(botTimerRef.current);
      if (flushDebounceRef.current !== null) window.clearTimeout(flushDebounceRef.current);
      if (drawMsgTimerRef.current !== null) window.clearTimeout(drawMsgTimerRef.current);
      if (rushAdvanceTimerRef.current !== null) window.clearTimeout(rushAdvanceTimerRef.current);
      botAbortRef.current?.abort();
      botAbortRef.current = null;
      hintAbortRef.current?.abort();
      hintAbortRef.current = null;
      registry.dispose();
      engineRegistryRef.current = null;
      client.dispose();
      botWorkerRef.current = null;
      soundEngine.dispose();
    };
  }, []);

  useEffect(() => {
    latestQueueRef.current = snapshot.syncQueue;
  }, [snapshot.syncQueue]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    soundEngine.setEnabled(snapshot.preferences.soundEnabled);
  }, [snapshot.preferences.soundEnabled]);

  useEffect(() => {
    soundEngine.setHapticsEnabled(extras.hapticsEnabled);
  }, [extras.hapticsEnabled]);

  useEffect(() => {
    const res = localStore.save(snapshot);
    if (!res.ok) {
      setStorageWarning(res.error.message);
    }
  }, [snapshot]);

  useEffect(() => {
    saveLocalExtras(extras);
  }, [extras]);

  useEffect(() => {
    saveLibraryState(library);
  }, [library]);

  useEffect(() => {
    document.documentElement.dataset.lowBattery = extras.lowBatteryMode ? 'true' : 'false';
  }, [extras.lowBatteryMode]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) {
      return;
    }
    const vv = window.visualViewport;
    const syncViewportHeight = () => {
      document.documentElement.style.setProperty(
        '--vvh',
        `${Math.round(vv.height / 0.9)}px`,
      );
    };
    syncViewportHeight();
    vv.addEventListener('resize', syncViewportHeight);
    vv.addEventListener('scroll', syncViewportHeight);
    return () => {
      vv.removeEventListener('resize', syncViewportHeight);
      vv.removeEventListener('scroll', syncViewportHeight);
    };
  }, []);

  useEffect(() => {
    document.body.dataset.state = view === 'home' ? 'title' : 'playing';
  }, [view]);

  // Clear Zen mode & mobile game sheet when leaving the Play view.
  useEffect(() => {
    if (view !== 'play') {
      if (zenMode) setZenMode(false);
      if (mobileGameSheetOpen) setMobileGameSheetOpen(false);
    }
  }, [view, zenMode, mobileGameSheetOpen]);

  // Android / WebView hardware back-button & browser back integration.
  useEffect(() => {
    return registerBackNavigationBridge(() => {
      if (paletteOpen) {
        setPaletteOpen(false);
        return true;
      }
      if (licensesOpen) {
        setLicensesOpen(false);
        return true;
      }
      if (packsOpen) {
        setPacksOpen(false);
        return true;
      }
      if (accountOpen) {
        setAccountOpen(false);
        return true;
      }
      if (pgnImportOpen) {
        setPgnImportOpen(false);
        return true;
      }
      if (phoneMenuOpen) {
        setPhoneMenuOpen(false);
        return true;
      }
      if (mobileGameSheetOpen) {
        setMobileGameSheetOpen(false);
        return true;
      }
      if (zenMode) {
        setZenMode(false);
        return true;
      }
      if (view !== 'home') {
        setView('home');
        return true;
      }
      return false;
    });
  }, [
    paletteOpen,
    licensesOpen,
    packsOpen,
    accountOpen,
    pgnImportOpen,
    phoneMenuOpen,
    mobileGameSheetOpen,
    zenMode,
    view,
  ]);

  const activeGame = useMemo<SavedGame | null>(() => {
    if (snapshot.activeGameId) {
      const found = snapshot.games.find((g) => g.id === snapshot.activeGameId);
      if (found) {
        return found;
      }
    }
    return snapshot.games.find((g) => g.status === 'in_progress') ?? null;
  }, [snapshot.activeGameId, snapshot.games]);

  const reviewGame = useMemo<SavedGame | null>(() => {
    if (externalReviewGame) {
      return externalReviewGame;
    }
    if (reviewGameId) {
      const found = snapshot.games.find((g) => g.id === reviewGameId);
      if (found) return found;
    }
    return activeGame;
  }, [externalReviewGame, reviewGameId, snapshot.games, activeGame]);

  useEffect(() => {
    activeGameIdRef.current = activeGame?.id ?? null;
    activeGameFenRef.current = activeGame?.fen ?? null;
  }, [activeGame?.id, activeGame?.fen]);

  const updateExtras = useCallback((updater: (prev: LocalExtrasState) => LocalExtrasState) => {
    setExtras((prev) => updater(prev));
  }, []);

  const clearHint = useCallback(() => {
    setHintMove(null);
    setHintSan(null);
    setIsHintLoading(false);
    setEngineError(null);
  }, []);

  const showTransientDrawMessage = useCallback((message: string) => {
    setDrawOfferMessage(message);
    if (drawMsgTimerRef.current !== null) {
      window.clearTimeout(drawMsgTimerRef.current);
    }
    drawMsgTimerRef.current = window.setTimeout(() => {
      drawMsgTimerRef.current = null;
      setDrawOfferMessage(null);
    }, 4500);
  }, []);

  const cancelBotWork = useCallback(() => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    botAbortRef.current?.abort();
    botAbortRef.current = null;
    hintAbortRef.current?.abort();
    hintAbortRef.current = null;
    botWorkerRef.current?.cancel();
    setIsBotThinking(false);
    setIsHintLoading(false);
    setIsDrawEvaluating(false);
  }, []);

  const persistGameUpdate = useCallback((nextGame: SavedGame) => {
    const now = Date.now();
    setSnapshot((prev) => {
      const exists = prev.games.some((g) => g.id === nextGame.id);
      const games = exists
        ? prev.games.map((g) => (g.id === nextGame.id ? nextGame : g))
        : [nextGame, ...prev.games].slice(0, 200);
      const syncQueue =
        firebaseRef.current.configured && userRef.current
          ? enqueueSyncItem(
              prev.syncQueue,
              {entityType: 'game', payload: nextGame},
              now,
              createId('sync'),
            )
          : prev.syncQueue;
      return {
        ...prev,
        games,
        activeGameId: nextGame.id,
        syncQueue,
      };
    });
  }, []);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K for Command Palette, z for Zen Mode, Esc to exit Zen.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (
        e.key.toLowerCase() === 'z' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        view === 'play' &&
        !accountOpen &&
        !packsOpen &&
        !licensesOpen &&
        !pgnImportOpen &&
        !paletteOpen
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          setZenMode((z) => !z);
        }
      } else if (
        e.key === 'Escape' &&
        zenMode &&
        !accountOpen &&
        !packsOpen &&
        !licensesOpen &&
        !pgnImportOpen &&
        !paletteOpen
      ) {
        e.preventDefault();
        setZenMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, zenMode, accountOpen, packsOpen, licensesOpen, pgnImportOpen, paletteOpen]);

  // Monotonic Pass & Play clock loop (pauses cleanly on modals, non-play view, or completion).
  const anyModalOpen = accountOpen || packsOpen || licensesOpen || pgnImportOpen || paletteOpen;
  useEffect(() => {
    if (
      view !== 'play' ||
      !activeGame ||
      activeGame.mode !== 'pass_and_play' ||
      activeGame.status !== 'in_progress' ||
      exhibition.active ||
      clockState.controlId === 'off' ||
      clockState.flaggedColor !== null
    ) {
      return;
    }

    if (anyModalOpen && clockState.running && !clockState.paused) {
      setClockState((prev) => pauseClock(prev, performance.now()));
      return;
    }

    if (!clockState.running || clockState.paused) {
      return;
    }

    const timer = window.setInterval(() => {
      setClockState((prev) => {
        const next = tickClock(prev, performance.now());
        if (next.running && !next.paused && next.flaggedColor === null) {
          const activeMs = next.activeColor === 'white' ? next.whiteMs : next.blackMs;
          if (activeMs < 10_000 && activeMs > 0) {
            const sec = Math.ceil(activeMs / 1000);
            if (lastLowTimeSecRef.current !== sec) {
              lastLowTimeSecRef.current = sec;
              soundEngine.playLowTime();
            }
          }
        }
        return next;
      });
    }, 100);

    return () => window.clearInterval(timer);
  }, [
    view,
    activeGame,
    exhibition.active,
    anyModalOpen,
    clockState.controlId,
    clockState.running,
    clockState.paused,
    clockState.flaggedColor,
  ]);

  // Handle flag-fall completion cleanly with insufficient-material check.
  useEffect(() => {
    if (
      !activeGame ||
      activeGame.mode !== 'pass_and_play' ||
      activeGame.status !== 'in_progress' ||
      clockState.flaggedColor === null
    ) {
      return;
    }
    const result = resolveFlagFallResult(activeGame.fen, clockState.flaggedColor);
    const nextGame: SavedGame = {
      ...activeGame,
      status: 'completed',
      result,
      version: activeGame.version + 1,
      updatedAtMs: Date.now(),
    };
    soundEngine.playError();
    persistGameUpdate(nextGame);
  }, [activeGame, clockState.flaggedColor, persistGameUpdate]);

  // Monotonic Puzzle Rush timer loop.
  useEffect(() => {
    if (!rushState || !rushState.active || rushState.finished) {
      return;
    }
    if ((anyModalOpen || view !== 'puzzles') && !rushState.paused) {
      setRushState((prev) => (prev ? togglePuzzleRushPause(prev, performance.now()) : null));
      return;
    }
    if (rushState.paused || rushState.mode !== 'timed_3m') {
      return;
    }
    const timer = window.setInterval(() => {
      setRushState((prev) => (prev ? tickPuzzleRush(prev, performance.now()) : null));
    }, 100);
    return () => window.clearInterval(timer);
  }, [rushState, anyModalOpen, view]);

  // Save Puzzle Rush personal bests whenever a run finishes.
  useEffect(() => {
    if (!rushState || !rushState.finished) {
      return;
    }
    updateExtras((prev) => {
      if (rushState.mode === 'timed_3m' && rushState.score > prev.puzzleRushBestTimed) {
        return {...prev, puzzleRushBestTimed: rushState.score};
      }
      if (rushState.mode === 'survival_3strike' && rushState.score > prev.puzzleRushBestSurvival) {
        return {...prev, puzzleRushBestSurvival: rushState.score};
      }
      return prev;
    });
  }, [rushState?.finished, rushState?.mode, rushState?.score, updateExtras]);

  const stockfishInstalled = packStates['stockfish-19-lite'].status === 'installed';
  const maiaInstalled = packStates['maia-2-blitz'].status === 'installed';
  const sfCapabilities = engineRegistryRef.current?.stockfish.getCapabilities();
  const stockfishEloMin = sfCapabilities?.eloMin ?? 1320;
  const stockfishEloMax = sfCapabilities?.eloMax ?? 3190;

  const activeEvalUsesStockfish = Boolean(
    activeGame &&
      packStates['stockfish-19-lite'].status !== 'error' &&
      (extras.engineMode === 'stockfish-19' ||
        extras.gameMetaById[activeGame.id]?.engineKind === 'stockfish-19'),
  );

  const activeEvalEngineLabel = activeEvalUsesStockfish
    ? 'Computed off-thread with Stockfish 19 Lite (GPL-3.0, UCI WASM).'
    : 'Computed off-thread with the built-in pure-TypeScript search engine.';

  // Off-thread Live Eval Bar update when visible on Play view.
  useEffect(() => {
    if (view !== 'play' || !extras.showEvalBar || !activeGame) {
      botWorkerRef.current?.cancelEval();
      setIsEvalLoading(false);
      return;
    }

    const expectedGameId = activeGame.id;
    const expectedFen = activeGame.fen;
    const controller = new AbortController();
    setIsEvalLoading(true);

    if (activeEvalUsesStockfish && engineRegistryRef.current) {
      void engineRegistryRef.current.stockfish
        .evaluatePosition(
          {
            fen: expectedFen,
            multiPv: 1,
            depth: 10,
            movetimeMs: 220,
            timeoutMs: 3_500,
          },
          controller.signal,
        )
        .then((res) => {
          if (
            controller.signal.aborted ||
            activeGameIdRef.current !== expectedGameId ||
            activeGameFenRef.current !== expectedFen
          ) {
            return;
          }
          setIsEvalLoading(false);
          if (res.ok) {
            setEvalScoreCp(res.value.scoreCp);
          }
        });
      return () => {
        controller.abort();
      };
    }

    const client = botWorkerRef.current;
    if (!client) {
      setIsEvalLoading(false);
      return;
    }
    void client.requestPositionEval(expectedFen, activeGame.pgn).then((res) => {
      if (
        controller.signal.aborted ||
        activeGameIdRef.current !== expectedGameId ||
        activeGameFenRef.current !== expectedFen
      ) {
        return;
      }
      setIsEvalLoading(false);
      if (res.ok && res.value) {
        setEvalScoreCp(res.value.scoreCp);
      }
    });
    return () => {
      controller.abort();
    };
  }, [
    view,
    extras.showEvalBar,
    activeEvalUsesStockfish,
    activeGame?.id,
    activeGame?.fen,
    activeGame?.pgn,
  ]);

  const stopExhibition = useCallback(() => {
    cancelBotWork();
    setExhibition((prev) => ({...prev, active: false, paused: false}));
  }, [cancelBotWork]);

  const handleSelectBuiltInBot = useCallback((botId: BuiltInBotId) => {
    const profile = resolveOpponentProfile({botProfileId: botId});
    setExtras((prev) => ({
      ...prev,
      selectedBotId: botId,
      engineMode: 'pure-ts',
      engineModeSetByUser: true,
    }));
    setSetupDifficulty(profile.contractDifficulty);
  }, []);

  const handleSelectCustomBot = useCallback(() => {
    setExtras((prev) => {
      const profile = buildCustomBotProfile(prev.customElo, prev.customPlaystyle);
      setSetupDifficulty(profile.contractDifficulty);
      return {
        ...prev,
        selectedBotId: 'custom',
        engineMode: 'pure-ts',
        engineModeSetByUser: true,
      };
    });
  }, []);

  const handleCustomEloChange = useCallback((elo: number) => {
    setExtras((prev) => {
      const profile = buildCustomBotProfile(elo, prev.customPlaystyle);
      setSetupDifficulty(profile.contractDifficulty);
      return {
        ...prev,
        selectedBotId: 'custom',
        engineMode: 'pure-ts',
        engineModeSetByUser: true,
        customElo: profile.estimatedElo,
      };
    });
  }, []);

  const handleCustomPlaystyleChange = useCallback((style: SliderPlaystyle) => {
    setExtras((prev) => ({
      ...prev,
      selectedBotId: 'custom',
      engineMode: 'pure-ts',
      engineModeSetByUser: true,
      customPlaystyle: style,
    }));
  }, []);

  const handleEngineModeChange = useCallback((mode: EngineKind) => {
    setExtras((prev) => ({...prev, engineMode: mode, engineModeSetByUser: true}));
    if (mode === 'stockfish-19') {
      void packManager.ensureStockfishActive();
    } else if (mode === 'maia-2') {
      if (packManager.getState('maia-2-blitz').status === 'not_installed') {
        void packManager.ensureMaia2Active();
      }
    }
  }, []);

  const handleStockfishEloChange = useCallback((elo: number) => {
    setExtras((prev) => ({
      ...prev,
      engineMode: 'stockfish-19',
      engineModeSetByUser: true,
      stockfishUncapped: false,
      stockfishElo: Math.max(1320, Math.min(3190, Math.round(elo))),
    }));
    void packManager.ensureStockfishActive();
  }, []);

  const handleStockfishUncappedChange = useCallback((uncapped: boolean) => {
    setExtras((prev) => ({
      ...prev,
      engineMode: 'stockfish-19',
      engineModeSetByUser: true,
      stockfishUncapped: uncapped,
    }));
    void packManager.ensureStockfishActive();
  }, []);

  const handleMaiaEloChange = useCallback((elo: number) => {
    setExtras((prev) => ({
      ...prev,
      engineMode: 'maia-2',
      engineModeSetByUser: true,
      maiaElo: Math.max(1100, Math.min(2000, Math.round(elo))),
    }));
  }, []);

  const handleRetryStockfish = useCallback(() => {
    void packManager.ensureStockfishActive();
  }, []);

  const handleRetryMaia = useCallback(() => {
    void packManager.ensureMaia2Active();
  }, []);

  const handleCancelMaia = useCallback(() => {
    packManager.cancelInstall('maia-2-blitz');
  }, []);

  const handleImportMaiaFile = useCallback((file: File) => {
    void packManager.importLocalOnnxPack(file);
  }, []);

  const startNewGame = useCallback(
    (
      mode: GameMode,
      difficulty: BotDifficulty,
      side: SidePreference,
      overrideClockId?: TimeControlId,
      overrideBotId?: BotSelectionId,
    ) => {
      const effectiveEngineKind: EngineKind = overrideBotId ? 'pure-ts' : extras.engineMode;
      if (mode === 'vs_bot' && effectiveEngineKind === 'maia-2' && !maiaInstalled) {
        setPacksOpen(true);
        return;
      }

      if (mode === 'vs_bot' && effectiveEngineKind === 'stockfish-19') {
        void packManager.ensureStockfishActive();
      }

      cancelBotWork();
      clearHint();
      setDrawOfferMessage(null);
      setMobileGameSheetOpen(false);
      setExhibition((prev) => ({...prev, active: false, paused: false}));
      lastLowTimeSecRef.current = null;
      const targetBotId = overrideBotId ?? extras.selectedBotId;
      const resolvedProfile = resolveOpponentProfile({
        botProfileId: targetBotId,
        difficulty,
        targetElo: extras.customElo,
        playstyle: extras.customPlaystyle,
      });
      const resolvedColor: PlayerColor =
        mode === 'vs_bot' ? resolveSidePreference(side) : 'white';
      const contractDiff: BotDifficulty =
        effectiveEngineKind === 'stockfish-19'
          ? 'master'
          : effectiveEngineKind === 'maia-2'
            ? 'club'
            : resolvedProfile.contractDifficulty;
      const record = createSavedGameRecord(activeUid, mode, resolvedColor, contractDiff);
      setOrientation(mode === 'vs_bot' ? resolvedColor : 'white');
      setSetupMode(mode);
      setSetupDifficulty(contractDiff);
      setSetupSide(side);
      setClearAnnotationsKey((k) => k + 1);
      setEvalScoreCp(0);
      const nextClockId = overrideClockId ?? timeControlId;
      setClockState(
        mode === 'pass_and_play' ? createClockState(nextClockId) : createClockState('off'),
      );
      if (mode === 'vs_bot') {
        const metaEntry =
          effectiveEngineKind === 'stockfish-19'
            ? {
                botProfileId: 'custom' as const,
                botName: 'Stockfish 19',
                targetElo: extras.stockfishUncapped ? stockfishEloMax : extras.stockfishElo,
                playstyle: 'balanced' as const,
                engineKind: 'stockfish-19' as const,
                uncapped: extras.stockfishUncapped,
              }
            : effectiveEngineKind === 'maia-2'
              ? {
                  botProfileId: 'custom' as const,
                  botName: 'Maia-2',
                  targetElo: extras.maiaElo,
                  playstyle: 'balanced' as const,
                  engineKind: 'maia-2' as const,
                  uncapped: false,
                }
              : {
                  botProfileId: resolvedProfile.id,
                  botName: resolvedProfile.name,
                  targetElo: resolvedProfile.estimatedElo,
                  playstyle: resolvedProfile.playstyle,
                  engineKind: 'pure-ts' as const,
                };
        setExtras((prev) => ({
          ...prev,
          ...(overrideBotId ? {selectedBotId: overrideBotId} : {}),
          gameMetaById: {
            ...prev.gameMetaById,
            [record.id]: metaEntry,
          },
        }));
      }
      persistGameUpdate(record);
      setView('play');
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [
      activeUid,
      cancelBotWork,
      clearHint,
      extras.customElo,
      extras.customPlaystyle,
      extras.engineMode,
      extras.maiaElo,
      extras.selectedBotId,
      extras.stockfishElo,
      extras.stockfishUncapped,
      maiaInstalled,
      persistGameUpdate,
      stockfishEloMax,
      timeControlId,
    ],
  );

  // If loaded with ?autostart=1 and no active game, create one immediately.
  useEffect(() => {
    if (view === 'play' && !activeGame) {
      startNewGame(setupMode, setupDifficulty, setupSide);
    }
  }, [view, activeGame, startNewGame, setupMode, setupDifficulty, setupSide]);

  // Space / Enter on Home starts vs Bot (or opens Pack Manager if external engine not installed).
  useEffect(() => {
    if (view !== 'home' || anyModalOpen) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT') {
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        startNewGame('vs_bot', setupDifficulty, setupSide);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, anyModalOpen, startNewGame, setupDifficulty, setupSide]);

  const flushSyncQueue = useCallback(async (explicitUser?: AuthUser | null) => {
    const bundle = firebaseRef.current;
    const targetUser = explicitUser ?? userRef.current;
    if (!bundle.configured || !targetUser || syncInFlightRef.current) {
      return;
    }
    const due = selectDueSyncItems(latestQueueRef.current, Date.now());
    if (due.length === 0) {
      return;
    }

    syncInFlightRef.current = true;
    setIsSyncing(true);
    setSyncError(null);

    try {
      const processedById = new Map<string, (typeof due)[number]>();
      for (const item of due) {
        let working = transitionSyncItem([item], item.id, 'running', Date.now());
        const runningItem = working[0];
        const pushRes = await bundle.sync.pushItem(targetUser.uid, runningItem);
        if (pushRes.ok) {
          working = transitionSyncItem(working, item.id, 'succeeded', Date.now());
        } else {
          working = transitionSyncItem(
            working,
            item.id,
            'retry_wait',
            Date.now(),
            pushRes.error.message,
            pushRes.error.retryable,
          );
          setSyncError(pushRes.error.message);
        }
        processedById.set(item.id, working[0]);
      }

      setSnapshot((prev) => ({
        ...prev,
        syncQueue: reconcileSyncQueueAfterFlush(prev.syncQueue, processedById),
      }));
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);
    }
  }, []);

  const scheduleAutoFlush = useCallback(
    (delayMs = 200, explicitUser?: AuthUser | null) => {
      if (!firebaseRef.current.configured) {
        return;
      }
      if (flushDebounceRef.current !== null) {
        window.clearTimeout(flushDebounceRef.current);
      }
      flushDebounceRef.current = window.setTimeout(() => {
        flushDebounceRef.current = null;
        void flushSyncQueue(explicitUser);
      }, delayMs);
    },
    [flushSyncQueue],
  );

  const pullAndMergeWorkspace = useCallback(async (signedInUser: AuthUser) => {
    const bundle = firebaseRef.current;
    if (!bundle.configured) {
      return;
    }
    const pulled = await bundle.sync.pullWorkspace(signedInUser.uid);
    if (!pulled.ok) {
      setSyncError(pulled.error.message);
      return;
    }
    const remoteProfile = pulled.value.profile;
    if (remoteProfile) {
      profileVersionRef.current = Math.max(profileVersionRef.current, remoteProfile.version);
      profileCreatedAtRef.current = Math.min(
        profileCreatedAtRef.current,
        remoteProfile.createdAtMs,
      );
    }

    setSnapshot((prev) => {
      const hasPendingProfile = prev.syncQueue.some(
        (item) =>
          item.entity.entityType === 'profile' &&
          item.entity.payload.uid === signedInUser.uid &&
          (item.status === 'queued' || item.status === 'retry_wait' || item.status === 'running'),
      );
      const mergedGames = mergeGames(prev.games, pulled.value.games, prev.syncQueue);
      const mergedAttempts = mergePuzzleAttempts(
        prev.puzzleAttempts,
        pulled.value.puzzleAttempts,
      );
      return {
        ...prev,
        puzzleRating: remoteProfile
          ? hasPendingProfile
            ? prev.puzzleRating
            : Math.max(prev.puzzleRating, remoteProfile.puzzleRating)
          : prev.puzzleRating,
        puzzleStreak:
          remoteProfile && !hasPendingProfile ? remoteProfile.puzzleStreak : prev.puzzleStreak,
        bestPuzzleStreak: remoteProfile
          ? Math.max(prev.bestPuzzleStreak, remoteProfile.bestPuzzleStreak)
          : prev.bestPuzzleStreak,
        preferences:
          remoteProfile && !hasPendingProfile ? remoteProfile.preferences : prev.preferences,
        games: mergedGames,
        puzzleAttempts: mergedAttempts,
      };
    });
  }, []);

  // Subscribe to real Firebase auth state once lazy bundle loads.
  useEffect(() => {
    if (!firebase.configured) {
      return;
    }
    return firebase.auth.onAuthStateChanged((nextUser) => {
      setUser(nextUser);
      userRef.current = nextUser;
      if (!nextUser) {
        pulledUidRef.current = null;
        return;
      }
      if (pulledUidRef.current !== nextUser.uid) {
        pulledUidRef.current = nextUser.uid;
        void (async () => {
          await pullAndMergeWorkspace(nextUser);
          scheduleAutoFlush(150, nextUser);
        })();
      }
    });
  }, [firebase, pullAndMergeWorkspace, scheduleAutoFlush]);

  // Auto-flush queued mutations whenever browser connectivity returns.
  useEffect(() => {
    if (!firebase.configured) {
      return;
    }
    const handleOnline = () => {
      if (userRef.current) {
        scheduleAutoFlush(250, userRef.current);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [firebase.configured, scheduleAutoFlush]);

  // Execute move on active game (shared by human, bot, and exhibition workers).
  const commitMoveOnGame = useCallback(
    (game: SavedGame, from: Square, to: Square, promotion?: PieceSymbol): SavedGame | null => {
      const chess = new Chess();
      if (game.moveCount > 0 && game.pgn.trim().length > 0) {
        try {
          chess.loadPgn(game.pgn);
        } catch {
          chess.load(game.fen);
        }
      } else {
        chess.load(game.fen);
      }

      const applied = applyMoveFromFen(chess.fen(), from, to, promotion);
      if (!applied) {
        return null;
      }
      chess.move(applied.move.san);

      const nextFen = chess.fen();
      const nextPgn = chess.pgn();
      const outcome = getGameOutcome(nextFen, nextPgn);
      const inCheck = getKingInCheckSquare(nextFen) !== null;
      const isCastle = applied.move.flags.includes('k') || applied.move.flags.includes('q');

      if (outcome.isOver) {
        soundEngine.playWin();
      } else if (inCheck) {
        soundEngine.playCheck();
      } else if (applied.move.promotion) {
        soundEngine.playPromotion();
      } else if (isCastle) {
        soundEngine.playCastle();
      } else if (applied.move.captured) {
        soundEngine.playCapture();
      } else {
        soundEngine.playMove();
      }

      return {
        ...game,
        fen: nextFen,
        pgn: nextPgn,
        moveCount: game.moveCount + 1,
        status: outcome.isOver ? 'completed' : 'in_progress',
        result: outcome.isOver ? outcome.result : 'none',
        version: game.version + 1,
        updatedAtMs: Date.now(),
      };
    },
    [],
  );

  // Schedule off-thread bot search for vs_bot mode (Pure-TS, Stockfish 19, or Maia-2) OR Exhibition mode.
  useEffect(() => {
    if (view !== 'play' || !activeGame || activeGame.status !== 'in_progress') {
      if (exhibition.active && activeGame?.status !== 'in_progress') {
        setExhibition((prev) => ({...prev, active: false, paused: false}));
      }
      cancelBotWork();
      return;
    }

    const turnColor = getTurnColor(activeGame.fen);
    const activeMeta = extras.gameMetaById[activeGame.id];
    let targetProfile = resolveOpponentProfile({
      botProfileId: activeMeta?.botProfileId,
      difficulty: activeGame.botDifficulty ?? 'casual',
      targetElo: activeMeta?.targetElo,
      playstyle: activeMeta?.playstyle,
    });
    let activeEngineKind: EngineKind = activeMeta?.engineKind ?? 'pure-ts';
    let delayMs = 260;

    if (exhibition.active) {
      if (exhibition.paused && exhibitionStepNonce === 0) {
        return;
      }
      const seatBotId = turnColor === 'white' ? exhibition.whiteBot : exhibition.blackBot;
      targetProfile = resolveOpponentProfile({botProfileId: seatBotId});
      activeEngineKind = 'pure-ts';
      delayMs = exhibition.paused ? 40 : EXHIBITION_PACE_MS[exhibition.pace];
    } else if (activeGame.mode === 'vs_bot' && turnColor !== activeGame.playerColor) {
      delayMs = activeEngineKind === 'pure-ts' ? 240 : 180;
    } else {
      return;
    }

    const currentGame = activeGame;
    const expectedGameId = currentGame.id;
    const expectedFen = currentGame.fen;
    const seed = botSeedRef.current++;
    const abortController = new AbortController();
    botAbortRef.current?.abort();
    botAbortRef.current = abortController;

    setIsBotThinking(true);
    setEngineError(null);

    botTimerRef.current = window.setTimeout(() => {
      botTimerRef.current = null;
      if (abortController.signal.aborted) {
        setIsBotThinking(false);
        return;
      }

      if (activeEngineKind === 'stockfish-19' || activeEngineKind === 'maia-2') {
        const registry = engineRegistryRef.current;
        if (!registry) {
          setIsBotThinking(false);
          return;
        }
        const provider = registry.getProvider(activeEngineKind);
        void provider
          .chooseMove(
            {
              fen: expectedFen,
              historyPgn: currentGame.pgn,
              difficulty: targetProfile.contractDifficulty,
              targetElo:
                activeMeta?.targetElo ??
                (activeEngineKind === 'stockfish-19' ? extras.stockfishElo : extras.maiaElo),
              uncapped: Boolean(activeMeta?.uncapped),
              movetimeMs: activeMeta?.uncapped ? 800 : 550,
              seed,
            },
            abortController.signal,
          )
          .then((res) => {
            if (
              abortController.signal.aborted ||
              activeGameIdRef.current !== expectedGameId ||
              activeGameFenRef.current !== expectedFen
            ) {
              return;
            }
            if (!res.ok) {
              if (res.error.code !== 'ABORTED') {
                setEngineError(res.error.message);
              }
              setIsBotThinking(false);
              return;
            }
            if (res.value) {
              const updated = commitMoveOnGame(
                currentGame,
                res.value.from as Square,
                res.value.to as Square,
                res.value.promotion,
              );
              if (updated) {
                persistGameUpdate(updated);
              }
            }
            setIsBotThinking(false);
          });
        return;
      }

      const client = botWorkerRef.current;
      if (!client) {
        setIsBotThinking(false);
        return;
      }
      void client
        .requestBotMove(
          expectedFen,
          targetProfile.contractDifficulty,
          seed,
          currentGame.pgn,
          {
            botProfileId: targetProfile.id,
            targetElo: targetProfile.estimatedElo,
            playstyle: targetProfile.playstyle,
          },
        )
        .then((res) => {
          if (
            abortController.signal.aborted ||
            activeGameIdRef.current !== expectedGameId ||
            activeGameFenRef.current !== expectedFen
          ) {
            return;
          }
          if (!res.ok) {
            setEngineError(res.error.message);
            setIsBotThinking(false);
            return;
          }
          const choice = res.value;
          if (choice) {
            const updated = commitMoveOnGame(
              currentGame,
              choice.from as Square,
              choice.to as Square,
              choice.promotion,
            );
            if (updated) {
              persistGameUpdate(updated);
            }
          }
          setIsBotThinking(false);
          if (exhibitionStepNonce > 0) {
            setExhibitionStepNonce(0);
          }
        });
    }, delayMs);

    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
      abortController.abort();
      if (botAbortRef.current === abortController) {
        botAbortRef.current = null;
      }
    };
  }, [
    view,
    activeGame,
    extras.gameMetaById,
    extras.maiaElo,
    extras.stockfishElo,
    exhibition.active,
    exhibition.paused,
    exhibition.whiteBot,
    exhibition.blackBot,
    exhibition.pace,
    exhibitionStepNonce,
    commitMoveOnGame,
    persistGameUpdate,
    cancelBotWork,
  ]);

  function handlePlayerMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (!activeGame || activeGame.status !== 'in_progress' || isBotThinking || exhibition.active) {
      return;
    }
    if (activeGame.mode === 'vs_bot' && getTurnColor(activeGame.fen) !== activeGame.playerColor) {
      return;
    }
    const updated = commitMoveOnGame(activeGame, from, to, promotion);
    if (!updated) {
      return;
    }
    clearHint();
    setDrawOfferMessage(null);
    if (activeGame.mode === 'pass_and_play' && clockState.controlId !== 'off') {
      const now = performance.now();
      if (updated.status !== 'in_progress') {
        setClockState((prev) => pauseClock(prev, now));
      } else {
        setClockState((prev) => switchClockTurn(prev, now, getTurnColor(updated.fen)));
      }
    }
    persistGameUpdate(updated);
  }

  function handleRequestHint() {
    if (
      !activeGame ||
      activeGame.status !== 'in_progress' ||
      isBotThinking ||
      isHintLoading ||
      exhibition.active
    ) {
      return;
    }

    const expectedGameId = activeGame.id;
    const expectedFen = activeGame.fen;
    hintAbortRef.current?.abort();
    const controller = new AbortController();
    hintAbortRef.current = controller;

    setIsHintLoading(true);
    setEngineError(null);
    setHintMove(null);
    setHintSan(null);

    if (activeEvalUsesStockfish && engineRegistryRef.current) {
      void engineRegistryRef.current.stockfish
        .evaluatePosition(
          {
            fen: expectedFen,
            multiPv: 1,
            depth: 11,
            movetimeMs: 420,
            timeoutMs: 4_000,
          },
          controller.signal,
        )
        .then((res) => {
          if (
            controller.signal.aborted ||
            activeGameIdRef.current !== expectedGameId ||
            activeGameFenRef.current !== expectedFen
          ) {
            return;
          }
          setIsHintLoading(false);
          if (!res.ok) {
            if (res.error.code !== 'ABORTED') {
              setEngineError(res.error.message);
            }
            return;
          }
          if (res.value.bestMoveUci) {
            setHintMove({
              from: res.value.bestMoveUci.slice(0, 2) as Square,
              to: res.value.bestMoveUci.slice(2, 4) as Square,
            });
            setHintSan(res.value.bestMoveSan ?? res.value.bestMoveUci);
            updateExtras((prev) => ({
              ...prev,
              hintsByGame: {
                ...prev.hintsByGame,
                [expectedGameId]: (prev.hintsByGame[expectedGameId] ?? 0) + 1,
              },
            }));
          }
        });
      return;
    }

    const client = botWorkerRef.current;
    if (!client) {
      setIsHintLoading(false);
      return;
    }

    void client.requestHintMove(expectedFen, activeGame.pgn).then((res) => {
      if (
        controller.signal.aborted ||
        activeGameIdRef.current !== expectedGameId ||
        activeGameFenRef.current !== expectedFen
      ) {
        return;
      }
      setIsHintLoading(false);
      if (!res.ok) {
        setEngineError(res.error.message);
        return;
      }
      if (res.value) {
        setHintMove({
          from: res.value.from as Square,
          to: res.value.to as Square,
        });
        setHintSan(res.value.san);
        updateExtras((prev) => ({
          ...prev,
          hintsByGame: {
            ...prev.hintsByGame,
            [expectedGameId]: (prev.hintsByGame[expectedGameId] ?? 0) + 1,
          },
        }));
      }
    });
  }

  function handleOfferDraw() {
    if (
      !activeGame ||
      activeGame.mode !== 'vs_bot' ||
      activeGame.status !== 'in_progress' ||
      exhibition.active ||
      isDrawEvaluating
    ) {
      return;
    }
    const client = botWorkerRef.current;
    if (!client) return;

    const expectedGameId = activeGame.id;
    const expectedFen = activeGame.fen;
    const botColor: PlayerColor = activeGame.playerColor === 'white' ? 'black' : 'white';

    setIsDrawEvaluating(true);
    void client
      .requestDrawVerdict(expectedFen, activeGame.pgn, botColor)
      .then((res) => {
        if (
          activeGameIdRef.current !== expectedGameId ||
          activeGameFenRef.current !== expectedFen
        ) {
          return;
        }
        setIsDrawEvaluating(false);
        if (!res.ok || !res.value) {
          showTransientDrawMessage('Draw evaluation unavailable right now.');
          return;
        }
        if (res.value.accepted) {
          soundEngine.playWin();
          persistGameUpdate({
            ...activeGame,
            status: 'completed',
            result: 'draw',
            version: activeGame.version + 1,
            updatedAtMs: Date.now(),
          });
          showTransientDrawMessage(res.value.reason);
        } else {
          showTransientDrawMessage(res.value.reason);
        }
      });
  }

  function handleUndo() {
    if (!activeGame || activeGame.status !== 'in_progress' || exhibition.active) {
      return;
    }
    cancelBotWork();
    clearHint();
    setDrawOfferMessage(null);
    if (!activeGame.pgn.trim()) {
      return;
    }
    const chess = new Chess();
    try {
      chess.loadPgn(activeGame.pgn);
    } catch {
      return;
    }
    const pliesToUndo =
      activeGame.mode === 'vs_bot' &&
      getTurnColor(activeGame.fen) === activeGame.playerColor &&
      chess.history().length >= 2
        ? 2
        : 1;
    for (let i = 0; i < pliesToUndo; i += 1) {
      chess.undo();
    }
    const nextGame: SavedGame = {
      ...activeGame,
      fen: chess.fen(),
      pgn: chess.pgn(),
      moveCount: chess.history().length,
      version: activeGame.version + 1,
      updatedAtMs: Date.now(),
    };
    if (activeGame.mode === 'pass_and_play' && clockState.controlId !== 'off') {
      setClockState((prev) => ({
        ...prev,
        activeColor: getTurnColor(nextGame.fen),
        lastTickMs: prev.running && !prev.paused ? performance.now() : null,
      }));
    }
    setClearAnnotationsKey((k) => k + 1);
    persistGameUpdate(nextGame);
  }

  function handleResign() {
    if (!activeGame || activeGame.status !== 'in_progress' || exhibition.active) {
      return;
    }
    cancelBotWork();
    clearHint();
    const loserColor =
      activeGame.mode === 'vs_bot' ? activeGame.playerColor : getTurnColor(activeGame.fen);
    const winner = loserColor === 'white' ? 'black' : 'white';
    const nextGame: SavedGame = {
      ...activeGame,
      status: 'abandoned',
      result: winner,
      version: activeGame.version + 1,
      updatedAtMs: Date.now(),
    };
    setClockState((prev) => pauseClock(prev, performance.now()));
    soundEngine.playError();
    persistGameUpdate(nextGame);
  }

  function handleBranchFromPly(ply: number) {
    if (!activeGame) {
      return;
    }
    cancelBotWork();
    clearHint();
    setExhibition((prev) => ({...prev, active: false, paused: false}));
    let chess: Chess;
    try {
      const {records, startFen} = extractMovesFromPgn(activeGame.pgn);
      chess = new Chess(startFen);
      for (const rec of records.slice(0, ply)) {
        chess.move(rec.san);
      }
    } catch {
      return;
    }
    const branched = createSavedGameRecord(activeUid, 'pass_and_play', 'white', null, {
      fen: chess.fen(),
      pgn: chess.pgn(),
      moveCount: chess.history().length,
    });
    setOrientation('white');
    setClockState(createClockState('off'));
    setClearAnnotationsKey((k) => k + 1);
    persistGameUpdate(branched);
  }

  function handleLaunchFromFen(
    fen: string,
    mode: 'vs_bot' | 'pass_and_play',
    difficulty: BotDifficulty,
    playerColor: PlayerColor,
    botProfileId?: BotSelectionId,
  ) {
    cancelBotWork();
    clearHint();
    setExhibition((prev) => ({...prev, active: false, paused: false}));
    const chess = new Chess(fen);
    const resolved = resolveOpponentProfile({
      botProfileId: botProfileId ?? extras.selectedBotId,
      difficulty,
      targetElo: extras.customElo,
      playstyle: extras.customPlaystyle,
    });
    const nextGame = createSavedGameRecord(
      activeUid,
      mode,
      playerColor,
      mode === 'vs_bot' ? resolved.contractDifficulty : null,
      {
        fen: chess.fen(),
        pgn: chess.pgn(),
        moveCount: 0,
      },
    );
    setOrientation(playerColor);
    setSetupMode(mode);
    setSetupDifficulty(resolved.contractDifficulty);
    setClockState(createClockState('off'));
    setClearAnnotationsKey((k) => k + 1);
    if (mode === 'vs_bot') {
      updateExtras((prev) => ({
        ...prev,
        ...(botProfileId ? {selectedBotId: botProfileId} : {}),
        gameMetaById: {
          ...prev.gameMetaById,
          [nextGame.id]: {
            botProfileId: resolved.id,
            botName: resolved.name,
            targetElo: resolved.estimatedElo,
            playstyle: resolved.playstyle,
          },
        },
      }));
    }
    persistGameUpdate(nextGame);
    setView('play');
  }

  function handleStartExhibition(whiteBot: BuiltInBotId, blackBot: BuiltInBotId) {
    cancelBotWork();
    clearHint();
    setDrawOfferMessage(null);
    const record = createSavedGameRecord(activeUid, 'pass_and_play', 'white', null);
    setOrientation('white');
    setClockState(createClockState('off'));
    setClearAnnotationsKey((k) => k + 1);
    setExhibition({
      active: true,
      paused: false,
      whiteBot,
      blackBot,
      pace: exhibition.pace,
    });
    setExhibitionStepNonce(0);
    persistGameUpdate(record);
    setView('play');
  }

  function handleImportPgn(imported: ImportedPgnGame, mode: GameMode) {
    cancelBotWork();
    clearHint();
    setExhibition((prev) => ({...prev, active: false, paused: false}));
    const resolvedColor: PlayerColor = mode === 'vs_bot' ? getTurnColor(imported.fen) : 'white';
    const resolved = resolveOpponentProfile({
      botProfileId: extras.selectedBotId,
      difficulty: setupDifficulty,
      targetElo: extras.customElo,
      playstyle: extras.customPlaystyle,
    });
    const nextGame = createSavedGameRecord(
      activeUid,
      mode,
      resolvedColor,
      mode === 'vs_bot' ? resolved.contractDifficulty : null,
      {
        fen: imported.fen,
        pgn: imported.pgn,
        moveCount: imported.moveCount,
        status: imported.isComplete ? 'completed' : 'in_progress',
        result: imported.result,
      },
    );
    setOrientation(mode === 'vs_bot' ? resolvedColor : 'white');
    setClockState(createClockState('off'));
    setClearAnnotationsKey((k) => k + 1);
    if (mode === 'vs_bot') {
      updateExtras((prev) => ({
        ...prev,
        gameMetaById: {
          ...prev.gameMetaById,
          [nextGame.id]: {
            botProfileId: resolved.id,
            botName: resolved.name,
            targetElo: resolved.estimatedElo,
            playstyle: resolved.playstyle,
          },
        },
      }));
    }
    persistGameUpdate(nextGame);
    setView('play');
  }

  function handleCopyActivePgn() {
    if (!activeGame?.pgn) return;
    void navigator.clipboard
      ?.writeText(activeGame.pgn)
      .then(() => {
        setCopiedPgn(true);
        window.setTimeout(() => setCopiedPgn(false), 1500);
      })
      .catch(() => undefined);
  }

  function handleDownloadActivePgn() {
    if (!activeGame?.pgn) return;
    const content = buildExportPgn(activeGame);
    const blob = new Blob([content], {type: 'application/x-chess-pgn;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `levis-rook-${activeGame.id}.pgn`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    updateExtras((prev) => (prev.hasExportedPgn ? prev : {...prev, hasExportedPgn: true}));
  }

  function handleToggleClockPause() {
    const now = performance.now();
    setClockState((prev) => {
      if (prev.controlId === 'off' || prev.flaggedColor !== null) {
        return prev;
      }
      if (!prev.running || prev.paused) {
        return startOrResumeClock(prev, now);
      }
      return pauseClock(prev, now);
    });
  }

  function handleResumeGame(gameId: string) {
    cancelBotWork();
    clearHint();
    setExhibition((prev) => ({...prev, active: false, paused: false}));
    const target = snapshot.games.find((g) => g.id === gameId);
    if (!target) return;
    setOrientation(target.mode === 'vs_bot' ? target.playerColor : 'white');
    setClockState(createClockState('off'));
    setClearAnnotationsKey((k) => k + 1);
    setSnapshot((prev) => ({...prev, activeGameId: target.id}));
    setView('play');
  }

  function handleOpenReview(gameId: string) {
    cancelBotWork();
    setExternalReviewGame(null);
    setReviewGameId(gameId);
    setView('review');
  }

  function handleOpenDatabaseReview(record: StoredGameRecord) {
    cancelBotWork();
    const mappedResult =
      record.result === '1-0'
        ? 'white'
        : record.result === '0-1'
          ? 'black'
          : record.result === '1/2-1/2'
            ? 'draw'
            : 'none';
    setExternalReviewGame(
      createSavedGameRecord(activeUid, 'pass_and_play', 'white', null, {
        id: record.id,
        pgn: record.pgn,
        moveCount: record.moveCount,
        status: mappedResult === 'none' ? 'in_progress' : 'completed',
        result: mappedResult,
      }),
    );
    setView('review');
  }

  function handleOpenAnalyzePgn(pgn: string, title = 'Analysis Board') {
    cancelBotWork();
    setAnalyzeSeed({title, tree: null, pgn, studyTarget: null});
    setView('analyze');
  }

  function handleOpenAnalyzeFen(fen: string, title = 'Analysis Position') {
    cancelBotWork();
    setAnalyzeSeed({title, tree: createMoveTree(fen), pgn: null, studyTarget: null});
    setView('analyze');
  }

  function handleSaveTreeToStudy(
    title: string,
    tree: MoveTree,
    target?: {studyId: string; chapterId: string} | null,
  ) {
    setLibrary((prev) => {
      if (target) {
        const nextStudies = prev.studies.map((s) =>
          s.id === target.studyId
            ? {
                ...s,
                updatedAtMs: Date.now(),
                chapters: s.chapters.map((c) =>
                  c.id === target.chapterId ? {...c, tree, updatedAtMs: Date.now()} : c,
                ),
              }
            : s,
        );
        return {...prev, studies: nextStudies};
      }
      const chapter = createEmptyChapter(title, tree.initialFen, tree);
      const study = createEmptyStudy(title, 'Saved from Levi\'s Rook workspace', chapter);
      return {...prev, studies: [study, ...prev.studies].slice(0, 40)};
    });
    setView('studies');
  }

  function handleAddDbRecordToStudy(record: StoredGameRecord) {
    handleOpenAnalyzePgn(record.pgn, `${record.white} vs ${record.black}`);
  }

  function handleToggleArchiveGame(gameId: string) {
    updateExtras((prev) => {
      const exists = prev.archivedGameIds.includes(gameId);
      return {
        ...prev,
        archivedGameIds: exists
          ? prev.archivedGameIds.filter((id) => id !== gameId)
          : [...prev.archivedGameIds, gameId],
      };
    });
  }

  function handleDeleteGame(gameId: string) {
    if (snapshot.activeGameId === gameId) {
      cancelBotWork();
      clearHint();
    }
    setSnapshot((prev) => ({
      ...prev,
      games: prev.games.filter((g) => g.id !== gameId),
      activeGameId: prev.activeGameId === gameId ? null : prev.activeGameId,
    }));
    updateExtras((prev) => {
      const nextMeta = {...prev.gameMetaById};
      delete nextMeta[gameId];
      return {
        ...prev,
        gameMetaById: nextMeta,
        archivedGameIds: prev.archivedGameIds.filter((id) => id !== gameId),
      };
    });
  }

  // Puzzle handlers (always apply setup move first via startPuzzleSession!)
  function openPuzzleByIndex(idx: number) {
    const normalized =
      ((idx % STARTER_PUZZLES.length) + STARTER_PUZZLES.length) % STARTER_PUZZLES.length;
    setPuzzleIndex(normalized);
    setPuzzleSession(startPuzzleSession(STARTER_PUZZLES[normalized], Date.now()));
    setLastRatingDelta(null);
  }

  function openPuzzleById(id: string) {
    const idx = STARTER_PUZZLES.findIndex((p) => p.id === id);
    if (idx >= 0) {
      openPuzzleByIndex(idx);
    }
  }

  function handleStartRush(mode: PuzzleRushMode) {
    if (rushAdvanceTimerRef.current !== null) {
      window.clearTimeout(rushAdvanceTimerRef.current);
      rushAdvanceTimerRef.current = null;
    }
    const next = createPuzzleRushState(mode, performance.now(), Date.now());
    setRushState(next);
    openPuzzleById(next.deckIds[0]);
  }

  function handleStopRush() {
    if (rushAdvanceTimerRef.current !== null) {
      window.clearTimeout(rushAdvanceTimerRef.current);
      rushAdvanceTimerRef.current = null;
    }
    setRushState(null);
  }

  function handlePuzzleMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (rushState && (rushState.finished || rushState.paused)) {
      return;
    }
    const uci = `${from}${to}${promotion ?? ''}`;
    const outcome = submitPuzzleMove(puzzleSession, uci);
    setPuzzleSession(outcome.nextState);

    if (!outcome.accepted) {
      soundEngine.playPuzzleFailed();
      if (rushState && rushState.active && !rushState.finished) {
        const nextRush = recordPuzzleRushOutcome(rushState, false);
        setRushState(nextRush);
        if (!nextRush.finished) {
          rushAdvanceTimerRef.current = window.setTimeout(() => {
            rushAdvanceTimerRef.current = null;
            openPuzzleById(nextRush.deckIds[nextRush.deckIndex]);
          }, 420);
        }
        return;
      }
      if (!puzzleSession.hadMistake) {
        const ratingUpdate = computePuzzleRatingUpdate(
          snapshot.puzzleRating,
          puzzleSession.puzzle.rating,
          false,
          snapshot.puzzleStreak,
          snapshot.bestPuzzleStreak,
        );
        const now = Date.now();
        const attempt: PuzzleAttempt = {
          id: createId('att'),
          uid: activeUid,
          puzzleId: puzzleSession.puzzle.id,
          solved: false,
          ratingBefore: ratingUpdate.ratingBefore,
          ratingAfter: ratingUpdate.ratingAfter,
          durationMs: Math.max(0, Math.min(86400000, now - puzzleSession.startedAtMs)),
          idempotencyKey: `pz:${activeUid}:${puzzleSession.puzzle.id}:${now}`,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          attemptedAtMs: now,
        };
        setLastRatingDelta(ratingUpdate.delta);
        setSnapshot((prev) => ({
          ...prev,
          puzzleRating: ratingUpdate.ratingAfter,
          puzzleStreak: ratingUpdate.nextStreak,
          bestPuzzleStreak: ratingUpdate.nextBestStreak,
          puzzleAttempts: [attempt, ...prev.puzzleAttempts].slice(0, 500),
          syncQueue:
            firebaseRef.current.configured && userRef.current
              ? enqueueSyncItem(
                  prev.syncQueue,
                  {entityType: 'puzzleAttempt', payload: attempt},
                  now,
                  createId('sync'),
                )
              : prev.syncQueue,
        }));
      }
      return;
    }

    if (outcome.solved) {
      soundEngine.playPuzzleSolved();
      const solvedCleanly = !outcome.nextState.hadMistake;
      const now = Date.now();

      if (rushState && rushState.active && !rushState.finished) {
        const nextRush = recordPuzzleRushOutcome(rushState, true);
        setRushState(nextRush);
        rushAdvanceTimerRef.current = window.setTimeout(() => {
          rushAdvanceTimerRef.current = null;
          if (!nextRush.finished) {
            openPuzzleById(nextRush.deckIds[nextRush.deckIndex]);
          }
        }, 380);
      }

      // Daily Puzzle streak check
      const todayKey = getUtcDateKey();
      const daily = getDailyPuzzle(todayKey);
      if (solvedCleanly && puzzleSession.puzzle.id === daily.puzzle.id) {
        updateExtras((prev) => {
          if (prev.dailyLastCompletedDate === todayKey) {
            return prev;
          }
          const yesterday = getPreviousUtcDateKey(todayKey);
          const nextDailyStreak =
            prev.dailyLastCompletedDate === yesterday ? prev.dailyPuzzleStreak + 1 : 1;
          return {
            ...prev,
            dailyPuzzleStreak: nextDailyStreak,
            dailyLastCompletedDate: todayKey,
          };
        });
      }

      setSnapshot((prev) => {
        const solvedPuzzleIds = prev.solvedPuzzleIds.includes(puzzleSession.puzzle.id)
          ? prev.solvedPuzzleIds
          : [...prev.solvedPuzzleIds, puzzleSession.puzzle.id];
        if (!solvedCleanly || rushState) {
          return {...prev, solvedPuzzleIds};
        }
        const ratingUpdate = computePuzzleRatingUpdate(
          prev.puzzleRating,
          puzzleSession.puzzle.rating,
          true,
          prev.puzzleStreak,
          prev.bestPuzzleStreak,
        );
        const attempt: PuzzleAttempt = {
          id: createId('att'),
          uid: activeUid,
          puzzleId: puzzleSession.puzzle.id,
          solved: true,
          ratingBefore: ratingUpdate.ratingBefore,
          ratingAfter: ratingUpdate.ratingAfter,
          durationMs: Math.max(0, Math.min(86400000, now - puzzleSession.startedAtMs)),
          idempotencyKey: `pz:${activeUid}:${puzzleSession.puzzle.id}:${now}`,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          attemptedAtMs: now,
        };
        setLastRatingDelta(ratingUpdate.delta);
        return {
          ...prev,
          puzzleRating: ratingUpdate.ratingAfter,
          puzzleStreak: ratingUpdate.nextStreak,
          bestPuzzleStreak: ratingUpdate.nextBestStreak,
          solvedPuzzleIds,
          puzzleAttempts: [attempt, ...prev.puzzleAttempts].slice(0, 500),
          syncQueue:
            firebaseRef.current.configured && userRef.current
              ? enqueueSyncItem(
                  prev.syncQueue,
                  {entityType: 'puzzleAttempt', payload: attempt},
                  now,
                  createId('sync'),
                )
              : prev.syncQueue,
        };
      });
    } else {
      soundEngine.playMove();
    }
  }

  function handleUpdatePreferences(patch: Partial<UserPreferences>) {
    const now = Date.now();
    setSnapshot((prev) => {
      const nextPreferences: UserPreferences = {...prev.preferences, ...patch};
      const currentUser = userRef.current;
      if (!firebaseRef.current.configured || !currentUser) {
        return {
          ...prev,
          preferences: nextPreferences,
        };
      }

      const maxQueuedProfileVersion = prev.syncQueue.reduce((max, item) => {
        if (item.entity.entityType === 'profile' && item.entity.payload.uid === currentUser.uid) {
          return Math.max(max, item.entity.payload.version);
        }
        return max;
      }, profileVersionRef.current);
      const nextVersion = maxQueuedProfileVersion + 1;
      profileVersionRef.current = nextVersion;

      const profilePayload: UserProfile = {
        uid: currentUser.uid,
        displayName: currentUser.displayName ? currentUser.displayName.slice(0, 80) : null,
        photoUrl: currentUser.photoUrl ? currentUser.photoUrl.slice(0, 512) : null,
        puzzleRating: prev.puzzleRating,
        puzzleStreak: prev.puzzleStreak,
        bestPuzzleStreak: prev.bestPuzzleStreak,
        preferences: nextPreferences,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        version: nextVersion,
        createdAtMs: profileCreatedAtRef.current,
        updatedAtMs: now,
      };

      return {
        ...prev,
        preferences: nextPreferences,
        syncQueue: enqueueSyncItem(
          prev.syncQueue,
          {entityType: 'profile', payload: profilePayload},
          now,
          createId('sync'),
        ),
      };
    });
  }

  function handleThemeChange(displayTheme: ExtendedBoardTheme) {
    updateExtras((prev) => ({...prev, displayTheme}));
    handleUpdatePreferences({boardTheme: mapDisplayThemeToCloudTheme(displayTheme)});
  }

  async function ensureFirebaseReady(): Promise<FirebaseBundle> {
    if (firebaseRef.current.configured) {
      return firebaseRef.current;
    }
    const loaded = await loadFirebaseBundle();
    setFirebase(loaded);
    firebaseRef.current = loaded;
    return loaded;
  }

  async function handleSignIn() {
    setSyncError(null);
    const bundle = await ensureFirebaseReady();
    const res = await bundle.auth.signInWithGoogle();
    if (!res.ok) {
      setSyncError(res.error.message);
      return;
    }
    const signedInUser = res.value;
    setUser(signedInUser);
    userRef.current = signedInUser;
    pulledUidRef.current = signedInUser.uid;
    await pullAndMergeWorkspace(signedInUser);
    scheduleAutoFlush(150, signedInUser);
  }

  async function handleSignOut() {
    const res = await firebaseRef.current.auth.signOut();
    if (!res.ok) {
      setSyncError(res.error.message);
      return;
    }
    pulledUidRef.current = null;
    userRef.current = null;
    setUser(null);
    setSyncError(null);
  }

  async function handleDeleteAccount() {
    if (!user || isDeletingAccount) return;
    setIsDeletingAccount(true);
    setSyncError(null);
    try {
      const bundle = await ensureFirebaseReady();
      const reauthRes = await bundle.auth.reauthenticateWithGoogle();
      if (!reauthRes.ok) {
        setSyncError(reauthRes.error.message);
        return;
      }

      const dataRes = await bundle.sync.deleteUserCloudData(user.uid);
      if (!dataRes.ok) {
        setSyncError(dataRes.error.message);
        return;
      }

      const authRes = await bundle.auth.deleteCurrentAccount();
      if (!authRes.ok) {
        if (authRes.error.code === 'AUTH_REQUIRES_RECENT_LOGIN') {
          setSyncError(
            'Your session expired before deletion finished. Please click Confirm Delete again to re-authenticate.',
          );
        } else {
          setSyncError(authRes.error.message);
        }
        return;
      }

      pulledUidRef.current = null;
      userRef.current = null;
      setUser(null);
      localStore.clear();
      clearLocalExtras();
      setExtras({...DEFAULT_LOCAL_EXTRAS});
      setSnapshot(createInitialLocalSnapshot());
      setAccountOpen(false);
    } finally {
      setIsDeletingAccount(false);
    }
  }

  function handleClearLocalData() {
    cancelBotWork();
    clearHint();
    stopExhibition();
    handleStopRush();
    localStore.clear();
    clearLocalExtras();
    clearLibraryState();
    setExtras({...DEFAULT_LOCAL_EXTRAS});
    setLibrary({version: 1, folders: [], games: [], studies: []});
    setSnapshot(createInitialLocalSnapshot());
    setClockState(createClockState('off'));
    setPuzzleIndex(0);
    setPuzzleSession(startPuzzleSession(STARTER_PUZZLES[0], Date.now()));
    setLastRatingDelta(null);
    setStorageWarning(null);
    setClearAnnotationsKey((k) => k + 1);
    setView('home');
    setAccountOpen(false);
  }

  const workspaceStats = useMemo(
    () =>
      computeWorkspaceStats(snapshot.games, snapshot.puzzleAttempts, {
        hintsByGame: extras.hintsByGame,
        openingMastery: extras.openingMastery,
        endgameCompletions: extras.endgameCompletions,
        bestPuzzleStreak: snapshot.bestPuzzleStreak,
        hasExportedPgn: extras.hasExportedPgn,
        gameMetaById: extras.gameMetaById,
      }),
    [snapshot, extras],
  );

  const commandActions = useMemo<readonly CommandPaletteAction[]>(() => {
    const botActions: CommandPaletteAction[] = EXTENDED_BOT_PROFILES.map((bot) => ({
      id: `new-bot-${bot.id}`,
      group: 'Bot',
      label: `Play vs ${bot.name} (${bot.ratingLabel}, ${bot.playstyleLabel})`,
      onSelect: () => startNewGame('vs_bot', bot.contractDifficulty, setupSide, undefined, bot.id),
    }));

    const actions: CommandPaletteAction[] = [
      {id: 'nav-home', group: 'View', label: 'Home', onSelect: () => setView('home')},
      {
        id: 'nav-play',
        group: 'View',
        label: 'Play Active Board',
        onSelect: () => {
          if (!activeGame) startNewGame(setupMode, setupDifficulty, setupSide);
          else setView('play');
        },
      },
      {id: 'nav-analyze', group: 'View', label: 'Analyze Board (Variations & Multi-PV)', onSelect: () => setView('analyze')},
      {id: 'nav-puzzles', group: 'View', label: 'Rated Puzzles & Rush', onSelect: () => setView('puzzles')},
      {id: 'nav-training', group: 'View', label: 'Opening Trainer & Endgames', onSelect: () => setView('training')},
      {id: 'nav-database', group: 'View', label: 'Game Database (Multi-PGN)', onSelect: () => setView('database')},
      {id: 'nav-studies', group: 'View', label: 'Study Notebooks', onSelect: () => setView('studies')},
      {id: 'nav-clock', group: 'Tool', label: 'Standalone OTB Clock', onSelect: () => setView('clock')},
      {id: 'nav-editor', group: 'View', label: 'Board Editor / FEN Studio', onSelect: () => setView('editor')},
      {id: 'nav-stats', group: 'View', label: 'Stats, Achievements & Backup', onSelect: () => setView('stats')},
      {id: 'nav-history', group: 'View', label: 'Match History', onSelect: () => setView('history')},
      {
        id: 'new-pnp',
        group: 'Play',
        label: 'New Pass & Play Game',
        onSelect: () => startNewGame('pass_and_play', setupDifficulty, 'white'),
      },
      ...botActions,
      {
        id: 'exhibition-start',
        group: 'Play',
        label: 'Watch Bot vs Bot Exhibition',
        onSelect: () => handleStartExhibition('rowan', 'marlowe'),
      },
      {
        id: 'open-import',
        group: 'Tool',
        label: 'Import PGN Game',
        onSelect: () => setPgnImportOpen(true),
      },
      {
        id: 'open-packs',
        group: 'Tool',
        label: 'Offline Engine Packs (Stockfish 19 / Maia-2)',
        onSelect: () => setPacksOpen(true),
      },
      {
        id: 'open-licenses',
        group: 'Tool',
        label: 'Licenses & Notices (GPL-3.0 / MIT)',
        onSelect: () => setLicensesOpen(true),
      },
      {
        id: 'open-account',
        group: 'Tool',
        label: 'Account & Preferences',
        onSelect: () => setAccountOpen(true),
      },
      {
        id: 'toggle-zen',
        group: 'Toggle',
        label: zenMode ? 'Exit Zen Focus Mode' : 'Enter Zen Focus Mode',
        shortcut: 'Esc',
        onSelect: () => {
          setView('play');
          setZenMode((z) => !z);
        },
      },
      {
        id: 'shortcut-start',
        group: 'Shortcut',
        label: 'Start game vs selected bot (on Home)',
        shortcut: 'Enter / Space',
        onSelect: () => {
          setView('home');
        },
      },
      {
        id: 'shortcut-arrows',
        group: 'Shortcut',
        label: 'Step board square focus or replay moves',
        shortcut: '← / →',
        onSelect: () => {
          if (activeGame) setView('play');
        },
      },
      {
        id: 'shortcut-draw',
        group: 'Shortcut',
        label: 'Draw arrows & highlight squares on board',
        shortcut: 'Right-click',
        onSelect: () => {
          if (activeGame) setView('play');
        },
      },
      {
        id: 'toggle-eval',
        group: 'Toggle',
        label: `Live Eval Bar: ${extras.showEvalBar ? 'Off' : 'On'}`,
        onSelect: () => updateExtras((p) => ({...p, showEvalBar: !p.showEvalBar})),
      },
      {
        id: 'toggle-battery',
        group: 'Toggle',
        label: `Low Battery Mode: ${extras.lowBatteryMode ? 'Off' : 'On'}`,
        onSelect: () => updateExtras((p) => ({...p, lowBatteryMode: !p.lowBatteryMode})),
      },
      {
        id: 'theme-walnut',
        group: 'Theme',
        label: 'Board Palette: Walnut',
        onSelect: () => handleThemeChange('walnut'),
      },
      {
        id: 'theme-slate',
        group: 'Theme',
        label: 'Board Palette: Slate',
        onSelect: () => handleThemeChange('slate'),
      },
      {
        id: 'theme-tournament',
        group: 'Theme',
        label: 'Board Palette: Felt',
        onSelect: () => handleThemeChange('tournament'),
      },
      {
        id: 'theme-emerald',
        group: 'Theme',
        label: 'Board Palette: Emerald',
        onSelect: () => handleThemeChange('emerald'),
      },
      {
        id: 'theme-ocean',
        group: 'Theme',
        label: 'Board Palette: Ocean',
        onSelect: () => handleThemeChange('ocean'),
      },
      {
        id: 'theme-midnight',
        group: 'Theme',
        label: 'Board Palette: Midnight',
        onSelect: () => handleThemeChange('midnight'),
      },
    ];
    if (activeGame && activeGame.moveCount > 0) {
      actions.splice(2, 0, {
        id: 'review-active',
        group: 'View',
        label: 'Review Active Game',
        onSelect: () => handleOpenReview(activeGame.id),
      });
    }
    return actions;
  }, [activeGame, extras.lowBatteryMode, extras.showEvalBar, setupDifficulty, setupMode, setupSide, startNewGame, updateExtras, zenMode]);

  const pendingSyncCount = countPendingSyncItems(snapshot.syncQueue);
  const latestInProgress = snapshot.games.find((g) => g.status === 'in_progress') ?? null;

  const resumeGameSummary = useMemo(() => {
    if (!latestInProgress) return null;
    const meta = extras.gameMetaById[latestInProgress.id] ?? null;
    const opponentLabel =
      latestInProgress.mode === 'pass_and_play'
        ? 'Pass & Play'
        : meta?.botName ??
          resolveOpponentProfile({
            difficulty: latestInProgress.botDifficulty ?? undefined,
          }).name;
    const {records} = extractMovesFromPgn(latestInProgress.pgn);
    const turnColor = getTurnColor(latestInProgress.fen);
    const turnLabel =
      latestInProgress.mode === 'vs_bot'
        ? turnColor === latestInProgress.playerColor
          ? 'Your turn'
          : 'Bot to move'
        : turnColor === 'white'
          ? 'White to move'
          : 'Black to move';
    return {
      opponentLabel,
      moveCount: Math.ceil(records.length / 2),
      turnLabel,
    };
  }, [extras.gameMetaById, latestInProgress]);

  // Confirmed 6-group desktop left rail: Play | Analyze | Puzzles | Train | Database | Tools
  const desktopGroups: readonly {
    readonly id: string;
    readonly label: string;
    readonly icon: typeof Home;
    readonly defaultView: ViewMode;
    readonly matchViews: readonly ViewMode[];
    readonly subItems?: readonly {readonly id: ViewMode; readonly label: string}[];
  }[] = [
    {
      id: 'play',
      label: 'Play',
      icon: Swords,
      defaultView: 'home',
      matchViews: ['home', 'play'],
      subItems: [
        {id: 'home', label: 'Bot Home'},
        {id: 'play', label: 'Active Board'},
      ],
    },
    {
      id: 'analyze',
      label: 'Analyze',
      icon: Microscope,
      defaultView: 'analyze',
      matchViews: ['analyze', 'review'],
      subItems: [
        {id: 'analyze', label: 'Analysis Board'},
        {id: 'review', label: 'Game Review'},
      ],
    },
    {
      id: 'puzzles',
      label: 'Puzzles',
      icon: Puzzle,
      defaultView: 'puzzles',
      matchViews: ['puzzles'],
    },
    {
      id: 'train',
      label: 'Train',
      icon: BookOpen,
      defaultView: 'training',
      matchViews: ['training'],
    },
    {
      id: 'database',
      label: 'Database',
      icon: Database,
      defaultView: 'database',
      matchViews: ['database', 'studies', 'history'],
      subItems: [
        {id: 'database', label: 'PGN Database'},
        {id: 'studies', label: 'Studies'},
        {id: 'history', label: 'Match History'},
      ],
    },
    {
      id: 'tools',
      label: 'Tools',
      icon: Wrench,
      defaultView: 'clock',
      matchViews: ['clock', 'editor', 'stats'],
      subItems: [
        {id: 'clock', label: 'OTB Clock'},
        {id: 'editor', label: 'Board Editor'},
        {id: 'stats', label: 'Stats & Ladder'},
      ],
    },
  ];

  const tabletNavItems: readonly {
    readonly id: ViewMode;
    readonly label: string;
  }[] = [
    {id: 'home', label: 'Home'},
    {id: 'play', label: 'Play'},
    {id: 'analyze', label: 'Analyze'},
    {id: 'puzzles', label: 'Puzzles'},
    {id: 'training', label: 'Train'},
    {id: 'database', label: 'Database'},
    {id: 'clock', label: 'Clock'},
  ];

  const activeEngineBadge =
    extras.engineMode === 'stockfish-19'
      ? 'SF19'
      : extras.engineMode === 'maia-2' && maiaInstalled
        ? 'Maia-2'
        : 'TS';

  function handleSelectNav(id: ViewMode) {
    setPhoneMenuOpen(false);
    if (id === 'play' && !activeGame) {
      startNewGame(setupMode, setupDifficulty, setupSide);
      return;
    }
    setView(id);
  }

  const showPhoneBottomNav = !zenMode && view !== 'play';

  return (
    <div className="parlor-canvas min-h-svh text-[var(--color-ivory)] lg:flex">
      {/* Desktop (>=1024px) Collapsible Left Navigation Rail */}
      {!zenMode && (
        <aside
          aria-label="Desktop workspace navigation"
          data-testid="desktop-rail"
          className={`print:hidden lr-pt-safe lr-pb-safe sticky top-0 hidden h-svh shrink-0 flex-col justify-between border-r border-[var(--color-parlor-border)] bg-[var(--color-parlor-shell)] transition-[width] duration-150 lg:flex ${
            extras.railCollapsed ? 'w-[76px]' : 'w-[76px] xl:w-[220px]'
          }`}
        >
          <div className="flex flex-col gap-3 p-2.5">
            {/* Brand + Collapse Toggle (when collapsed, the Rook icon itself expands the rail) */}
            <div
              className={`flex gap-2 px-1 py-1 ${
                extras.railCollapsed
                  ? 'justify-center'
                  : 'flex-col items-center xl:flex-row xl:items-center xl:justify-between'
              }`}
            >
              {extras.railCollapsed ? (
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined' && window.innerWidth >= 1280) {
                      updateExtras((prev) => ({
                        ...prev,
                        railCollapsed: false,
                        railCollapsedSetByUser: true,
                      }));
                    } else {
                      handleSelectNav('home');
                    }
                  }}
                  aria-label="Expand sidebar"
                  title="Expand sidebar"
                  className="lr-press flex h-10 w-10 items-center justify-center rounded-lg border border-transparent transition-colors hover:border-[var(--color-brass)]/70 hover:bg-[var(--color-parlor-surface)]"
                >
                  <RookEmblem className="h-7 w-7 shrink-0" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleSelectNav('home')}
                    aria-label="Levi's Rook Home"
                    className="flex min-w-0 items-center justify-center gap-2.5 text-left xl:justify-start"
                  >
                    <RookEmblem className="h-7 w-7 shrink-0" />
                    <span className="font-display hidden truncate text-lg font-semibold tracking-tight text-[var(--color-ivory)] xl:inline">
                      Levi&apos;s Rook
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateExtras((prev) => ({
                        ...prev,
                        railCollapsed: true,
                        railCollapsedSetByUser: true,
                      }))
                    }
                    aria-label="Collapse navigation rail"
                    title="Collapse sidebar"
                    className="hidden h-8 w-8 shrink-0 items-center justify-center rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)]/70 text-[var(--color-ivory-muted)] transition-colors hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] xl:flex"
                  >
                    <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            {/* 6-Group Rail Taxonomy */}
            <nav aria-label="Primary navigation" className="flex flex-col gap-1">
              {desktopGroups.map((group) => {
                const Icon = group.icon;
                const active = group.matchViews.includes(view);
                return (
                  <div key={group.id} className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => handleSelectNav(group.defaultView)}
                      aria-current={active ? 'page' : undefined}
                      title={group.label}
                      className={`flex min-h-[42px] w-full items-center gap-3 rounded px-2.5 text-xs font-medium transition-colors ${
                        extras.railCollapsed ? 'justify-center' : 'justify-center xl:justify-start'
                      } ${
                        active
                          ? 'bg-[var(--color-brass-dim)] text-[var(--color-ivory)] ring-1 ring-[var(--color-brass)]/50'
                          : 'text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-surface)] hover:text-[var(--color-ivory)]'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-[var(--color-brass)]' : 'text-[var(--color-ivory-muted)]'
                        }`}
                        aria-hidden="true"
                      />
                      {!extras.railCollapsed && (
                        <span className="hidden truncate text-[13px] xl:inline">{group.label}</span>
                      )}
                    </button>
                    {!extras.railCollapsed && active && group.subItems && (
                      <div className="hidden flex-col gap-0.5 pl-8 xl:flex">
                        {group.subItems.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => handleSelectNav(sub.id)}
                            className={`rounded px-2 py-1 text-left text-[11px] transition-colors ${
                              view === sub.id
                                ? 'font-semibold text-[var(--color-brass)]'
                                : 'text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]'
                            }`}
                          >
                            {sub.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>

          {/* Rail Footer Utilities */}
          <div className="flex flex-col gap-1.5 border-t border-[var(--color-parlor-border)] p-2.5">
            {!extras.railCollapsed && (
              <div className="hidden items-center justify-between px-2 py-1 text-xs xl:flex">
                <span className="text-[var(--color-ivory-subtle)]">Puzzle Rating</span>
                <span className="font-mono-tabular font-semibold text-[var(--color-brass)]">
                  {snapshot.puzzleRating}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() =>
                handleUpdatePreferences({soundEnabled: !snapshot.preferences.soundEnabled})
              }
              aria-label={snapshot.preferences.soundEnabled ? 'Mute sounds' : 'Enable sounds'}
              title={snapshot.preferences.soundEnabled ? 'Sound On' : 'Sound Muted'}
              className={`flex min-h-[38px] items-center gap-2.5 rounded border border-[var(--color-parlor-border)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] ${
                extras.railCollapsed ? 'justify-center' : 'justify-center xl:justify-start'
              }`}
            >
              {snapshot.preferences.soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 shrink-0" />
              )}
              {!extras.railCollapsed && (
                <span className="hidden flex-1 text-left xl:inline">
                  {snapshot.preferences.soundEnabled ? 'Sound On' : 'Sound Off'}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setPacksOpen(true)}
              aria-label="Offline engine packs"
              title="Offline Engine Packs"
              className={`flex min-h-[38px] items-center gap-2.5 rounded border border-[var(--color-parlor-border)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] ${
                extras.railCollapsed ? 'justify-center' : 'justify-center xl:justify-start'
              }`}
            >
              <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--color-brass)]" aria-hidden="true" />
              {!extras.railCollapsed && (
                <span className="hidden flex-1 text-left xl:inline">
                  Offline Packs{stockfishInstalled ? ' ✓' : ''}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setLicensesOpen(true)}
              aria-label="Licenses and open source notices"
              title="Licenses (GPL-3.0 / MIT)"
              className={`flex min-h-[38px] items-center gap-2.5 rounded border border-[var(--color-parlor-border)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] ${
                extras.railCollapsed ? 'justify-center' : 'justify-center xl:justify-start'
              }`}
            >
              <Scale className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {!extras.railCollapsed && (
                <span className="hidden flex-1 text-left xl:inline">Licenses</span>
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Tablet (768px-1023px) & Phone (<768px) Top Bar */}
      {!zenMode && (
        <header
          data-testid="mobile-tablet-header"
          className={`print:hidden lr-pt-safe lr-px-safe sticky top-0 z-40 border-b border-[var(--color-parlor-border)] bg-[var(--color-parlor-shell)] lg:hidden ${
            view === 'play' ? 'hidden' : ''
          }`}
        >
          <div className="mx-auto flex min-h-14 w-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-6">
            <button
              type="button"
              onClick={() => handleSelectNav('home')}
              aria-label="Levi's Rook Home"
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center gap-2 text-left"
            >
              <RookEmblem className="h-7 w-7 shrink-0" />
              <span className="font-display text-base font-semibold tracking-tight text-[var(--color-ivory)] sm:text-lg">
                Levi&apos;s Rook
              </span>
            </button>

            {/* Tablet Portrait Navigation Tabs (md only) */}
            <nav
              aria-label="Primary navigation"
              className="hidden h-full min-w-0 items-center gap-1 overflow-x-auto md:flex"
            >
              {tabletNavItems.map((item) => {
                const active =
                  view === item.id ||
                  (item.id === 'database' && (view === 'studies' || view === 'history')) ||
                  (item.id === 'analyze' && view === 'review');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex min-h-[44px] shrink-0 items-center whitespace-nowrap px-2.5 text-xs font-medium transition-colors ${
                      active
                        ? 'text-[var(--color-ivory)]'
                        : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span className="absolute inset-x-1.5 bottom-0 h-[2px] bg-[var(--color-brass)]" />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Phone & Tablet Utilities */}
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open command palette (Ctrl+K)"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() =>
                  handleUpdatePreferences({soundEnabled: !snapshot.preferences.soundEnabled})
                }
                aria-label={snapshot.preferences.soundEnabled ? 'Mute sounds' : 'Enable sounds'}
                className="hidden min-h-[44px] min-w-[44px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] sm:flex"
              >
                {snapshot.preferences.soundEnabled ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setAccountOpen(true)}
                aria-label="Account and preferences"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-2.5 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                {firebaseConfigured && user ? (
                  <>
                    <Cloud className="h-4 w-4 text-[var(--color-emerald-accent)]" />
                    <span className="hidden sm:inline">
                      {user.displayName?.split(' ')[0] ?? 'Synced'}
                    </span>
                  </>
                ) : (
                  <>
                    <CloudOff className="h-4 w-4 text-[var(--color-brass)]" />
                    <span className="hidden sm:inline">Guest</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Scrollable Content Region */}
      <div
        className={`lr-px-safe flex min-w-0 flex-1 flex-col ${
          showPhoneBottomNav ? 'pb-[calc(70px+var(--safe-bottom))] md:pb-0' : ''
        }`}
      >
        {/* Slim Desktop Utility Header (48px): wordmark echo when rail collapsed + compact Ctrl+K trigger */}
        {!zenMode && (
          <header
            data-testid="desktop-utility-header"
            className="print:hidden sticky top-0 z-30 hidden h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--color-parlor-border)] bg-[var(--color-parlor-shell)]/95 px-6 lg:flex"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {extras.railCollapsed ? (
                <button
                  type="button"
                  onClick={() => handleSelectNav('home')}
                  aria-label="Levi's Rook Home"
                  className="flex items-center gap-2 text-left transition-opacity hover:opacity-90"
                >
                  <RookEmblem className="h-5 w-5 shrink-0" />
                  <span className="font-display text-base font-semibold tracking-tight text-[var(--color-ivory)]">
                    Levi&apos;s Rook
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSelectNav('home')}
                  aria-label="Levi's Rook Home"
                  className="flex items-center gap-2 text-left transition-opacity hover:opacity-90 xl:hidden"
                >
                  <RookEmblem className="h-5 w-5 shrink-0" />
                  <span className="font-display text-base font-semibold tracking-tight text-[var(--color-ivory)]">
                    Levi&apos;s Rook
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open command palette (Ctrl+K)"
                title="Quick jump (Ctrl+K)"
                className="inline-flex min-h-[34px] items-center gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory-subtle)] transition-colors hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
              >
                <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <kbd className="font-mono-tabular rounded border border-[var(--color-parlor-border)] px-1.5 py-0.5 text-[10px] text-[var(--color-ivory-muted)]">
                  Ctrl+K
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => setPacksOpen(true)}
                data-testid="header-engine-indicator"
                title="Manage offline engines"
                className="font-mono-tabular inline-flex min-h-[34px] items-center gap-1.5 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-[11px] font-semibold text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
              >
                <Cpu className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
                <span>{activeEngineBadge}</span>
              </button>

              <button
                type="button"
                onClick={() => setAccountOpen(true)}
                aria-label="Account and preferences"
                className="inline-flex min-h-[34px] items-center gap-2 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                {firebaseConfigured && user ? (
                  <>
                    <Cloud className="h-3.5 w-3.5 text-[var(--color-emerald-accent)]" />
                    <span>{user.displayName?.split(' ')[0] ?? 'Synced'}</span>
                  </>
                ) : (
                  <>
                    <CloudOff className="h-3.5 w-3.5 text-[var(--color-brass)]" />
                    <span>Guest</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setAccountOpen(true)}
                aria-label="Open settings"
                title="Settings & Preferences"
                className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>
        )}

        {/* Non-blocking local storage warning if corrupt/incompatible data was encountered */}
        {storageWarning && (
          <div
            role="alert"
            className="border-b border-[var(--color-crimson-accent)]/40 bg-[var(--color-crimson-accent)]/12 px-4 py-2 text-center text-xs text-[var(--color-ivory)]"
          >
            {storageWarning}{' '}
            <button
              type="button"
              onClick={handleClearLocalData}
              className="ml-2 font-semibold underline"
            >
              Reset local data
            </button>
          </div>
        )}

        {/* Active View */}
        {view === 'home' && (
          <HomeView
            theme={extras.displayTheme}
            puzzleRating={snapshot.puzzleRating}
            bestPuzzleStreak={snapshot.bestPuzzleStreak}
            savedGamesCount={snapshot.games.length}
            selectedBotId={extras.selectedBotId}
            customElo={extras.customElo}
            customPlaystyle={extras.customPlaystyle}
            engineMode={extras.engineMode}
            stockfishElo={extras.stockfishElo}
            stockfishUncapped={extras.stockfishUncapped}
            maiaElo={extras.maiaElo}
            stockfishInstalled={stockfishInstalled}
            maiaInstalled={maiaInstalled}
            stockfishState={packStates['stockfish-19-lite']}
            maiaState={packStates['maia-2-blitz']}
            stockfishEloMin={stockfishEloMin}
            stockfishEloMax={stockfishEloMax}
            selectedSide={setupSide}
            botStats={workspaceStats.byExtendedBot}
            resumeGameSummary={resumeGameSummary}
            onSelectBuiltInBot={handleSelectBuiltInBot}
            onSelectCustomBot={handleSelectCustomBot}
            onCustomEloChange={handleCustomEloChange}
            onCustomPlaystyleChange={handleCustomPlaystyleChange}
            onEngineModeChange={handleEngineModeChange}
            onStockfishEloChange={handleStockfishEloChange}
            onStockfishUncappedChange={handleStockfishUncappedChange}
            onMaiaEloChange={handleMaiaEloChange}
            onSelectSide={setSetupSide}
            onStartBotGame={() => startNewGame('vs_bot', setupDifficulty, setupSide)}
            onStartPassAndPlay={() => startNewGame('pass_and_play', setupDifficulty, 'white')}
            onOpenPuzzles={() => setView('puzzles')}
            onOpenTraining={() => setView('training')}
            onOpenEditor={() => setView('editor')}
            onOpenStats={() => setView('stats')}
            onOpenHistory={() => setView('history')}
            onOpenAnalyzeFen={handleOpenAnalyzeFen}
            onOpenPacks={() => setPacksOpen(true)}
            onOpenLicenses={() => setLicensesOpen(true)}
            onRetryStockfish={handleRetryStockfish}
            onRetryMaia={handleRetryMaia}
            onCancelMaia={handleCancelMaia}
            onImportMaiaFile={handleImportMaiaFile}
            onResumeLatest={
              latestInProgress ? () => handleResumeGame(latestInProgress.id) : null
            }
          />
        )}

        <Suspense fallback={<ViewLoadingFallback />}>
          {view === 'play' && activeGame && (
            <GameView
              game={activeGame}
              activeGameMeta={extras.gameMetaById[activeGame.id] ?? null}
              theme={extras.displayTheme}
              showCoordinates={snapshot.preferences.showCoordinates}
              showLegalMoves={snapshot.preferences.showLegalMoves}
              autoPromoteQueen={extras.autoPromoteQueen}
              confirmMove={extras.confirmMove}
              showThreats={extras.showThreats}
              showEvalBar={extras.showEvalBar}
              hapticsEnabled={extras.hapticsEnabled}
              lowBatteryMode={extras.lowBatteryMode}
              evalScoreCp={evalScoreCp}
              isEvalLoading={isEvalLoading}
              zenMode={zenMode}
              orientation={orientation}
              isBotThinking={isBotThinking}
              isHintLoading={isHintLoading}
              isDrawEvaluating={isDrawEvaluating}
              drawOfferMessage={drawOfferMessage}
              hintMove={hintMove}
              hintSan={hintSan}
              hintsUsedCount={extras.hintsByGame[activeGame.id] ?? 0}
              engineError={engineError}
              copiedPgn={copiedPgn}
              autoFlipPassAndPlay={snapshot.preferences.autoFlipPassAndPlay}
              clockState={clockState}
              timeControlId={timeControlId}
              exhibition={exhibition}
              selectedBotId={extras.selectedBotId}
              customElo={extras.customElo}
              customPlaystyle={extras.customPlaystyle}
              engineMode={extras.engineMode}
              stockfishElo={extras.stockfishElo}
              stockfishUncapped={extras.stockfishUncapped}
              maiaElo={extras.maiaElo}
              stockfishInstalled={stockfishInstalled}
              maiaInstalled={maiaInstalled}
              stockfishState={packStates['stockfish-19-lite']}
              maiaState={packStates['maia-2-blitz']}
              stockfishEloMin={stockfishEloMin}
              stockfishEloMax={stockfishEloMax}
              evalEngineLabel={activeEvalEngineLabel}
              botStats={workspaceStats.byExtendedBot}
              setupMode={setupMode}
              setupDifficulty={setupDifficulty}
              setupSide={setupSide}
              clearAnnotationsKey={clearAnnotationsKey}
              mobileSheetOpen={mobileGameSheetOpen}
              onSetMobileSheetOpen={setMobileGameSheetOpen}
              onTimeControlChange={setTimeControlId}
              onToggleClockPause={handleToggleClockPause}
              onPlayerMove={handlePlayerMove}
              onUndo={handleUndo}
              onFlip={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
              onResign={handleResign}
              onOfferDraw={handleOfferDraw}
              onReviewGame={() => handleOpenReview(activeGame.id)}
              onRequestHint={handleRequestHint}
              onNewGame={startNewGame}
              onBranchFromPly={handleBranchFromPly}
              onThemeChange={handleThemeChange}
              onToggleAutoPromoteQueen={() =>
                updateExtras((p) => ({...p, autoPromoteQueen: !p.autoPromoteQueen}))
              }
              onToggleConfirmMove={() => updateExtras((p) => ({...p, confirmMove: !p.confirmMove}))}
              onToggleShowThreats={() => updateExtras((p) => ({...p, showThreats: !p.showThreats}))}
              onToggleEvalBar={() => updateExtras((p) => ({...p, showEvalBar: !p.showEvalBar}))}
              onToggleHaptics={() => updateExtras((p) => ({...p, hapticsEnabled: !p.hapticsEnabled}))}
              onToggleLowBatteryMode={() =>
                updateExtras((p) => ({...p, lowBatteryMode: !p.lowBatteryMode}))
              }
              onToggleZenMode={() => setZenMode((z) => !z)}
              onStartExhibition={handleStartExhibition}
              onToggleExhibitionPause={() =>
                setExhibition((prev) => ({...prev, paused: !prev.paused}))
              }
              onStepExhibition={() => setExhibitionStepNonce((n) => n + 1)}
              onStopExhibition={stopExhibition}
              onExhibitionPaceChange={(pace) => setExhibition((prev) => ({...prev, pace}))}
              onCopyPgn={handleCopyActivePgn}
              onDownloadPgn={handleDownloadActivePgn}
              onOpenImportPgn={() => setPgnImportOpen(true)}
              onOpenHistory={() => setView('history')}
              onSetupModeChange={setSetupMode}
              onSelectBuiltInBot={handleSelectBuiltInBot}
              onSelectCustomBot={handleSelectCustomBot}
              onCustomEloChange={handleCustomEloChange}
              onCustomPlaystyleChange={handleCustomPlaystyleChange}
              onEngineModeChange={handleEngineModeChange}
              onStockfishEloChange={handleStockfishEloChange}
              onStockfishUncappedChange={handleStockfishUncappedChange}
              onMaiaEloChange={handleMaiaEloChange}
              onOpenPacks={() => setPacksOpen(true)}
              onRetryStockfish={handleRetryStockfish}
              onRetryMaia={handleRetryMaia}
              onCancelMaia={handleCancelMaia}
              onImportMaiaFile={handleImportMaiaFile}
              onGoHome={() => setView('home')}
              onOpenAnalyze={handleOpenAnalyzeFen}
              onSetupSideChange={setSetupSide}
            />
          )}

          {view === 'analyze' && (
            <AnalyzeView
              initialTitle={analyzeSeed.title}
              initialTree={analyzeSeed.tree}
              initialPgn={analyzeSeed.pgn}
              savedStudyTarget={analyzeSeed.studyTarget}
              workerClient={botWorkerRef.current}
              engineRegistry={engineRegistryRef.current}
              stockfishInstalled={stockfishInstalled}
              savedGames={snapshot.games}
              dbGames={library.games}
              theme={extras.displayTheme}
              showCoordinates={snapshot.preferences.showCoordinates}
              showLegalMoves={snapshot.preferences.showLegalMoves}
              onOpenPacks={() => setPacksOpen(true)}
              onSaveToStudy={handleSaveTreeToStudy}
              onOpenGameFromExplorer={(gameId) => {
                const found = snapshot.games.find((g) => g.id === gameId);
                if (found) handleOpenAnalyzePgn(found.pgn, `Saved Game · ${found.id.slice(-6)}`);
                else {
                  const dbFound = library.games.find((g) => g.id === gameId);
                  if (dbFound) handleOpenAnalyzePgn(dbFound.pgn, `${dbFound.white} vs ${dbFound.black}`);
                }
              }}
            />
          )}

          {view === 'database' && (
            <DatabaseView
              folders={library.folders}
              games={library.games}
              onAddFolders={(folders) => setLibrary((prev) => ({...prev, folders}))}
              onDeleteFolder={(folderId) =>
                setLibrary((prev) => ({
                  ...prev,
                  folders: prev.folders.filter((f) => f.id !== folderId),
                  games: prev.games.map((g) => (g.folderId === folderId ? {...g, folderId: null} : g)),
                }))
              }
              onImportGames={(incoming) =>
                setLibrary((prev) => ({
                  ...prev,
                  games: [...incoming, ...prev.games].slice(0, 500),
                }))
              }
              onToggleFavorite={(id) =>
                setLibrary((prev) => ({
                  ...prev,
                  games: prev.games.map((g) => (g.id === id ? {...g, favorite: !g.favorite} : g)),
                }))
              }
              onDeleteGame={(id) =>
                setLibrary((prev) => ({...prev, games: prev.games.filter((g) => g.id !== id)}))
              }
              onOpenInAnalyze={handleOpenAnalyzePgn}
              onReviewGame={handleOpenDatabaseReview}
              onAddToStudy={handleAddDbRecordToStudy}
            />
          )}

          {view === 'studies' && (
            <StudyView
              studies={library.studies}
              theme={extras.displayTheme}
              showCoordinates={snapshot.preferences.showCoordinates}
              showLegalMoves={snapshot.preferences.showLegalMoves}
              onUpdateStudies={(studies: readonly Study[]) =>
                setLibrary((prev) => ({...prev, studies}))
              }
              onOpenTreeInAnalyze={({studyId, chapterId, title, tree}) => {
                setAnalyzeSeed({title, tree, pgn: null, studyTarget: {studyId, chapterId}});
                setView('analyze');
              }}
            />
          )}

          {view === 'clock' && (
            <ClockToolView
              soundEnabled={snapshot.preferences.soundEnabled}
              onToggleSound={() =>
                handleUpdatePreferences({soundEnabled: !snapshot.preferences.soundEnabled})
              }
              hapticsEnabled={extras.hapticsEnabled}
            />
          )}

          {view === 'puzzles' && (
            <PuzzlesView
              session={puzzleSession}
              theme={extras.displayTheme}
              showCoordinates={snapshot.preferences.showCoordinates}
              showLegalMoves={snapshot.preferences.showLegalMoves}
              rating={snapshot.puzzleRating}
              streak={snapshot.puzzleStreak}
              bestStreak={snapshot.bestPuzzleStreak}
              lastRatingDelta={lastRatingDelta}
              solvedPuzzleIds={snapshot.solvedPuzzleIds}
              dailyPuzzleStreak={extras.dailyPuzzleStreak}
              dailyLastCompletedDate={extras.dailyLastCompletedDate}
              rushState={rushState}
              rushBestTimed={extras.puzzleRushBestTimed}
              rushBestSurvival={extras.puzzleRushBestSurvival}
              puzzleAttempts={snapshot.puzzleAttempts}
              onOpenInAnalyze={handleOpenAnalyzeFen}
              onStartRush={handleStartRush}
              onToggleRushPause={() =>
                setRushState((prev) =>
                  prev ? togglePuzzleRushPause(prev, performance.now()) : null,
                )
              }
              onStopRush={handleStopRush}
              onMove={handlePuzzleMove}
              onHint={() => setPuzzleSession((prev) => advancePuzzleHint(prev))}
              onRetry={() => setPuzzleSession((prev) => retryPuzzleAfterMistake(prev))}
              onNextPuzzle={() => openPuzzleByIndex(puzzleIndex + 1)}
              onSelectPuzzle={openPuzzleById}
            />
          )}

          {view === 'training' && (
            <TrainingView
              theme={extras.displayTheme}
              showCoordinates={snapshot.preferences.showCoordinates}
              showLegalMoves={snapshot.preferences.showLegalMoves}
              workerClient={botWorkerRef.current}
              openingMastery={extras.openingMastery}
              endgameCompletions={extras.endgameCompletions}
              onRecordOpeningRun={(lineId, cleanRun) =>
                updateExtras((prev) => ({
                  ...prev,
                  openingMastery: updateOpeningMastery(prev.openingMastery, lineId, cleanRun),
                }))
              }
              onCompleteEndgame={(drillId) =>
                updateExtras((prev) => ({
                  ...prev,
                  endgameCompletions: {
                    ...prev.endgameCompletions,
                    [drillId]: (prev.endgameCompletions[drillId] ?? 0) + 1,
                  },
                }))
              }
            />
          )}

          {view === 'editor' && (
            <BoardEditorView
              theme={extras.displayTheme}
              showCoordinates={snapshot.preferences.showCoordinates}
              selectedBotId={extras.selectedBotId}
              customElo={extras.customElo}
              customPlaystyle={extras.customPlaystyle}
              engineRegistry={engineRegistryRef.current}
              stockfishInstalled={stockfishInstalled}
              onOpenPacks={() => setPacksOpen(true)}
              onLaunchFromFen={handleLaunchFromFen}
            />
          )}

          {view === 'stats' && (
            <StatsView
              snapshot={snapshot}
              hintsByGame={extras.hintsByGame}
              openingMastery={extras.openingMastery}
              endgameCompletions={extras.endgameCompletions}
              hasExportedPgn={extras.hasExportedPgn}
              puzzleRushBestTimed={extras.puzzleRushBestTimed}
              puzzleRushBestSurvival={extras.puzzleRushBestSurvival}
              gameMetaById={extras.gameMetaById}
              onImportWorkspace={(merged) => setSnapshot(merged)}
              onMarkExported={() =>
                updateExtras((prev) => (prev.hasExportedPgn ? prev : {...prev, hasExportedPgn: true}))
              }
            />
          )}

          {view === 'history' && (
            <HistoryView
              games={snapshot.games}
              puzzleAttempts={snapshot.puzzleAttempts}
              archivedGameIds={extras.archivedGameIds}
              gameMetaById={extras.gameMetaById}
              onToggleArchiveGame={handleToggleArchiveGame}
              onResumeGame={handleResumeGame}
              onReviewGame={handleOpenReview}
              onDeleteGame={handleDeleteGame}
              onMarkExported={() =>
                updateExtras((prev) => (prev.hasExportedPgn ? prev : {...prev, hasExportedPgn: true}))
              }
              onOpenImportPgn={() => setPgnImportOpen(true)}
              onStartFirstGame={() => startNewGame('vs_bot', setupDifficulty, setupSide)}
            />
          )}

          {view === 'review' && reviewGame && (
            <GameReviewView
              game={reviewGame}
              workerClient={botWorkerRef.current}
              engineRegistry={engineRegistryRef.current}
              stockfishInstalled={stockfishInstalled}
              onOpenPacks={() => setPacksOpen(true)}
              onSaveToStudy={(title, tree) => handleSaveTreeToStudy(title, tree)}
              onOpenInAnalyze={handleOpenAnalyzePgn}
              theme={extras.displayTheme}
              showCoordinates={snapshot.preferences.showCoordinates}
              showLegalMoves={snapshot.preferences.showLegalMoves}
              onBack={() => setView(externalReviewGame ? 'database' : 'history')}
            />
          )}

          {view === 'review' && !reviewGame && (
            <main className="mx-auto flex min-h-[calc(var(--lr-full-vh)-var(--safe-top)-var(--safe-bottom)-64px)] w-full max-w-[1120px] flex-col items-center justify-center px-4 text-center">
              <p className="text-sm text-[var(--color-ivory-muted)]">
                No saved game selected to review yet.
              </p>
              <button
                type="button"
                onClick={() => setView('history')}
                className="mt-4 min-h-[44px] rounded bg-[var(--color-brass)] px-4 text-xs font-semibold text-[#171412]"
              >
                Open Match History
              </button>
            </main>
          )}
        </Suspense>
      </div>

      {/* Phone (<768px) Pinned 5-Tab Bottom Bar: Home | Play | Analyze | Puzzles | Tools */}
      {showPhoneBottomNav && (
        <nav
          aria-label="Mobile navigation"
          data-testid="phone-bottom-nav"
          className="print:hidden lr-pb-safe lr-px-safe lr-landscape-hide fixed inset-x-0 bottom-0 z-30 border-t border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-shell)] px-2 pt-1 pb-1 md:hidden"
        >
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                {id: 'home', label: 'Home', icon: Home},
                {id: 'play', label: 'Play', icon: Swords},
                {id: 'analyze', label: 'Analyze', icon: Microscope},
                {id: 'puzzles', label: 'Puzzles', icon: Puzzle},
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded text-[11px] font-medium ${
                    active ? 'text-[var(--color-brass)]' : 'text-[var(--color-ivory-muted)]'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              data-testid="phone-more-btn"
              onClick={() => setPhoneMenuOpen(true)}
              aria-expanded={phoneMenuOpen}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded text-[11px] font-medium ${
                view === 'training' ||
                view === 'database' ||
                view === 'studies' ||
                view === 'clock' ||
                view === 'editor' ||
                view === 'stats' ||
                view === 'history' ||
                view === 'review'
                  ? 'text-[var(--color-brass)]'
                  : 'text-[var(--color-ivory-muted)]'
              }`}
            >
              <Wrench className="h-4 w-4" aria-hidden="true" />
              <span>Tools</span>
            </button>
          </div>
        </nav>
      )}

      {/* Phone "Tools" Navigation Drawer */}
      <MobileBottomSheet
        open={phoneMenuOpen}
        title="Tools, Library & Settings"
        onClose={() => setPhoneMenuOpen(false)}
      >
        <div className="space-y-2">
          {(
            [
              {id: 'database', label: 'PGN Game Database', icon: Database},
              {id: 'studies', label: 'Study Notebooks', icon: BookMarked},
              {id: 'clock', label: 'Standalone OTB Clock', icon: Clock},
              {id: 'training', label: 'Openings & Endgames', icon: BookOpen},
              {id: 'editor', label: 'Board Editor & FEN Studio', icon: Grid2X2},
              {id: 'stats', label: 'Stats, Bot Ladder & Backup', icon: Award},
              {id: 'history', label: 'Match History & Archive', icon: History},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className="flex min-h-[48px] w-full items-center gap-3 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-3.5 text-sm font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <Icon className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setPhoneMenuOpen(false);
                setPgnImportOpen(true);
              }}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-xs font-medium text-[var(--color-ivory)]"
            >
              <Compass className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
              Import PGN
            </button>
            <button
              type="button"
              onClick={() =>
                handleUpdatePreferences({soundEnabled: !snapshot.preferences.soundEnabled})
              }
              className="flex min-h-[46px] items-center justify-center gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-xs font-medium text-[var(--color-ivory)]"
            >
              {snapshot.preferences.soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4 text-[var(--color-ivory-muted)]" aria-hidden="true" />
              )}
              {snapshot.preferences.soundEnabled ? 'Sound On' : 'Sound Off'}
            </button>
            <button
              type="button"
              onClick={() => updateExtras((p) => ({...p, lowBatteryMode: !p.lowBatteryMode}))}
              aria-pressed={extras.lowBatteryMode}
              className={`flex min-h-[46px] items-center justify-center gap-2 rounded border text-xs font-medium ${
                extras.lowBatteryMode
                  ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                  : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-[var(--color-ivory-muted)]'
              }`}
            >
              <BatteryCharging className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
              {extras.lowBatteryMode ? 'Battery Saver On' : 'Battery Saver'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPhoneMenuOpen(false);
                setPacksOpen(true);
              }}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-xs font-medium text-[var(--color-ivory)]"
            >
              <Cpu className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
              Offline Packs
            </button>
            <button
              type="button"
              onClick={() => {
                setPhoneMenuOpen(false);
                setLicensesOpen(true);
              }}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-xs font-medium text-[var(--color-ivory)]"
            >
              <Scale className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
              Licenses
            </button>
            <button
              type="button"
              onClick={() => {
                setPhoneMenuOpen(false);
                setAccountOpen(true);
              }}
              className="col-span-2 flex min-h-[46px] items-center justify-center gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-xs font-medium text-[var(--color-ivory)]"
            >
              {firebaseConfigured && user ? (
                <Cloud className="h-4 w-4 text-[var(--color-emerald-accent)]" aria-hidden="true" />
              ) : (
                <CloudOff className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
              )}
              Account &amp; Sync
            </button>
          </div>
        </div>
      </MobileBottomSheet>

      <Suspense fallback={null}>
        {accountOpen && (
          <AccountModal
            open={accountOpen}
            firebaseConfigured={firebaseConfigured}
            user={user}
            pendingSyncCount={pendingSyncCount}
            isSyncing={isSyncing}
            isDeletingAccount={isDeletingAccount}
            syncError={syncError}
            preferences={snapshot.preferences}
            lowBatteryMode={extras.lowBatteryMode}
            onToggleLowBatteryMode={() =>
              updateExtras((p) => ({...p, lowBatteryMode: !p.lowBatteryMode}))
            }
            onOpenPacks={() => setPacksOpen(true)}
            onOpenLicenses={() => setLicensesOpen(true)}
            onClose={() => setAccountOpen(false)}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onSyncNow={() => void flushSyncQueue()}
            onDeleteAccount={() => void handleDeleteAccount()}
            onClearLocalData={handleClearLocalData}
            onUpdatePreferences={handleUpdatePreferences}
          />
        )}

        {packsOpen && engineRegistryRef.current && (
          <PackManagerModal
            open={packsOpen}
            engineRegistry={engineRegistryRef.current}
            onClose={() => setPacksOpen(false)}
            onOpenLicenses={() => setLicensesOpen(true)}
          />
        )}

        {licensesOpen && (
          <LicensesModal open={licensesOpen} onClose={() => setLicensesOpen(false)} />
        )}

        {pgnImportOpen && (
          <PgnImportModal
            open={pgnImportOpen}
            onClose={() => setPgnImportOpen(false)}
            onImport={handleImportPgn}
          />
        )}

        {paletteOpen && (
          <CommandPalette
            open={paletteOpen}
            actions={commandActions}
            onClose={() => setPaletteOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
}
