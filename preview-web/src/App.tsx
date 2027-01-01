import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_POSITION } from 'chess.js';
import {
  BarChart3,
  BookMarked,
  ChevronDown,
  Command,
  Grid,
  History,
  Home,
  Moon,
  MoreHorizontal,
  Play,
  Puzzle,
  Settings,
  Sun,
  Trophy,
} from 'lucide-react';
import { CastleEmblem } from './components/CastleEmblem';
import { PieceStyleContext } from './components/ChessPiece';
import { CommandPalette, type CommandPaletteAction } from './components/CommandPalette';
import { LicensesModal } from './components/LicensesModal';
import { MobileBottomSheet } from './components/MobileBottomSheet';
import type { StartMatchConfig } from './components/BotPicker';
import { BOARD_THEMES } from './adapters/boardExport';
import { registerBackNavigationBridge } from './adapters/navigationBridge';
import { soundEngine } from './adapters/sound';
import { TIME_CONTROL_PRESETS } from './core/parlorData';
import {
  PIECE_STYLES,
  defaultWorkspace,
  loadWorkspace,
  saveWorkspace,
  wipeWorkspaceStorage,
  type ActiveGameRecord,
  type AppSettings,
  type CompletedGameRecord,
  type GameReviewSummary,
  type PersistedWorkspace,
} from './core/storage';
import { createInitialVariantState } from './variants/engine';
import {
  getVariantConfig,
  isStandardVariant,
  sanitizeVariantBotTier,
  sanitizeVariantId,
  type VariantId,
  type VariantRuntimeState,
} from './variants/registry';
import {
  THEME_FAMILIES,
  getThemeTriad,
  getThemeTriadId,
  resolveEffectiveBoardPalette,
  resolveThemeFamilyAndMode,
  toggleColorMode,
  type ColorMode,
  type ThemeFamily,
} from './core/themeTriads';
import {
  MANAGED_THEME_CSS_VARS,
  buildOverrideCssVarMap,
  emptyDualModeOverrides,
} from './core/themeEditor';
import { sharedMaia3 } from './engine/maia3WorkerClient';
import { sharedStockfish } from './engine/stockfishWorkerClient';
import { BoardEditorScreen } from './screens/BoardEditorScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { HomeScreen, type NavRoute } from './screens/HomeScreen';
import { PlayScreen } from './screens/PlayScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StatsScreen } from './screens/StatsScreen';
import { StudiesScreen } from './screens/StudiesScreen';
import { TrainingScreen } from './screens/TrainingScreen';
import { BookmarkStudyModal, type BookmarkDraft } from './components/BookmarkStudyModal';
import { loadStudiesFromDb, replaceAllStudiesInDb } from './adapters/studiesCatalogDb';
import { addStudyChapter, createStudyCollection, type StudyCollection } from './core/studies';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: typeof Home;
}

const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'play', label: 'Play', icon: Play },
  { id: 'review', label: 'Review', icon: BarChart3 },
  { id: 'history', label: 'Archive', icon: History },
  { id: 'training', label: 'Puzzles', icon: Puzzle },
  { id: 'studies', label: 'Studies', icon: BookMarked },
  { id: 'editor', label: 'Board', icon: Grid },
  { id: 'stats', label: 'Stats', icon: Trophy },
];

const MORE_DESKTOP_IDS: readonly NavRoute[] = ['studies', 'history', 'stats'];

const MOBILE_BOTTOM_TABS: readonly { id: NavRoute | 'tools'; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'play', label: 'Play', icon: Play },
  { id: 'review', label: 'Review', icon: BarChart3 },
  { id: 'training', label: 'Puzzles', icon: Puzzle },
  { id: 'tools', label: 'Tools', icon: MoreHorizontal },
];

export default function App() {
  const [workspace, setWorkspace] = useState<PersistedWorkspace>(defaultWorkspace);
  const [hydrated, setHydrated] = useState(false);
  const [route, setRoute] = useState<NavRoute>('home');
  const [zenMode, setZenMode] = useState(false);
  const [boardFlipped, setBoardFlipped] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const [selectedReviewGameId, setSelectedReviewGameId] = useState<string | null>(null);
  const [customAnalyzeFen, setCustomAnalyzeFen] = useState<
    | string
    | {
        fen: string;
        variantId?: VariantId;
        variantState?: VariantRuntimeState;
        title?: string;
      }
    | null
  >(null);
  const [bookmarkDraft, setBookmarkDraft] = useState<BookmarkDraft | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Initial load from IndexedDB/localStorage + warm engine worker
  useEffect(() => {
    let active = true;
    loadWorkspace()
      .then(async (loaded) => {
        if (!active) return;
        let dbStudies = await loadStudiesFromDb();
        // One-time migration for legacy workspaces that kept studies inline
        if (dbStudies.length === 0 && loaded.studies.length > 0) {
          dbStudies = loaded.studies;
          await replaceAllStudiesInDb(dbStudies);
        }
        if (!active) return;
        setWorkspace({ ...loaded, studies: dbStudies });
        setHydrated(true);
        soundEngine.setEnabled(loaded.settings.soundEnabled);
      })
      .catch((err) => {
        console.error('[App] Failed to load workspace:', err);
        if (!active) return;
        setHydrated(true);
        notify('Saved workspace could not be loaded; using defaults.');
      });

    void sharedStockfish.ensureReady().catch((err) => {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error('[App] Failed to initialize chess engine:', err);
    });

    // Check URL parameters for direct start
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' || params.get('route') === 'play') {
        setRoute('play');
      }
    } catch (err) {
      console.warn('[App] URL parameters unavailable:', err);
    }

    // Silently preload and pre-warm Maia-3 once initial UI paint settles.
    let idleId: number | null = null;
    let fallbackTimer: number | null = null;
    const schedulePreload = () => {
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(() => {
          idleId = null;
          sharedMaia3.preloadInBackground();
        }, { timeout: 2000 });
      } else {
        fallbackTimer = window.setTimeout(() => {
          fallbackTimer = null;
          sharedMaia3.preloadInBackground();
        }, 600);
      }
    };
    schedulePreload();

    return () => {
      active = false;
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
      sharedMaia3.dispose();
      sharedStockfish.dispose();
      soundEngine.dispose();
    };
  }, []);

  // Hardware back button / browser popstate bridge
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
      if (mobileToolsOpen) {
        setMobileToolsOpen(false);
        return true;
      }
      if (zenMode) {
        setZenMode(false);
        return true;
      }
      if (route !== 'home') {
        setRoute('home');
        return true;
      }
      return false;
    });
  }, [paletteOpen, licensesOpen, mobileToolsOpen, zenMode, route]);

  // Save workspace changes
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void saveWorkspace(workspace).catch((err) => {
        console.error('[storage] Failed to save workspace:', err);
        notify("Couldn't save your changes.");
      });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [workspace, hydrated, notify]);

  // Apply Parlor theme, mode, and motion dataset attributes to <html>
  useEffect(() => {
    const root = document.documentElement;
    const currentFamily =
      workspace.settings.themeFamily ?? resolveThemeFamilyAndMode(workspace.settings.theme).family;
    const currentMode =
      workspace.settings.colorMode ?? (workspace.settings.theme ? resolveThemeFamilyAndMode(workspace.settings.theme).mode : 'dark');
    const triad = getThemeTriad(currentFamily, currentMode);

    root.setAttribute('data-theme', currentFamily);
    root.setAttribute('data-mode', currentMode);
    root.setAttribute('data-theme-variant', triad.id);
    if (currentMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const motionAttr = workspace.settings.lowBatteryMode
      ? 'instant'
      : workspace.settings.animationSpeed;
    root.setAttribute('data-motion', motionAttr);
    root.setAttribute('data-low-battery', workspace.settings.lowBatteryMode ? 'true' : 'false');

    for (const cssVar of MANAGED_THEME_CSS_VARS) {
      root.style.removeProperty(cssVar);
    }
    const isCustomActive = Boolean(workspace.settings.customThemeActive);
    const overrides = workspace.settings.customThemeOverrides ?? emptyDualModeOverrides();
    if (isCustomActive) {
      const overrideVars = buildOverrideCssVarMap(
        overrides[currentMode],
        currentMode,
        triad.chromePreview.bg
      );
      for (const [key, value] of Object.entries(overrideVars)) {
        root.style.setProperty(key, value);
      }
    }

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute(
        'content',
        isCustomActive
          ? overrides[currentMode].bg ?? triad.chromePreview.bg
          : triad.chromePreview.bg
      );
    }
  }, [
    workspace.settings.theme,
    workspace.settings.themeFamily,
    workspace.settings.colorMode,
    workspace.settings.customThemeActive,
    workspace.settings.customThemeOverrides,
    workspace.settings.lowBatteryMode,
    workspace.settings.animationSpeed,
  ]);

  const handleToggleColorMode = useCallback(() => {
    const currentFamily: ThemeFamily =
      workspace.settings.themeFamily ?? resolveThemeFamilyAndMode(workspace.settings.theme).family;
    const currentMode: ColorMode =
      workspace.settings.colorMode ?? (workspace.settings.theme ? resolveThemeFamilyAndMode(workspace.settings.theme).mode : 'dark');
    const nextMode: ColorMode = toggleColorMode(currentMode);
    const nextThemeId = getThemeTriadId(currentFamily, nextMode);
    const nextTriad = getThemeTriad(currentFamily, nextMode);

    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: nextThemeId,
        themeFamily: currentFamily,
        colorMode: nextMode,
      },
    }));
    notify(`Switched to ${nextTriad.label}`);
  }, [workspace.settings.theme, workspace.settings.themeFamily, workspace.settings.colorMode, notify]);

  // Defensive cleanup: ensure body scroll is never left locked
  useEffect(() => {
    if (!paletteOpen && !licensesOpen && !mobileToolsOpen) {
      document.body.style.overflow = '';
    }
  }, [paletteOpen, licensesOpen, mobileToolsOpen]);

  // Close desktop "More" menu on outside click or Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onEsc);
    };
  }, [moreMenuOpen]);

  // Keyboard shortcut Ctrl+K / Cmd+K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const startNewGame = useCallback(
    (cfg: StartMatchConfig, customInitialFen = DEFAULT_POSITION) => {
      const resolvedColor: 'w' | 'b' =
        cfg.playerColor === 'random'
          ? Math.random() < 0.5
            ? 'w'
            : 'b'
          : cfg.playerColor;
      const nowIso = new Date().toISOString();
      const variantId = sanitizeVariantId(cfg.variantId);
      const isVariant = !isStandardVariant(variantId);
      const initialVariantState = isVariant
        ? createInitialVariantState(variantId, {
            chess960Index: cfg.chess960Index,
            fen: customInitialFen !== DEFAULT_POSITION ? customInitialFen : undefined,
          })
        : undefined;
      const effectiveInitialFen = initialVariantState ? initialVariantState.fen : customInitialFen;
      const newGame: ActiveGameRecord = {
        id: `game_${Date.now()}`,
        mode: cfg.mode,
        playerColor: resolvedColor,
        opponentLabel: cfg.opponentLabel,
        engine: cfg.mode === 'pass_and_play' ? 'local_2p' : cfg.mode,
        strength: cfg.strength,
        timeControl: cfg.timeControl,
        whiteMs: cfg.timeControl.baseMs,
        blackMs: cfg.timeControl.baseMs,
        initialFen: effectiveInitialFen,
        currentFen: effectiveInitialFen,
        moves: [],
        outcome: { status: 'ongoing' },
        resultToken: '*',
        startedAtIso: nowIso,
        updatedAtIso: nowIso,
        ...(isVariant ? { variantId } : {}),
        ...(isVariant && cfg.mode === 'variant_bot'
          ? { variantBotTier: sanitizeVariantBotTier(cfg.variantBotTier) }
          : {}),
        ...(initialVariantState
          ? { initialVariantState, variantState: initialVariantState }
          : {}),
      };
      setBoardFlipped(false);
      setZenMode(false);
      setWorkspace((prev) => ({ ...prev, activeGame: newGame }));
      setRoute('play');
      notify(`Started ${cfg.opponentLabel}`);
    },
    [notify]
  );

  const handleFinishAndArchive = useCallback((finished: ActiveGameRecord) => {
    setWorkspace((prev) => {
      const already = prev.completedGames.some((g) => g.id === finished.id);
      const nextCompleted: CompletedGameRecord[] = already
        ? prev.completedGames.map((g) => (g.id === finished.id ? finished : g))
        : [finished, ...prev.completedGames];
      return {
        ...prev,
        activeGame: finished,
        completedGames: nextCompleted.slice(0, 200),
      };
    });
  }, []);

  const handleUpdateClockMs = useCallback((whiteMs: number, blackMs: number) => {
    setWorkspace((prev) => {
      if (!prev.activeGame || prev.activeGame.outcome.status !== 'ongoing') return prev;
      if (prev.activeGame.whiteMs === whiteMs && prev.activeGame.blackMs === blackMs) return prev;
      return {
        ...prev,
        activeGame: {
          ...prev.activeGame,
          whiteMs,
          blackMs,
        },
      };
    });
  }, []);

  const handlePlayFromFen = useCallback(
    (
      target:
        | string
        | { fen: string; variantId?: VariantId; chess960Index?: number }
    ) => {
      const fen = typeof target === 'string' ? target : target.fen;
      const targetVariantId =
        typeof target === 'string' ? 'standard' : sanitizeVariantId(target.variantId);
      const chess960Index = typeof target === 'string' ? undefined : target.chess960Index;
      const prefs = workspace.settings.picker;
      const tc =
        TIME_CONTROL_PRESETS.find((t) => t.id === prefs.timeControlId) ??
        TIME_CONTROL_PRESETS[5];

      if (!isStandardVariant(targetVariantId)) {
        const tier = sanitizeVariantBotTier(prefs.variantBotTier);
        const tierLabel = tier === 'easy' ? 'Easy' : tier === 'strong' ? 'Strong' : 'Club';
        const cfg = getVariantConfig(targetVariantId);
        startNewGame(
          {
            mode: 'variant_bot',
            playerColor: prefs.colorChoice === 'b' ? 'b' : 'w',
            strength: { kind: 'elo', elo: tier === 'easy' ? 950 : tier === 'strong' ? 1850 : 1400 },
            opponentLabel: `${cfg.name} Bot (${tierLabel})`,
            timeControl: tc,
            variantId: targetVariantId,
            variantBotTier: tier,
            chess960Index,
          },
          fen
        );
        return;
      }

      startNewGame(
        {
          mode: 'stockfish19',
          playerColor: prefs.colorChoice === 'b' ? 'b' : 'w',
          strength:
            prefs.strength.kind === 'max'
              ? { kind: 'max' }
              : { kind: 'elo', elo: prefs.strength.elo },
          opponentLabel:
            prefs.strength.kind === 'max'
              ? 'Stockfish 19 Max'
              : `Stockfish 19 (${prefs.strength.elo})`,
          timeControl: tc,
        },
        fen
      );
    },
    [workspace.settings.picker, startNewGame]
  );

  // Command palette actions
  const commandActions: CommandPaletteAction[] = useMemo(
    () => [
      { id: 'nav-home', label: 'Go to Home', group: 'Navigation', shortcut: 'H', onSelect: () => setRoute('home') },
      { id: 'nav-play', label: 'Go to Play', group: 'Navigation', shortcut: 'P', onSelect: () => setRoute('play') },
      { id: 'nav-review', label: 'Go to Game Review', group: 'Navigation', shortcut: 'R', onSelect: () => setRoute('review') },
      { id: 'nav-history', label: 'Go to Archive', group: 'Navigation', onSelect: () => setRoute('history') },
      { id: 'nav-training', label: 'Go to Puzzles & Drills', group: 'Navigation', onSelect: () => setRoute('training') },
      { id: 'nav-studies', label: 'Go to Studies & Bookmarks', group: 'Navigation', shortcut: 'S', onSelect: () => setRoute('studies') },
      { id: 'nav-editor', label: 'Go to Board Editor', group: 'Navigation', onSelect: () => setRoute('editor') },
      { id: 'nav-stats', label: 'Go to Stats', group: 'Navigation', onSelect: () => setRoute('stats') },
      { id: 'nav-settings', label: 'Go to Settings', group: 'Navigation', onSelect: () => setRoute('settings') },
      {
        id: 'act-flip',
        label: 'Flip chessboard orientation',
        group: 'Board',
        shortcut: 'F',
        onSelect: () => {
          setBoardFlipped((f) => !f);
          notify('Board flipped');
        },
      },
      {
        id: 'act-zen',
        label: zenMode ? 'Exit Zen mode' : 'Enter Zen mode',
        group: 'Board',
        shortcut: 'Z',
        onSelect: () => {
          setRoute('play');
          setZenMode((z) => !z);
        },
      },
      {
        id: 'act-mode-toggle',
        label: `Toggle Dark/Light mode (currently ${
          (workspace.settings.colorMode ?? (getThemeTriad(workspace.settings.theme).isDark ? 'dark' : 'light')) === 'dark'
            ? 'Dark'
            : 'Light'
        })`,
        group: 'Theme',
        shortcut: 'T',
        onSelect: handleToggleColorMode,
      },
      ...THEME_FAMILIES.map((familyMeta) => ({
        id: `app-theme-${familyMeta.id}`,
        label: `Theme: ${familyMeta.label}`,
        group: 'Theme',
        onSelect: () => {
          const currentMode: ColorMode =
            workspace.settings.colorMode ?? (workspace.settings.theme ? resolveThemeFamilyAndMode(workspace.settings.theme).mode : 'dark');
          const nextThemeId = getThemeTriadId(familyMeta.id, currentMode);
          const nextTriad = getThemeTriad(familyMeta.id, currentMode);
          setWorkspace((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              theme: nextThemeId,
              themeFamily: familyMeta.id,
              colorMode: currentMode,
              customThemeActive: false,
            },
          }));
          notify(`Switched to ${nextTriad.label}`);
        },
      })),
      {
        id: 'app-theme-custom',
        label: 'Theme: Custom theme',
        group: 'Theme',
        onSelect: () => {
          setWorkspace((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              customThemeActive: true,
            },
          }));
          notify('Switched to Custom theme');
        },
      },
      {
        id: 'board-match-theme',
        label: 'Board Palette: Match theme',
        group: 'Board Theme',
        onSelect: () => {
          setWorkspace((prev) => ({
            ...prev,
            settings: { ...prev.settings, boardPalette: 'match' },
          }));
          notify('Board paired with theme');
        },
      },
      ...BOARD_THEMES.map((theme) => ({
        id: `theme-${theme.id}`,
        label: `Board Palette: ${theme.label}`,
        group: 'Board Theme',
        onSelect: () => {
          setWorkspace((prev) => ({
            ...prev,
            settings: { ...prev.settings, boardPalette: theme.id },
          }));
          notify(`Switched to ${theme.label} board`);
        },
      })),
      ...PIECE_STYLES.map((style) => ({
        id: `piece-style-${style.id}`,
        label: `Piece Style: ${style.label}`,
        group: 'Board Theme',
        onSelect: () => {
          setWorkspace((prev) => ({
            ...prev,
            settings: { ...prev.settings, pieceStyle: style.id },
          }));
          notify(`Switched to ${style.label} pieces`);
        },
      })),
      {
        id: 'act-battery',
        label: `${workspace.settings.lowBatteryMode ? 'Disable' : 'Enable'} Low Battery mode`,
        group: 'Accessibility',
        onSelect: () =>
          setWorkspace((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              lowBatteryMode: !prev.settings.lowBatteryMode,
            },
          })),
      },
    ],
    [workspace.settings, zenMode, notify, handleToggleColorMode]
  );

  const reviewableGames: CompletedGameRecord[] = useMemo(() => {
    const list = [...workspace.completedGames];
    if (
      workspace.activeGame &&
      workspace.activeGame.moves.length > 0 &&
      !list.some((g) => g.id === workspace.activeGame?.id)
    ) {
      list.unshift(workspace.activeGame);
    }
    return list;
  }, [workspace.completedGames, workspace.activeGame]);

  const handleSaveReviewSummary = (gameId: string, summary: GameReviewSummary) => {
    setWorkspace((prev) => {
      const updatedCompleted = prev.completedGames.map((g) =>
        g.id === gameId ? { ...g, review: summary } : g
      );
      if (
        prev.activeGame?.id === gameId &&
        !updatedCompleted.some((g) => g.id === gameId)
      ) {
        updatedCompleted.unshift({ ...prev.activeGame, review: summary });
      }
      return { ...prev, completedGames: updatedCompleted.slice(0, 200) };
    });
  };

  const handleUpdateStudies = useCallback(
    (nextStudies: StudyCollection[]) => {
      setWorkspace((prev) => ({ ...prev, studies: nextStudies }));
      void replaceAllStudiesInDb(nextStudies).catch((err) => {
        console.error('[studiesCatalogDb] Failed saving studies:', err);
        notify("Couldn't save your studies locally.");
      });
    },
    [notify]
  );

  const handleOpenBookmark = useCallback((draft: BookmarkDraft) => {
    setBookmarkDraft(draft);
  }, []);

  const handleConfirmBookmark = useCallback(
    (target: {
      studyId: string | null;
      newStudyName?: string;
      title: string;
      fen: string;
      pgn: string;
      notes: string;
      tags: string[];
      pieceStyle: string;
      linkedGameId?: string;
      variantId?: VariantId;
      variantState?: VariantRuntimeState;
    }) => {
      setWorkspace((prev) => {
        const chapterInput = {
          title: target.title,
          fen: target.fen,
          pgn: target.pgn,
          notes: target.notes,
          tags: target.tags,
          pieceStyle: target.pieceStyle,
          linkedGameId: target.linkedGameId,
          ...(target.variantId && target.variantId !== 'standard'
            ? { variantId: target.variantId }
            : {}),
          ...(target.variantState ? { variantState: target.variantState } : {}),
        };
        let nextStudies: StudyCollection[];
        if (!target.studyId) {
          const created = addStudyChapter(
            createStudyCollection(target.newStudyName || 'Saved Positions'),
            chapterInput
          );
          nextStudies = [created, ...prev.studies];
        } else {
          const existing = prev.studies.find((s) => s.id === target.studyId);
          if (!existing) {
            const created = addStudyChapter(
              createStudyCollection(target.newStudyName || 'Saved Positions'),
              chapterInput
            );
            nextStudies = [created, ...prev.studies];
          } else {
            const updated = addStudyChapter(existing, chapterInput);
            nextStudies = prev.studies.map((s) => (s.id === existing.id ? updated : s));
          }
        }
        void replaceAllStudiesInDb(nextStudies).catch((err) => {
          console.error('[studiesCatalogDb] Failed saving bookmark:', err);
        });
        return { ...prev, studies: nextStudies };
      });
      notify('Bookmarked to study');
    },
    [notify]
  );

  return (
    <PieceStyleContext.Provider value={workspace.settings.pieceStyle ?? 'classic'}>
    <div className="flex min-h-dvh flex-col overflow-x-clip parlor-canvas">
      {/* Single-Row Top Header (Desktop and Mobile <= 52px on mobile) */}
      {!zenMode && (
        <header className="lr-header-rail sticky top-0 z-30 shrink-0 backdrop-blur-md">
          <div className="mx-auto flex h-[54px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 md:h-[60px] lg:px-8">
            {/* Logo & Brand Mark (clean single-line, zero engine jargon underneath) */}
            <button
              type="button"
              onClick={() => setRoute('home')}
              className="flex shrink-0 items-center gap-2.5 text-left whitespace-nowrap"
            >
              <span className="lr-brand-medallion flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-9 sm:w-9">
                <CastleEmblem className="h-5 w-5 shrink-0 text-[var(--color-brass-text)] sm:h-6 sm:w-6" />
              </span>
              <span className="font-display text-base font-bold leading-none tracking-tight text-[var(--color-ivory)] sm:text-lg">
                Levi&apos;s Castle
              </span>
            </button>

            {/* Desktop Navigation Links: all 8 at >= 1100px (xl/lg+), 5 + More at 768px-1099px */}
            <nav aria-label="Main navigation" className="lr-nav-well hidden min-w-0 items-center gap-1 rounded-xl p-1 md:flex">
              {PRIMARY_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                const isOverflowItem = MORE_DESKTOP_IDS.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setRoute(item.id);
                    }}
                    className={`min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold xl:px-3 ${
                      isOverflowItem ? 'hidden xl:inline-flex' : 'inline-flex'
                    } ${
                      active
                        ? 'lr-keycap-primary-calm'
                        : 'lr-keycap-nav-idle'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              {/* Compact "More" menu for 768px–1279px so zero nav items wrap or overflow */}
              <div ref={moreMenuRef} className="relative xl:hidden">
                <button
                  type="button"
                  aria-expanded={moreMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setMoreMenuOpen((open) => !open)}
                  className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold ${
                    MORE_DESKTOP_IDS.includes(route)
                      ? 'lr-keycap-primary-calm'
                      : 'lr-keycap-nav-idle'
                  }`}
                >
                  <span>More</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
                {moreMenuOpen && (
                  <div
                    role="menu"
                    className="lr-bevel-elevated absolute right-0 top-full z-40 mt-2 w-44 rounded-xl p-1.5"
                  >
                    {PRIMARY_NAV_ITEMS.filter((it) => MORE_DESKTOP_IDS.includes(it.id)).map((item) => {
                      const Icon = item.icon;
                      const active = route === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            setRoute(item.id);
                          }}
                          className={`flex min-h-[38px] w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold ${
                            active
                              ? 'lr-keycap-primary-calm'
                              : 'lr-keycap-nav-idle'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </nav>

            {/* Utility actions: Command Palette, Theme, Settings */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                aria-label="Open command palette"
                onClick={() => setPaletteOpen(true)}
                className="lr-keycap-secondary inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 font-mono-tabular text-xs font-semibold"
              >
                <Command className="h-3.5 w-3.5 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
                <span className="hidden lg:inline">Ctrl+K</span>
              </button>

              <button
                type="button"
                data-testid="header-theme-cycle"
                aria-label={
                  (workspace.settings.colorMode ?? (getThemeTriad(workspace.settings.theme).isDark ? 'dark' : 'light')) === 'dark'
                    ? 'Switch to Light mode'
                    : 'Switch to Dark mode'
                }
                title={
                  (workspace.settings.colorMode ?? (getThemeTriad(workspace.settings.theme).isDark ? 'dark' : 'light')) === 'dark'
                    ? 'Switch to Light mode'
                    : 'Switch to Dark mode'
                }
                onClick={handleToggleColorMode}
                className="lr-keycap-secondary flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
              >
                {(workspace.settings.colorMode ?? (getThemeTriad(workspace.settings.theme).isDark ? 'dark' : 'light')) === 'dark' ? (
                  <Sun className="h-4 w-4 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                data-testid="header-settings-btn"
                aria-label="Settings"
                title="Settings"
                onClick={() => setRoute('settings')}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  route === 'settings'
                    ? 'lr-keycap-primary-calm'
                    : 'lr-keycap-secondary'
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Content Viewport (natural document scrolling, generous breathing room) */}
      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 pb-20 sm:px-6 md:pb-16 lg:px-8">
        {route === 'home' && (
          <HomeScreen
            workspace={workspace}
            onChangePickerPrefs={(picker) =>
              setWorkspace((prev) => ({
                ...prev,
                settings: { ...prev.settings, picker },
              }))
            }
            onStartMatch={(cfg) => startNewGame(cfg)}
            onResumeActive={() => setRoute('play')}
            onNavigate={setRoute}
            onAnalyzeFen={(fen) => {
              setCustomAnalyzeFen(fen);
              setRoute('review');
            }}
          />
        )}

        {route === 'play' && (
          <PlayScreen
            game={workspace.activeGame}
            settings={workspace.settings}
            zenMode={zenMode}
            onToggleZenMode={() => setZenMode((z) => !z)}
            onUpdateGame={(next) =>
              setWorkspace((prev) => ({ ...prev, activeGame: next }))
            }
            onFinishAndArchiveGame={handleFinishAndArchive}
            onOpenReview={() => {
              if (workspace.activeGame) setSelectedReviewGameId(workspace.activeGame.id);
              setCustomAnalyzeFen(null);
              setRoute('review');
            }}
            onNotify={notify}
            boardFlipped={boardFlipped}
            onToggleFlip={() => {
              setBoardFlipped((f) => !f);
              notify('Board flipped');
            }}
            onBookmarkPosition={handleOpenBookmark}
            onUpdateClockMs={handleUpdateClockMs}
          />
        )}

        {route === 'review' && (
          <ReviewScreen
            games={reviewableGames}
            selectedGameId={selectedReviewGameId}
            initialCustomFen={customAnalyzeFen}
            reviewDepth={workspace.settings.stockfishReviewDepth}
            boardPalette={resolveEffectiveBoardPalette(
              workspace.settings.themeFamily ?? workspace.settings.theme,
              workspace.settings.boardPalette,
              workspace.settings.colorMode
            )}
            appTheme={workspace.settings.theme}
            onSelectGame={(id) => {
              setCustomAnalyzeFen(null);
              setSelectedReviewGameId(id);
            }}
            onSaveReviewSummary={handleSaveReviewSummary}
            onPlayFromFen={handlePlayFromFen}
            onSaveToStudy={handleOpenBookmark}
            onNotify={notify}
          />
        )}

        {route === 'history' && (
          <HistoryScreen
            games={workspace.completedGames}
            onImportGame={(record) =>
              setWorkspace((prev) => ({
                ...prev,
                completedGames: [record, ...prev.completedGames].slice(0, 200),
              }))
            }
            onOpenReview={(id) => {
              setCustomAnalyzeFen(null);
              setSelectedReviewGameId(id);
              setRoute('review');
            }}
            onPlayFromFen={handlePlayFromFen}
            onNotify={notify}
          />
        )}

        {route === 'training' && (
          <TrainingScreen
            puzzleState={workspace.puzzles}
            openingState={workspace.openings}
            visionBest={workspace.visionBest}
            lowBatteryMode={workspace.settings.lowBatteryMode}
            boardPalette={resolveEffectiveBoardPalette(
              workspace.settings.themeFamily ?? workspace.settings.theme,
              workspace.settings.boardPalette,
              workspace.settings.colorMode
            )}
            onUpdatePuzzles={(puzzles) =>
              setWorkspace((prev) => ({ ...prev, puzzles }))
            }
            onUpdateOpenings={(openings) =>
              setWorkspace((prev) => ({ ...prev, openings }))
            }
            onUpdateVisionBest={(visionBest) =>
              setWorkspace((prev) => ({ ...prev, visionBest }))
            }
            onSaveToStudy={handleOpenBookmark}
            onNotify={notify}
          />
        )}

        {route === 'studies' && (
          <StudiesScreen
            studies={workspace.studies}
            boardPalette={resolveEffectiveBoardPalette(
              workspace.settings.themeFamily ?? workspace.settings.theme,
              workspace.settings.boardPalette,
              workspace.settings.colorMode
            )}
            onUpdateStudies={handleUpdateStudies}
            onOpenInReview={(target) => {
              setCustomAnalyzeFen(target);
              setRoute('review');
            }}
            onPlayFromFen={handlePlayFromFen}
            onNotify={notify}
          />
        )}

        {route === 'editor' && (
          <BoardEditorScreen
            boardPalette={resolveEffectiveBoardPalette(
              workspace.settings.themeFamily ?? workspace.settings.theme,
              workspace.settings.boardPalette,
              workspace.settings.colorMode
            )}
            appTheme={workspace.settings.theme}
            onPlayFromFen={handlePlayFromFen}
            onAnalyzeFen={(fen) => {
              setCustomAnalyzeFen(fen);
              setRoute('review');
            }}
            onSaveToStudy={handleOpenBookmark}
            onNotify={notify}
          />
        )}

        {route === 'stats' && (
          <StatsScreen workspace={workspace} loading={!hydrated} />
        )}

        {route === 'settings' && (
          <SettingsScreen
            workspace={workspace}
            onUpdateSettings={(settings: AppSettings) => {
              setWorkspace((prev) => ({ ...prev, settings }));
              notify('Settings saved');
            }}
            onOpenLicenses={() => setLicensesOpen(true)}
            onWipeAllData={async () => {
              const reset = await wipeWorkspaceStorage();
              setWorkspace(reset);
              setSelectedReviewGameId(null);
              setCustomAnalyzeFen(null);
              notify('Game data reset');
            }}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile 5-Tab Bottom Bar (< 768px) */}
      {!zenMode && (
        <nav
          aria-label="Mobile navigation"
          className="sticky bottom-0 z-30 border-t border-[var(--color-parlor-border)] bg-[var(--color-parlor-shell)]/95 pb-safe backdrop-blur-md md:hidden"
        >
          <div className="grid grid-cols-5 px-2 py-1.5">
            {MOBILE_BOTTOM_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = tab.id === 'tools' ? mobileToolsOpen : route === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-label={tab.label}
                  onClick={() => {
                    if (tab.id === 'tools') {
                      setMobileToolsOpen(true);
                    } else {
                      setRoute(tab.id);
                    }
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'text-[var(--color-brass-text)]'
                      : 'text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Mobile Tools Bottom Sheet */}
      <MobileBottomSheet
        open={mobileToolsOpen}
        title="Tools"
        onClose={() => setMobileToolsOpen(false)}
      >
        <div className="grid grid-cols-2 gap-2.5 py-1">
          <button
            type="button"
            onClick={() => {
              setMobileToolsOpen(false);
              setRoute('studies');
            }}
            className="lr-card-btn-3d flex items-center gap-2.5 rounded-xl p-3 text-left"
          >
            <BookMarked className="h-4 w-4 text-[var(--color-brass-text)]" />
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Studies</p>
              <p className="text-[10px] text-[var(--color-ivory-subtle)]">Saved positions</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileToolsOpen(false);
              setRoute('editor');
            }}
            className="lr-card-btn-3d flex items-center gap-2.5 rounded-xl p-3 text-left"
          >
            <Grid className="h-4 w-4 text-[var(--color-brass-text)]" />
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Board Editor</p>
              <p className="text-[10px] text-[var(--color-ivory-subtle)]">Set up positions</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileToolsOpen(false);
              setRoute('history');
            }}
            className="lr-card-btn-3d flex items-center gap-2.5 rounded-xl p-3 text-left"
          >
            <History className="h-4 w-4 text-[var(--color-brass-text)]" />
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Game Archive</p>
              <p className="text-[10px] text-[var(--color-ivory-subtle)]">Saved matches</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileToolsOpen(false);
              setRoute('stats');
            }}
            className="lr-card-btn-3d flex items-center gap-2.5 rounded-xl p-3 text-left"
          >
            <Trophy className="h-4 w-4 text-[var(--color-brass-text)]" />
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Stats</p>
              <p className="text-[10px] text-[var(--color-ivory-subtle)]">Ratings & wins</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileToolsOpen(false);
              setRoute('settings');
            }}
            className="lr-card-btn-3d col-span-2 flex items-center gap-2.5 rounded-xl p-3 text-left"
          >
            <Settings className="h-4 w-4 text-[var(--color-brass-text)]" />
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Settings</p>
              <p className="text-[10px] text-[var(--color-ivory-subtle)]">Theme &amp; preferences</p>
            </div>
          </button>
        </div>
      </MobileBottomSheet>

      {/* Global Modals */}
      <CommandPalette
        open={paletteOpen}
        actions={commandActions}
        onClose={() => setPaletteOpen(false)}
      />

      <LicensesModal
        open={licensesOpen}
        onClose={() => setLicensesOpen(false)}
      />

      <BookmarkStudyModal
        open={bookmarkDraft !== null}
        draft={bookmarkDraft}
        studies={workspace.studies}
        activePieceStyle={workspace.settings.pieceStyle ?? 'classic'}
        onClose={() => setBookmarkDraft(null)}
        onSave={handleConfirmBookmark}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 right-4 z-50 rounded-lg border border-[var(--color-brass)] bg-[var(--color-parlor-modal)] px-4 py-2.5 text-xs font-semibold text-[var(--color-ivory)] shadow-xl md:bottom-5"
        >
          {toast}
        </div>
      )}
    </div>
    </PieceStyleContext.Provider>
  );
}
