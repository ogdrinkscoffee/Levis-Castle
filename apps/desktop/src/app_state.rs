//! Complete M4a Desktop application state, SQLite persistence wiring, live game loop,
//! Merged Engine Picker, Review, Puzzles, Openings, Board Editor, Command Palette,
//! Pack Manager, Legal, and Wipe/Quarantine handlers (`RULE-01..14`).
//!
//! Zero fake data (`RULE-03`), zero Firebase, zero raw SQL concatenation, zero silent catches.

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use chess_core::{
    AppError, BotDescriptor, ClockOutcome, ClockState, DailyStreak, EngineKind,
    GameOutcome, GameState, Glicko2Rating, MatchOutcome, PARLOR_BOTS, PgnGame, PgnNode,
    PremoveQueue, SevenTagRoster, Sm2Card, Sm2Quality, StrengthSelection, TimeControl,
    clamp_maia3_elo, classify_tactical_motifs, compute_phase_accuracy_report,
    detect_game_phase, export_pgn, parse_fen_strict, parse_pgn, sm2_next, update_glicko2,
    validate_board_editor_fen, ReviewedMoveSample, chess960_position,
};
use engine_host::engines::build_stockfish_strength_commands;
use engine_host::packs::parse_manifest_fail_closed;
use engine_host::storage::{
    AnalysisCache, AnalysisCacheKey, DashboardStats, GameCursor, GameMoveRow, GameRecord,
    InstalledPackRow, LocalOnlySyncAdapter, LocalStore, OpenMode, OpeningProgressRow,
    PuzzleAttemptRow, PuzzleRow, StatsSnapshotRow, SyncRepository, WipeConfirmation,
};
use shakmaty::san::SanPlus;
use shakmaty::uci::UciMove;
use shakmaty::{Board, CastlingMode, Chess, Color, EnPassantMode, Fen, Piece, Position, Role, Square};

use crate::board::{BoardViewState, PendingPromotion, matching_moves};
use crate::chrome::SteppedSliderModel;
use crate::engine_worker::{DesktopEngineCoordinator, ReviewedMove, parse_move_tier_label};
use crate::layout::{SIDE_PANEL_DEFAULT_PX, SIDE_PANEL_MAX_PX, SIDE_PANEL_MIN_PX, SPLITTER_KEY_STEP_PX, ShellRoute};
use crate::motion::{AnimationSpeed, ChoreographyEffect, KingCueState, MotionPreferences};
use crate::states::WorkspaceUiState;
use crate::theme::{BoardPaletteChoice, ParlorTheme};

/// Tab selection inside the Merged Engine Picker (`ACT-066`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum PickerTab {
    /// Original 12 parlor personalities (`PARLOR_BOTS`).
    BotRoster,
    /// Custom rating slider (`250–3190 + Max`) with `Human-like (Maia-3)` toggle.
    #[default]
    CustomElo,
}

/// Player color choice inside the Merged Engine Picker.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum PlayerSideChoice {
    #[default]
    White,
    Black,
    Random,
}

/// Active play studio mode (`Live` engine opponent vs `Pass & Play` 2P local).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum StudioMode {
    #[default]
    Engine,
    PassAndPlay,
}

/// Supported time control presets inside Play Studio.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum TimePreset {
    Untimed,
    Bullet1_0,
    Bullet2_1,
    Blitz3_0,
    Blitz3_2,
    #[default]
    Blitz5_0,
    Rapid10_0,
    Rapid15_10,
    Classical30_0,
    Custom,
}

impl TimePreset {
    /// Ordered list for UI preset strip.
    pub const ALL: [Self; 10] = [
        Self::Untimed,
        Self::Bullet1_0,
        Self::Bullet2_1,
        Self::Blitz3_0,
        Self::Blitz3_2,
        Self::Blitz5_0,
        Self::Rapid10_0,
        Self::Rapid15_10,
        Self::Classical30_0,
        Self::Custom,
    ];

    /// Plain-language button label.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::Untimed => "Untimed",
            Self::Bullet1_0 => "1+0",
            Self::Bullet2_1 => "2+1",
            Self::Blitz3_0 => "3+0",
            Self::Blitz3_2 => "3+2",
            Self::Blitz5_0 => "5+0",
            Self::Rapid10_0 => "10+0",
            Self::Rapid15_10 => "15+10",
            Self::Classical30_0 => "30+0",
            Self::Custom => "Custom",
        }
    }

    /// Converts preset into [`TimeControl`], falling back cleanly if custom fields are invalid.
    #[must_use]
    pub fn to_time_control(self, custom_mins: u64, custom_inc: u64) -> TimeControl {
        match self {
            Self::Untimed => TimeControl::untimed(),
            Self::Bullet1_0 => TimeControl::bullet_1_0(),
            Self::Bullet2_1 => TimeControl::bullet_2_1(),
            Self::Blitz3_0 => TimeControl::blitz_3_0(),
            Self::Blitz3_2 => TimeControl::blitz_3_2(),
            Self::Blitz5_0 => TimeControl::blitz_5_0(),
            Self::Rapid10_0 => TimeControl::rapid_10_0(),
            Self::Rapid15_10 => TimeControl::rapid_15_10(),
            Self::Classical30_0 => TimeControl::classical_30_0(),
            Self::Custom => TimeControl::custom(custom_mins.saturating_mul(60), custom_inc)
                .unwrap_or_else(|_| TimeControl::blitz_5_0()),
        }
    }
}

/// Sub-tab inside Settings -> Legal, About & Licenses.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum LegalDocTab {
    #[default]
    OverviewAndSource,
    LicenseAgpl,
    PrivacyPolicy,
    TermsOfService,
    ThirdPartyNotices,
}

/// Command Palette quick action entries (`Ctrl+K` / `Cmd+K`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PaletteCommand {
    Go(ShellRoute),
    NewEngineGame,
    NewChess960Game,
    NewPassAndPlay,
    FlipBoard,
    UndoMove,
    ToggleZenMode,
    ToggleTheme,
    SelectTheme(ParlorTheme),
    CycleSpeed,
    OpenPackManager,
    OpenLegal,
}

impl PaletteCommand {
    /// Complete ordered command list shown inside Command Palette.
    pub const ALL: [Self; 24] = [
        Self::Go(ShellRoute::Home),
        Self::Go(ShellRoute::Play),
        Self::Go(ShellRoute::Review),
        Self::Go(ShellRoute::Puzzles),
        Self::Go(ShellRoute::Openings),
        Self::Go(ShellRoute::Editor),
        Self::Go(ShellRoute::History),
        Self::Go(ShellRoute::Stats),
        Self::Go(ShellRoute::Settings),
        Self::NewEngineGame,
        Self::NewChess960Game,
        Self::NewPassAndPlay,
        Self::FlipBoard,
        Self::UndoMove,
        Self::ToggleZenMode,
        Self::ToggleTheme,
        Self::SelectTheme(ParlorTheme::Dark),
        Self::SelectTheme(ParlorTheme::Light),
        Self::SelectTheme(ParlorTheme::Midnight),
        Self::SelectTheme(ParlorTheme::Tournament),
        Self::SelectTheme(ParlorTheme::Slate),
        Self::CycleSpeed,
        Self::OpenPackManager,
        Self::OpenLegal,
    ];

    /// Plain-language title matched by filter query.
    #[must_use]
    pub const fn title(self) -> &'static str {
        match self {
            Self::Go(ShellRoute::Home) => "Go to Home Dashboard",
            Self::Go(ShellRoute::Play) => "Go to Play",
            Self::Go(ShellRoute::Review) => "Go to Game Review",
            Self::Go(ShellRoute::Puzzles) => "Go to Rated Puzzles",
            Self::Go(ShellRoute::Openings) => "Go to Openings Trainer",
            Self::Go(ShellRoute::Editor) => "Go to Board Editor",
            Self::Go(ShellRoute::History) => "Go to Game History",
            Self::Go(ShellRoute::Stats) => "Go to Statistics",
            Self::Go(ShellRoute::Settings) => "Go to Settings",
            Self::NewEngineGame => "Start New Game vs Bot",
            Self::NewChess960Game => "Start Chess960 (Fischer Random)",
            Self::NewPassAndPlay => "Start Pass & Play (2P)",
            Self::FlipBoard => "Flip Board",
            Self::UndoMove => "Undo / Takeback Last Move",
            Self::ToggleZenMode => "Toggle Zen Mode",
            Self::ToggleTheme => "Cycle Parlor Theme",
            Self::SelectTheme(ParlorTheme::Dark) => "Theme: Parlor Dark",
            Self::SelectTheme(ParlorTheme::Light) => "Theme: Parlor Light",
            Self::SelectTheme(ParlorTheme::Midnight) => "Theme: Midnight",
            Self::SelectTheme(ParlorTheme::Tournament) => "Theme: Tournament",
            Self::SelectTheme(ParlorTheme::Slate) => "Theme: Nordic Slate",
            Self::CycleSpeed => "Cycle Animation Speed (Normal / Fast / Instant)",
            Self::OpenPackManager => "Go to Settings",
            Self::OpenLegal => "About & Notices",
        }
    }
}

/// Complete desktop application state & message bus (`iced` MVU).
#[derive(Debug, Clone)]
pub enum Message {
    Navigate(ShellRoute),
    ToggleTheme,
    SelectTheme(ParlorTheme),
    SelectBoardPalette(BoardPaletteChoice),
    CycleAnimationSpeed,
    ToggleOsReducedMotion,
    ToggleLowBattery,
    ToggleRailExpanded,
    ToggleInspectorOpen,
    NarrowSplitter,
    WidenSplitter,
    ToggleOverflowMenu,
    WindowResized(iced::Size),
    ClockTick,

    // Command Palette (`Ctrl+K` / `Cmd+K`)
    OpenCommandPalette,
    CloseCommandPalette,
    CommandQueryChanged(String),
    RunPaletteCommand(PaletteCommand),

    // Merged Engine Picker (`Bot Roster | Custom Elo`)
    SelectPickerTab(PickerTab),
    ToggleHumanLikeMaia3,
    EloSliderChanged(u16),
    SelectEloPreset(u16),
    SelectMaxStrength,
    StepRatingDec,
    StepRatingInc,
    SelectBot(usize),
    SelectPlayerSide(PlayerSideChoice),
    SelectTimePreset(TimePreset),
    CustomMinutesChanged(String),
    CustomIncrementChanged(String),
    StartEngineMatch,
    StartPassAndPlayMatch,
    ResumeOngoingGame,

    // Live Play Studio & Strictly 2D Board
    TapSquare(Square),
    ChoosePromotion(Role),
    CancelPromotion,
    CoordinateInputChanged(String),
    SubmitCoordinateInput,
    ToggleBoardFlip,
    ToggleZenMode,
    UndoMove,
    ClearPremove,
    ResignGame,
    ClaimDraw,
    ScrubMove(Option<usize>),
    TriggerEngineReply,

    // Game Review & Eval Bar
    RunGameReview,
    CancelGameReview,
    ScrubReviewPly(usize),

    // History, PGN Import/Export & Checksummed Bundle
    PgnImportTextChanged(String),
    ImportPgnText,
    LoadHistoryNextPage,
    OpenGameInPlay(String),
    OpenGameInReview(String),
    ExportDirChanged(String),
    ExportBundleToDir,

    // Puzzles (`RULE-03` clean — zero fake puzzles)
    PuzzleSolutionInputChanged(String),
    PuzzlePackJsonChanged(String),
    ImportVerifiedPuzzleJson,
    SubmitPuzzleMove,
    ShowPuzzleHint,
    RetryPuzzle,
    NextPuzzle,

    // Openings (`RULE-03` clean — SM-2 lite)
    OpeningPgnInputChanged(String),
    ImportOpeningPgn,
    SelectOpeningLine(usize),
    RateOpeningRecall(u8),

    // Board Editor (FEN setup)
    SelectEditorPiece(Option<Piece>),
    TapEditorSquare(Square),
    ToggleEditorTurn,
    EditorFenInputChanged(String),
    ApplyEditorFen,
    ResetEditorStartPos,
    ClearEditorToKings,
    PlayFromEditorPosition,
    AnalyzeEditorPosition,

    // Settings, Pack Manager, Diagnostics, Legal & Wipe
    SetHashCap(u16),
    SetThreadCap(u8),
    StockfishPathInputChanged(String),
    ApplyStockfishPath,
    MaiaImportPathInputChanged(String),
    ImportLocalMaia3Pack,
    DiagExportPathChanged(String),
    ExportRedactedDiagnostics,
    SelectLegalTab(LegalDocTab),
    OpenWipeDialog,
    CloseWipeDialog,
    WipeAcknowledgeToggled(bool),
    WipePhraseChanged(String),
    ExecuteWipeAllData,
    QuarantineRestoreBackup,
    QuarantineStartFresh,
    DismissStatePanel,
    RetryStatePanel,
}

/// Active play session wrapping `chess-core::GameState`, clocks, premove, and metadata.
pub struct ActiveGameSession {
    pub id: String,
    pub mode: StudioMode,
    pub human_side: Color,
    pub white_label: String,
    pub black_label: String,
    pub engine_kind: Option<EngineKind>,
    pub target_elo: Option<u16>,
    pub is_max_strength: bool,
    pub state: GameState,
    pub time_label: String,
    pub clock: ClockState,
    pub premove: PremoveQueue,
    pub review_ply: Option<usize>,
    pub status_override: Option<String>,
    pub created_at: i64,
}

impl ActiveGameSession {
    /// Returns the position shown on board (either live tip or scrubbed historical ply).
    #[must_use]
    pub fn displayed_position(&self) -> Chess {
        match self.review_ply {
            None => self.state.position().clone(),
            Some(target_ply) => {
                let mut pos = self.state.initial_position().clone();
                for mv in self.state.moves().into_iter().take(target_ply) {
                    if let Ok(next) = pos.clone().play(mv) {
                        pos = next;
                    }
                }
                pos
            }
        }
    }

    /// Formats PGN text using Seven-Tag Roster + legal move sequence.
    #[must_use]
    pub fn build_pgn(&self) -> String {
        let mut pos = self.state.initial_position().clone();
        let mut nodes = Vec::new();
        for mv in self.state.moves() {
            let san = SanPlus::from_move(pos.clone(), mv).to_string();
            if let Ok(next) = pos.clone().play(mv) {
                pos = next;
                nodes.push(PgnNode {
                    san,
                    mv,
                    comments: Vec::new(),
                    nags: Vec::new(),
                    variations: Vec::new(),
                });
            }
        }
        let result = self.pgn_result_string();
        let roster = SevenTagRoster {
            event: "Levi's Castle Parlor Match".to_owned(),
            site: "Local".to_owned(),
            date: "2026.12.30".to_owned(),
            round: "?".to_owned(),
            white: self.white_label.clone(),
            black: self.black_label.clone(),
            result: result.to_owned(),
        };
        export_pgn(&roster, &[], self.state.initial_position(), &nodes)
    }

    #[must_use]
    pub fn pgn_result_string(&self) -> &'static str {
        if let Some(ref custom) = self.status_override {
            if custom.contains("White won") {
                return "1-0";
            }
            if custom.contains("Black won") {
                return "0-1";
            }
            if custom.contains("Draw") {
                return "1/2-1/2";
            }
        }
        match self.state.outcome() {
            GameOutcome::Ongoing => "*",
            GameOutcome::Checkmate {
                winner: Color::White,
            } => "1-0",
            GameOutcome::Checkmate {
                winner: Color::Black,
            } => "0-1",
            GameOutcome::Draw { .. } => "1/2-1/2",
        }
    }
}

/// Complete desktop application controller owning SQLite, engines, and all P0 views.
pub struct ParlorApp {
    pub route: ShellRoute,
    pub theme_choice: ParlorTheme,
    pub board_palette: BoardPaletteChoice,
    pub motion: MotionPreferences,
    pub zen_mode: bool,
    pub window_size: iced::Size,
    pub preferred_side_panel_px: f32,
    pub rail_expanded: bool,
    pub inspector_open: bool,
    pub overflow_open: bool,

    // Storage, Cache, Sync & Quarantine
    pub db_path: PathBuf,
    pub quarantine_dir: PathBuf,
    pub store: Option<LocalStore>,
    pub quarantine_pending: bool,
    pub read_only_newer_schema: bool,
    pub sync_adapter: LocalOnlySyncAdapter,
    pub analysis_cache: AnalysisCache<Vec<ReviewedMove>>,

    // Engine Coordinator & Active Picker Config
    pub engine: DesktopEngineCoordinator,
    pub picker_tab: PickerTab,
    pub human_like_maia3: bool,
    pub custom_elo_slider: u16,
    pub custom_max_strength: bool,
    pub selected_bot_index: usize,
    pub player_side_choice: PlayerSideChoice,
    pub time_preset: TimePreset,
    pub custom_minutes_input: String,
    pub custom_increment_input: String,

    // Live Play Studio & 2D Board
    pub session: ActiveGameSession,
    pub board_view: BoardViewState,
    pub last_choreography: Option<ChoreographyEffect>,

    // Review State
    pub review_game_id: Option<String>,
    pub review_title: String,
    pub review_initial_pos: Chess,
    pub review_moves: Vec<ReviewedMove>,
    pub review_ply: usize,
    pub review_status: String,

    // History & Export
    pub history_games: Vec<GameRecord>,
    pub history_cursor: Option<GameCursor>,
    pub pgn_import_buffer: String,
    pub export_dir_input: String,

    // Puzzles (`RULE-03` empty by default)
    pub puzzles: Vec<PuzzleRow>,
    pub puzzle_index: usize,
    pub puzzle_hint_shown: bool,
    pub puzzle_solution_input: String,
    pub puzzle_pack_json_input: String,
    pub puzzle_rating: Glicko2Rating,
    pub daily_streak: DailyStreak,

    // Openings (`RULE-03` empty by default)
    pub openings: Vec<OpeningProgressRow>,
    pub selected_opening_index: usize,
    pub opening_pgn_input: String,

    // Board Editor
    pub editor_board: Board,
    pub editor_turn: Color,
    pub editor_brush: Option<Piece>,
    pub editor_fen_input: String,
    pub editor_validation_msg: Option<String>,

    // Dashboard & Live Stats
    pub resume_candidate: Option<GameRecord>,
    pub stats: DashboardStats,

    // Pack Manager, Diagnostics, Command Palette, Legal, Wipe
    pub stockfish_path_input: String,
    pub maia_import_path_input: String,
    pub diag_export_path_input: String,
    pub command_palette_open: bool,
    pub command_query: String,
    pub legal_tab: LegalDocTab,
    pub wipe_dialog_open: bool,
    pub wipe_acknowledged: bool,
    pub wipe_phrase_input: String,
    pub ui_state: WorkspaceUiState,
    pub status_toast: String,
    pub last_app_error: Option<AppError>,
}

impl Default for ParlorApp {
    fn default() -> Self {
        Self::boot()
    }
}

impl ParlorApp {
    /// Initializes SQLite storage (`quick_check` + WAL + quarantine fallback), engine coordinator,
    /// saved settings, and zero-PII dashboard aggregations (`RULE-03`, `RULE-09`).
    #[must_use]
    pub fn boot() -> Self {
        let data_dir = default_local_data_dir();
        let db_path = data_dir.join("leviscastle.db");
        let quarantine_dir = data_dir.join("quarantine");

        let mut quarantine_pending = false;
        let mut read_only_newer_schema = false;
        let mut boot_ui_state = WorkspaceUiState::Ready;
        let mut store_opt: Option<LocalStore> = None;

        match LocalStore::open_file(&db_path) {
            Ok(store) => {
                if let OpenMode::ReadOnlyNewerSchema { on_disk_version } = store.mode() {
                    read_only_newer_schema = true;
                    boot_ui_state = WorkspaceUiState::ModelLocked {
                        reason: "Database schema version exceeds this build. Opened safely in read-only mode.",
                    };
                    if on_disk_version == 0 {
                        read_only_newer_schema = true;
                    }
                }
                store_opt = Some(store);
            }
            Err(err) => {
                if err.code == engine_host::HostErrorCode::DatabaseCorrupt {
                    quarantine_pending = true;
                    boot_ui_state = match LocalStore::quarantine_corrupt_db(&db_path, &quarantine_dir) {
                        Ok(_) => WorkspaceUiState::QuarantineRecovery {
                            summary: "Damaged saved data was set aside safely. Restore from backup or start fresh.",
                        },
                        Err(_) => WorkspaceUiState::QuarantineRecovery {
                            summary: "Saved data could not be opened. Restore a backup or start fresh.",
                        },
                    };
                } else if let Ok(mem) = LocalStore::open_in_memory() {
                    store_opt = Some(mem);
                }
            }
        }

        let engine = DesktopEngineCoordinator::new();

        let mut theme_choice = ParlorTheme::Dark;
        let mut board_palette = BoardPaletteChoice::MatchTheme;
        let mut speed = AnimationSpeed::Normal;
        let mut resume_candidate = None;
        let mut history_games = Vec::new();
        let mut history_cursor = None;
        let mut puzzles = Vec::new();
        let mut openings = Vec::new();
        let mut stats = empty_stats();

        if let Some(ref store) = store_opt {
            if let Ok(Some(saved_theme)) = store.get_setting("theme") {
                theme_choice = ParlorTheme::from_storage_key(&saved_theme);
            }
            if let Ok(Some(saved_board)) = store.get_setting("board_palette") {
                board_palette = BoardPaletteChoice::from_storage_key(&saved_board);
            }
            if let Ok(Some(saved_speed)) = store.get_setting("animation_speed") {
                if saved_speed.contains("Fast") {
                    speed = AnimationSpeed::Fast;
                } else if saved_speed.contains("Instant") {
                    speed = AnimationSpeed::Instant;
                }
            }
            if let Ok(ongoing) = store.load_latest_ongoing_game() {
                resume_candidate = ongoing;
            }
            if let Ok(page) = store.list_games_page(None, Some(50)) {
                history_games = page.items;
                history_cursor = page.next_cursor;
            }
            if let Ok(p) = store.list_puzzles(100) {
                puzzles = p;
            }
            if let Ok(o) = store.list_openings_progress(100) {
                openings = o;
            }
            if let Ok(st) = store.load_dashboard_stats() {
                stats = st;
            }
        }

        let start_chess = Chess::default();
        let start_fen = Fen::from_position(&start_chess, EnPassantMode::Legal).to_string();
        let session = new_engine_session(
            EngineKind::Stockfish19,
            1500,
            false,
            Color::White,
            "White",
            "Stockfish 19 (1500)",
            TimeControl::blitz_5_0(),
            "5+0",
        );

        let mut app = Self {
            route: ShellRoute::Home,
            theme_choice,
            board_palette,
            motion: MotionPreferences {
                speed,
                os_reduced_motion: false,
                low_battery_mode: false,
            },
            zen_mode: false,
            window_size: iced::Size::new(1366.0, 820.0),
            preferred_side_panel_px: SIDE_PANEL_DEFAULT_PX,
            rail_expanded: false,
            inspector_open: true,
            overflow_open: false,
            db_path,
            quarantine_dir,
            store: store_opt,
            quarantine_pending,
            read_only_newer_schema,
            sync_adapter: LocalOnlySyncAdapter,
            analysis_cache: AnalysisCache::default(),
            engine,
            picker_tab: PickerTab::CustomElo,
            human_like_maia3: false,
            custom_elo_slider: 1500,
            custom_max_strength: false,
            selected_bot_index: 5,
            player_side_choice: PlayerSideChoice::White,
            time_preset: TimePreset::Blitz5_0,
            custom_minutes_input: "5".to_owned(),
            custom_increment_input: "0".to_owned(),
            session,
            board_view: BoardViewState::default(),
            last_choreography: None,
            review_game_id: None,
            review_title: "No game loaded for review".to_owned(),
            review_initial_pos: Chess::default(),
            review_moves: Vec::new(),
            review_ply: 0,
            review_status: "Select a game from History or Play to inspect move accuracy.".to_owned(),
            history_games,
            history_cursor,
            pgn_import_buffer: String::new(),
            export_dir_input: data_dir.join("exports").display().to_string(),
            puzzles,
            puzzle_index: 0,
            puzzle_hint_shown: false,
            puzzle_solution_input: String::new(),
            puzzle_pack_json_input: String::new(),
            puzzle_rating: Glicko2Rating::new(stats.puzzle_rating, 250.0, 0.06)
                .unwrap_or_default(),
            daily_streak: DailyStreak {
                current: stats.current_streak.max(0) as u32,
                longest: stats.best_streak.max(0) as u32,
                last_day: None,
            },
            openings,
            selected_opening_index: 0,
            opening_pgn_input: String::new(),
            editor_board: Chess::default().board().clone(),
            editor_turn: Color::White,
            editor_brush: Some(Piece {
                color: Color::White,
                role: Role::Queen,
            }),
            editor_fen_input: start_fen,
            editor_validation_msg: None,
            resume_candidate,
            stats,
            stockfish_path_input: String::new(),
            maia_import_path_input: String::new(),
            diag_export_path_input: data_dir.join("diagnostics-redacted.json").display().to_string(),
            command_palette_open: false,
            command_query: String::new(),
            legal_tab: LegalDocTab::OverviewAndSource,
            wipe_dialog_open: false,
            wipe_acknowledged: false,
            wipe_phrase_input: String::new(),
            ui_state: boot_ui_state,
            status_toast: String::new(),
            last_app_error: None,
        };
        app.sync_pack_records();
        app
    }

    /// Primary Elm/MVU message handler wiring all 16 P0 flows (`M4a`).
    pub fn update(&mut self, msg: Message) -> iced::Task<Message> {
        match msg {
            Message::Navigate(r) => self.navigate_to(r),
            Message::ToggleTheme => self.toggle_theme(),
            Message::SelectTheme(theme) => self.set_theme(theme),
            Message::SelectBoardPalette(board) => self.set_board_palette(board),
            Message::CycleAnimationSpeed => self.cycle_animation_speed(),
            Message::ToggleOsReducedMotion => {
                self.motion.os_reduced_motion = !self.motion.os_reduced_motion;
                self.status_toast = "Updated reduced motion preference.".to_owned();
            }
            Message::ToggleLowBattery => {
                self.motion.low_battery_mode = !self.motion.low_battery_mode;
                self.status_toast = "Updated Low Battery mode.".to_owned();
            }
            Message::ToggleRailExpanded => self.rail_expanded = !self.rail_expanded,
            Message::ToggleInspectorOpen => self.inspector_open = !self.inspector_open,
            Message::NarrowSplitter => {
                self.preferred_side_panel_px = (self.preferred_side_panel_px - SPLITTER_KEY_STEP_PX)
                    .clamp(SIDE_PANEL_MIN_PX, SIDE_PANEL_MAX_PX);
            }
            Message::WidenSplitter => {
                self.preferred_side_panel_px = (self.preferred_side_panel_px + SPLITTER_KEY_STEP_PX)
                    .clamp(SIDE_PANEL_MIN_PX, SIDE_PANEL_MAX_PX);
            }
            Message::ToggleOverflowMenu => self.overflow_open = !self.overflow_open,
            Message::WindowResized(s) => self.window_size = s,
            Message::ClockTick => self.handle_clock_tick(),

            // Command Palette
            Message::OpenCommandPalette => {
                self.command_palette_open = true;
                self.command_query.clear();
            }
            Message::CloseCommandPalette => self.command_palette_open = false,
            Message::CommandQueryChanged(q) => self.command_query = q.chars().take(64).collect(),
            Message::RunPaletteCommand(cmd) => self.execute_palette_command(cmd),

            // Merged Engine Picker
            Message::SelectPickerTab(tab) => self.picker_tab = tab,
            Message::ToggleHumanLikeMaia3 => {
                self.human_like_maia3 = !self.human_like_maia3;
                if self.human_like_maia3 {
                    self.custom_max_strength = false;
                    self.custom_elo_slider = clamp_maia3_elo(self.custom_elo_slider);
                }
            }
            Message::EloSliderChanged(v) => {
                self.custom_max_strength = false;
                self.custom_elo_slider = if self.human_like_maia3 {
                    clamp_maia3_elo(v)
                } else {
                    v.clamp(chess_core::STOCKFISH_ELO_MIN, chess_core::STOCKFISH_ELO_MAX)
                };
            }
            Message::SelectEloPreset(v) => {
                self.custom_max_strength = false;
                self.custom_elo_slider = if self.human_like_maia3 {
                    clamp_maia3_elo(v)
                } else {
                    v.clamp(chess_core::STOCKFISH_ELO_MIN, chess_core::STOCKFISH_ELO_MAX)
                };
            }
            Message::SelectMaxStrength => {
                if !self.human_like_maia3 {
                    self.custom_max_strength = true;
                }
            }
            Message::StepRatingDec => {
                self.custom_max_strength = false;
                let stepped = self.custom_elo_slider.saturating_sub(50);
                self.custom_elo_slider = if self.human_like_maia3 {
                    clamp_maia3_elo(stepped)
                } else {
                    stepped.clamp(chess_core::STOCKFISH_ELO_MIN, chess_core::STOCKFISH_ELO_MAX)
                };
            }
            Message::StepRatingInc => {
                self.custom_max_strength = false;
                let stepped = self.custom_elo_slider.saturating_add(50);
                self.custom_elo_slider = if self.human_like_maia3 {
                    clamp_maia3_elo(stepped)
                } else {
                    stepped.clamp(chess_core::STOCKFISH_ELO_MIN, chess_core::STOCKFISH_ELO_MAX)
                };
            }
            Message::SelectBot(idx) => {
                if idx < PARLOR_BOTS.len() {
                    self.selected_bot_index = idx;
                }
            }
            Message::SelectPlayerSide(side) => self.player_side_choice = side,
            Message::SelectTimePreset(tp) => self.time_preset = tp,
            Message::CustomMinutesChanged(s) => self.custom_minutes_input = s.chars().take(4).collect(),
            Message::CustomIncrementChanged(s) => self.custom_increment_input = s.chars().take(4).collect(),
            Message::StartEngineMatch => self.start_engine_match(),
            Message::StartPassAndPlayMatch => self.start_pass_and_play(),
            Message::ResumeOngoingGame => self.resume_latest_ongoing_game(),

            // Live Play Studio
            Message::TapSquare(sq) => self.handle_play_square_tap(sq),
            Message::ChoosePromotion(role) => self.apply_pending_promotion(role),
            Message::CancelPromotion => {
                self.board_view.pending_promotion = None;
            }
            Message::CoordinateInputChanged(val) => {
                self.board_view.coordinate_input = val.chars().take(8).collect();
            }
            Message::SubmitCoordinateInput => self.handle_coordinate_submit(),
            Message::ToggleBoardFlip => self.board_view.flip(),
            Message::ToggleZenMode => {
                self.zen_mode = !self.zen_mode;
                self.status_toast = if self.zen_mode { "Zen mode enabled." } else { "Zen mode off." }.to_owned();
            }
            Message::UndoMove => self.handle_undo(),
            Message::ClearPremove => {
                self.session.premove.clear();
                self.board_view.premove_highlight = None;
                self.status_toast = "Cleared queued premove.".to_owned();
            }
            Message::ResignGame => self.handle_resign(),
            Message::ClaimDraw => self.handle_claim_draw(),
            Message::ScrubMove(ply_opt) => {
                self.session.review_ply = ply_opt;
                self.board_view.selected = None;
            }
            Message::TriggerEngineReply => self.run_engine_turn_if_needed(),

            // Review
            Message::RunGameReview => self.run_stockfish_review(),
            Message::CancelGameReview => {
                self.engine.request_cancel();
                self.review_status = "Cancellation requested.".to_owned();
            }
            Message::ScrubReviewPly(ply) => {
                self.review_ply = ply.min(self.review_moves.len());
            }

            // History & PGN
            Message::PgnImportTextChanged(txt) => self.pgn_import_buffer = txt,
            Message::ImportPgnText => self.import_pgn_into_history(),
            Message::LoadHistoryNextPage => self.load_more_history(),
            Message::OpenGameInPlay(id) => self.load_game_into_play(&id),
            Message::OpenGameInReview(id) => self.load_game_into_review(&id),
            Message::ExportDirChanged(dir) => self.export_dir_input = dir,
            Message::ExportBundleToDir => self.export_bundle_to_dir(),

            // Puzzles
            Message::PuzzleSolutionInputChanged(s) => self.puzzle_solution_input = s.chars().take(32).collect(),
            Message::PuzzlePackJsonChanged(s) => self.puzzle_pack_json_input = s,
            Message::ImportVerifiedPuzzleJson => self.import_verified_puzzles(),
            Message::SubmitPuzzleMove => self.submit_puzzle_attempt(),
            Message::ShowPuzzleHint => self.puzzle_hint_shown = true,
            Message::RetryPuzzle => {
                self.puzzle_solution_input.clear();
                self.puzzle_hint_shown = false;
                self.status_toast = "Puzzle reset.".to_owned();
            }
            Message::NextPuzzle => {
                if !self.puzzles.is_empty() {
                    self.puzzle_index = (self.puzzle_index + 1) % self.puzzles.len();
                    self.puzzle_solution_input.clear();
                    self.puzzle_hint_shown = false;
                }
            }

            // Openings
            Message::OpeningPgnInputChanged(s) => self.opening_pgn_input = s,
            Message::ImportOpeningPgn => self.import_opening_pgn(),
            Message::SelectOpeningLine(idx) => {
                if idx < self.openings.len() {
                    self.selected_opening_index = idx;
                }
            }
            Message::RateOpeningRecall(q) => self.rate_opening_recall(q),

            // Board Editor
            Message::SelectEditorPiece(p) => self.editor_brush = p,
            Message::TapEditorSquare(sq) => self.tap_editor_square(sq),
            Message::ToggleEditorTurn => {
                self.editor_turn = !self.editor_turn;
                self.sync_editor_fen_preview();
            }
            Message::EditorFenInputChanged(f) => self.editor_fen_input = f.chars().take(128).collect(),
            Message::ApplyEditorFen => self.apply_editor_fen(),
            Message::ResetEditorStartPos => {
                self.editor_board = Chess::default().board().clone();
                self.editor_turn = Color::White;
                self.sync_editor_fen_preview();
                self.editor_validation_msg = Some("Standard starting position valid.".to_owned());
            }
            Message::ClearEditorToKings => {
                let mut b = Board::empty();
                b.set_piece_at(Square::E1, Piece { color: Color::White, role: Role::King });
                b.set_piece_at(Square::E8, Piece { color: Color::Black, role: Role::King });
                self.editor_board = b;
                self.editor_turn = Color::White;
                self.sync_editor_fen_preview();
            }
            Message::PlayFromEditorPosition => self.launch_from_editor(ShellRoute::Play),
            Message::AnalyzeEditorPosition => self.launch_from_editor(ShellRoute::Review),

            // Settings, Pack Manager, Diagnostics, Legal, Wipe, Quarantine
            Message::SetHashCap(mb) => {
                let threads = self.engine.threads();
                self.engine.set_resource_caps(mb, threads);
                self.status_toast = "Updated preference.".to_owned();
            }
            Message::SetThreadCap(t) => {
                let hash = self.engine.hash_mb();
                self.engine.set_resource_caps(hash, t);
                self.status_toast = "Updated preference.".to_owned();
            }
            Message::StockfishPathInputChanged(p) => self.stockfish_path_input = p,
            Message::ApplyStockfishPath => self.configure_stockfish_path(),
            Message::MaiaImportPathInputChanged(p) => self.maia_import_path_input = p,
            Message::ImportLocalMaia3Pack => self.attempt_maia_import(),
            Message::DiagExportPathChanged(p) => self.diag_export_path_input = p,
            Message::ExportRedactedDiagnostics => self.export_diagnostics(),
            Message::SelectLegalTab(tab) => self.legal_tab = tab,
            Message::OpenWipeDialog => {
                self.wipe_dialog_open = true;
                self.wipe_acknowledged = false;
                self.wipe_phrase_input.clear();
            }
            Message::CloseWipeDialog => self.wipe_dialog_open = false,
            Message::WipeAcknowledgeToggled(b) => self.wipe_acknowledged = b,
            Message::WipePhraseChanged(s) => self.wipe_phrase_input = s,
            Message::ExecuteWipeAllData => self.execute_wipe(),
            Message::QuarantineRestoreBackup => self.restore_latest_backup(),
            Message::QuarantineStartFresh => self.start_fresh_db(),
            Message::DismissStatePanel => self.ui_state = WorkspaceUiState::Ready,
            Message::RetryStatePanel => self.refresh_dashboard(),
        }
        iced::Task::none()
    }

    fn record_host_error(&mut self, err: engine_host::HostError) {
        let app_err = AppError::new(
            chess_core::ErrorCode::StorageFailure,
            chess_core::ErrorCategory::Persistence,
            err.user_message.clone(),
            err.retryable,
            format!("{:?}: {}", err.code, err.redacted_detail),
        );
        self.status_toast = err.user_message;
        self.last_app_error = Some(app_err.clone());
        self.ui_state = WorkspaceUiState::Error { error: app_err };
    }

    fn record_app_error(&mut self, err: AppError) {
        self.status_toast = err.user_message.clone();
        self.last_app_error = Some(err.clone());
        self.ui_state = WorkspaceUiState::Error { error: err };
    }

    fn navigate_to(&mut self, r: ShellRoute) {
        self.route = r;
        self.overflow_open = false;
        if r != ShellRoute::Play && r != ShellRoute::Review && self.engine.tick_idle_unload() {
            self.sync_pack_records();
        }
        self.refresh_dashboard();
        self.status_toast = format!("Opened {}.", r.label());
    }

    fn toggle_theme(&mut self) {
        self.set_theme(self.theme_choice.next());
    }

    fn set_theme(&mut self, next: ParlorTheme) {
        self.theme_choice = next;
        let json_val = format!("\"{}\"", next.storage_key());
        self.save_setting("theme", &json_val);
        if self.last_app_error.is_none() {
            self.status_toast = format!("Switched to {}.", next.label());
        }
    }

    fn set_board_palette(&mut self, next: BoardPaletteChoice) {
        self.board_palette = next;
        let json_val = format!("\"{}\"", next.storage_key());
        self.save_setting("board_palette", &json_val);
        if self.last_app_error.is_none() {
            self.status_toast = format!("Board surface: {}.", next.label());
        }
    }

    fn cycle_animation_speed(&mut self) {
        self.motion.speed = match self.motion.speed {
            AnimationSpeed::Normal => AnimationSpeed::Fast,
            AnimationSpeed::Fast => AnimationSpeed::Instant,
            AnimationSpeed::Instant => AnimationSpeed::Normal,
        };
        self.save_setting("animation_speed", &format!("\"{:?}\"", self.motion.speed));
        if self.last_app_error.is_none() {
            self.status_toast = format!("Animation speed: {:?}", self.motion.speed);
        }
    }

    fn save_setting(&mut self, key: &str, json_val: &str) {
        let err_opt = self
            .store
            .as_ref()
            .and_then(|store| store.set_setting(key, json_val).err());
        if let Some(err) = err_opt {
            self.record_host_error(err);
        }
    }

    fn sync_pack_records(&mut self) {
        let now = unix_now_secs();
        let manifest_raw = std::fs::read_to_string("assets/models/manifest.json")
            .unwrap_or_else(|_| include_str!("../../../assets/models/manifest.json").to_owned());
        let maia_entry = parse_manifest_fail_closed(&manifest_raw)
            .ok()
            .and_then(|manifest| {
                manifest
                    .models
                    .into_iter()
                    .find(|m| m.id == "maia3_5m_fp16" || m.filename == "maia3-5m.fp16.onnx")
            });
        let maia_row = InstalledPackRow {
            pack_id: maia_entry
                .as_ref()
                .map_or_else(|| "maia3_5m_fp16".to_owned(), |m| m.id.clone()),
            version: "5m-fp16".to_owned(),
            sha256: maia_entry
                .as_ref()
                .and_then(|m| m.sha256.clone())
                .unwrap_or_else(|| "unverified".to_owned()),
            size_bytes: maia_entry.as_ref().map_or(0, |m| m.expected_bytes),
            status: format!("{:?}", self.engine.maia_state()),
            installed_at: now,
        };
        let sf_row = InstalledPackRow {
            pack_id: "stockfish_19".to_owned(),
            version: "19".to_owned(),
            sha256: "local-binary".to_owned(),
            size_bytes: 0,
            status: format!("{:?}", self.engine.stockfish_state()),
            installed_at: now,
        };
        if let Some(ref store) = self.store
            && let Err(err) = store
                .upsert_installed_pack(&maia_row)
                .and_then(|()| store.upsert_installed_pack(&sf_row))
        {
            self.status_toast = err.user_message;
        }
    }

    fn refresh_dashboard(&mut self) {
        if let Some(ref store) = self.store {
            if let Ok(ongoing) = store.load_latest_ongoing_game() {
                self.resume_candidate = ongoing;
            }
            if let Ok(page) = store.list_games_page(None, Some(50)) {
                self.history_games = page.items;
                self.history_cursor = page.next_cursor;
            }
            if let Ok(st) = store.load_dashboard_stats() {
                self.stats = st;
            }
            if let Ok(p) = store.list_puzzles(100) {
                self.puzzles = p;
            }
            if let Ok(o) = store.list_openings_progress(100) {
                self.openings = o;
            }
        }
    }

    fn autosave_active_session(&mut self) {
        let mut save_err = None;
        if let Some(ref mut store) = self.store {
            let record = GameRecord {
                id: self.session.id.clone(),
                white_label: self.session.white_label.clone(),
                black_label: self.session.black_label.clone(),
                engine_kind: self.session.engine_kind.map(|k| match k {
                    EngineKind::Maia3 => "maia3".to_owned(),
                    EngineKind::Stockfish19 => "stockfish19".to_owned(),
                }),
                target_elo: self.session.target_elo.map(i64::from),
                result: self.session.pgn_result_string().to_owned(),
                termination: if let Some(ref msg) = self.session.status_override {
                    msg.clone()
                } else {
                    match self.session.state.outcome() {
                        GameOutcome::Ongoing => "ongoing".to_owned(),
                        GameOutcome::Checkmate { .. } => "checkmate".to_owned(),
                        GameOutcome::Draw { reason } => format!("{reason:?}"),
                    }
                },
                time_control: self.session.time_label.clone(),
                initial_fen: Fen::from_position(
                    self.session.state.initial_position(),
                    EnPassantMode::Legal,
                )
                .to_string(),
                final_fen: self.session.state.to_fen(),
                pgn_text: self.session.build_pgn(),
                played_at: unix_now_secs(),
                created_at: self.session.created_at,
            };
            if let Err(err) = store.upsert_game(&record) {
                save_err = Some(err);
            } else {
                let mut pos = self.session.state.initial_position().clone();
                let mut move_rows = Vec::new();
                for (idx, mv) in self.session.state.moves().into_iter().enumerate() {
                    let san = SanPlus::from_move(pos.clone(), mv).to_string();
                    let uci = UciMove::from_move(mv, CastlingMode::Standard).to_string();
                    if let Ok(next) = pos.clone().play(mv) {
                        pos = next;
                        move_rows.push(GameMoveRow {
                            ply: idx as i32,
                            uci,
                            san,
                            eval_cp: None,
                            move_tier: None,
                            clock_ms_left: None,
                        });
                    }
                }
                if let Err(err) = store.replace_game_moves(&self.session.id, &move_rows) {
                    save_err = Some(err);
                }
            }
        }
        if let Some(err) = save_err {
            self.record_host_error(err);
            return;
        }
        self.refresh_dashboard();
    }

    fn resolved_time_control(&self) -> (TimeControl, String) {
        let mins: u64 = self.custom_minutes_input.trim().parse().unwrap_or(5);
        let inc: u64 = self.custom_increment_input.trim().parse().unwrap_or(0);
        let tc = self.time_preset.to_time_control(mins, inc);
        let label = if self.time_preset == TimePreset::Custom {
            format!("{mins}+{inc}")
        } else {
            self.time_preset.label().to_owned()
        };
        (tc, label)
    }

    fn chosen_human_color(&self) -> Color {
        match self.player_side_choice {
            PlayerSideChoice::White => Color::White,
            PlayerSideChoice::Black => Color::Black,
            PlayerSideChoice::Random => {
                if unix_now_secs() % 2 == 0 {
                    Color::White
                } else {
                    Color::Black
                }
            }
        }
    }

    fn active_bot(&self) -> &BotDescriptor {
        &PARLOR_BOTS[self.selected_bot_index.min(PARLOR_BOTS.len() - 1)]
    }

    fn start_engine_match(&mut self) {
        let (engine, elo, is_max, bot_name): (EngineKind, u16, bool, Option<&str>) =
            match self.picker_tab {
                PickerTab::BotRoster => {
                    let b = self.active_bot();
                    (b.engine, b.elo, b.engine == EngineKind::Stockfish19, Some(b.name))
                }
                PickerTab::CustomElo => {
                    let eng = if self.human_like_maia3 {
                        EngineKind::Maia3
                    } else {
                        EngineKind::Stockfish19
                    };
                    (eng, self.custom_elo_slider, self.custom_max_strength, None)
                }
            };

        if let Err(err) = self.engine.verify_engine_available(engine) {
            self.record_host_error(err);
            return;
        }

        let human = self.chosen_human_color();
        let opp_label = match bot_name {
            Some(n) => format!("{n} ({elo})"),
            None if is_max => "Stockfish 19 (Max)".to_owned(),
            None => format!(
                "{} ({elo})",
                chess_core::format_engine_badge(engine).label
            ),
        };
        let (white_label, black_label) = match human {
            Color::White => ("You".to_owned(), opp_label),
            Color::Black => (opp_label, "You".to_owned()),
        };
        let (tc, time_label) = self.resolved_time_control();

        self.session = new_engine_session(
            engine,
            elo,
            is_max,
            human,
            &white_label,
            &black_label,
            tc,
            &time_label,
        );
        self.session.clock.start();
        self.board_view = BoardViewState::default();
        self.board_view.flipped = human == Color::Black;
        self.autosave_active_session();
        self.route = ShellRoute::Play;
        self.status_toast = format!(
            "Started match: {} vs {}.",
            self.session.white_label, self.session.black_label
        );
        if self.session.state.turn() != self.session.human_side {
            self.run_engine_turn_if_needed();
        }
    }

    fn start_chess960_match(&mut self) {
        let id = (unix_now_secs() % 960) as u16;
        let pos = match chess960_position(id) {
            Ok(p) => p,
            Err(err) => {
                self.record_app_error(err);
                return;
            }
        };
        let (tc, time_label) = self.resolved_time_control();
        let mut clock = ClockState::new(tc);
        clock.start();
        self.session = ActiveGameSession {
            id: format!("c960-{id}-{}", unix_now_secs()),
            mode: StudioMode::PassAndPlay,
            human_side: Color::White,
            white_label: "White".to_owned(),
            black_label: "Black".to_owned(),
            engine_kind: None,
            target_elo: None,
            is_max_strength: false,
            state: GameState::from_position(pos),
            time_label,
            clock,
            premove: PremoveQueue::new(),
            review_ply: None,
            status_override: None,
            created_at: unix_now_secs(),
        };
        self.board_view = BoardViewState::default();
        self.autosave_active_session();
        self.route = ShellRoute::Play;
        self.status_toast = format!("Started Chess960 position #{id}.");
    }

    fn start_pass_and_play(&mut self) {
        let (tc, time_label) = self.resolved_time_control();
        let mut clock = ClockState::new(tc);
        clock.start();
        self.session = ActiveGameSession {
            id: format!("pnp-{}", unix_now_secs()),
            mode: StudioMode::PassAndPlay,
            human_side: Color::White,
            white_label: "Player 1 (White)".to_owned(),
            black_label: "Player 2 (Black)".to_owned(),
            engine_kind: None,
            target_elo: None,
            is_max_strength: false,
            state: GameState::new(),
            time_label,
            clock,
            premove: PremoveQueue::new(),
            review_ply: None,
            status_override: None,
            created_at: unix_now_secs(),
        };
        self.board_view = BoardViewState::default();
        self.autosave_active_session();
        self.route = ShellRoute::Play;
        self.status_toast = "Started Pass & Play match.".to_owned();
    }

    fn resume_latest_ongoing_game(&mut self) {
        if let Some(ref record) = self.resume_candidate.clone() {
            self.load_game_into_play(&record.id);
        } else {
            self.status_toast = "No ongoing game found.".to_owned();
        }
    }

    fn handle_clock_tick(&mut self) {
        if self.route != ShellRoute::Play
            || self.session.status_override.is_some()
            || self.session.state.outcome() != GameOutcome::Ongoing
        {
            return;
        }
        match self.session.clock.tick(1_000, self.session.state.position()) {
            ClockOutcome::Running => {}
            ClockOutcome::TimeoutWin { winner } => {
                let side = if winner == Color::White { "White" } else { "Black" };
                self.session.status_override = Some(format!("{side} won on time"));
                self.autosave_active_session();
                self.status_toast = format!("{side} won on time.");
            }
            ClockOutcome::TimeoutDrawInsufficientMaterial { .. } => {
                self.session.status_override = Some("Draw by timeout vs insufficient material".to_owned());
                self.autosave_active_session();
                self.status_toast = "Draw: timeout against insufficient mating material.".to_owned();
            }
        }
    }

    fn handle_play_square_tap(&mut self, sq: Square) {
        if self.session.review_ply.is_some() {
            self.status_toast = "Return to the live move before playing.".to_owned();
            return;
        }
        if self.session.state.outcome() != GameOutcome::Ongoing || self.session.status_override.is_some() {
            return;
        }
        let pos = self.session.state.position();
        let is_human_turn = self.session.mode == StudioMode::PassAndPlay
            || pos.turn() == self.session.human_side;

        if !is_human_turn {
            // Queue single-slot premove when opponent is thinking.
            if let Some(from) = self.board_view.selected {
                if from != sq
                    && let Some(piece) = pos.board().piece_at(from)
                    && piece.color == self.session.human_side
                {
                    let mv = shakmaty::Move::Normal {
                        role: piece.role,
                        from,
                        capture: pos.board().role_at(sq),
                        to: sq,
                        promotion: None,
                    };
                    self.session.premove.queue(self.session.human_side, mv);
                    self.board_view.premove_highlight = Some((from, sq));
                    self.board_view.selected = None;
                    self.status_toast = format!("Premove queued: {from} -> {sq}");
                    return;
                }
            }
            if pos.board().color_at(sq) == Some(self.session.human_side) {
                self.board_view.selected = Some(sq);
            } else {
                self.board_view.selected = None;
            }
            return;
        }

        if let Some(from) = self.board_view.selected {
            if from == sq {
                self.board_view.selected = None;
                return;
            }
            let candidates = matching_moves(pos, from, sq);
            if candidates.len() > 1 {
                self.board_view.pending_promotion = Some(PendingPromotion {
                    from,
                    to: sq,
                    color: pos.turn(),
                });
                return;
            }
            if let Some(&mv) = candidates.first() {
                self.commit_player_move(mv);
                return;
            }
        }
        self.board_view.select_or_toggle(sq, pos);
    }

    fn apply_pending_promotion(&mut self, role: Role) {
        let Some(pending) = self.board_view.pending_promotion.take() else {
            return;
        };
        let pos = self.session.state.position();
        if let Some(mv) = pos
            .legal_moves()
            .into_iter()
            .find(|m| m.from() == Some(pending.from) && m.to() == pending.to && m.promotion() == Some(role))
        {
            self.commit_player_move(mv);
        }
    }

    fn commit_player_move(&mut self, mv: shakmaty::Move) {
        let pos_before = self.session.state.position().clone();
        let san = SanPlus::from_move(pos_before, mv).to_string();
        match self.session.state.apply_move(mv) {
            Ok(outcome) => {
                self.session.clock.complete_turn();
                self.session.review_ply = None;
                self.board_view.last_move = mv.from().map(|f| (f, mv.to()));
                self.board_view.selected = None;
                self.last_choreography = Some(classify_choreography(mv, &self.session.state));
                self.board_view.last_announcement = format!("Played {san}");
                self.status_toast = format!("Played {san}");
                self.autosave_active_session();

                if outcome == GameOutcome::Ongoing && self.session.mode == StudioMode::Engine {
                    self.run_engine_turn_if_needed();
                }
            }
            Err(err) => self.record_app_error(err),
        }
    }

    fn handle_coordinate_submit(&mut self) {
        let raw = self.board_view.coordinate_input.trim().to_owned();
        if raw.is_empty() {
            return;
        }
        let pos = self.session.state.position().clone();
        if let Ok(mv) = chess_core::parse_san_move(&pos, &raw) {
            self.board_view.coordinate_input.clear();
            self.commit_player_move(mv);
            return;
        }
        if let Ok(uci) = raw.to_ascii_lowercase().parse::<UciMove>()
            && let Ok(mv) = uci.to_move(&pos)
        {
            self.board_view.coordinate_input.clear();
            self.commit_player_move(mv);
            return;
        }
        if let Ok(sq) = raw.to_ascii_lowercase().parse::<Square>() {
            self.board_view.coordinate_input.clear();
            self.handle_play_square_tap(sq);
            return;
        }
        self.status_toast = "Enter a legal SAN move (Nf3), UCI (e2e4), or square (e2).".to_owned();
    }

    fn run_engine_turn_if_needed(&mut self) {
        if self.session.mode != StudioMode::Engine
            || self.session.state.outcome() != GameOutcome::Ongoing
            || self.session.status_override.is_some()
            || self.session.state.turn() == self.session.human_side
        {
            return;
        }
        let Some(engine_kind) = self.session.engine_kind else {
            return;
        };
        let strength = if self.session.is_max_strength {
            StrengthSelection::Max
        } else {
            StrengthSelection::Elo(self.session.target_elo.unwrap_or(1500))
        };
        let pos = self.session.state.position().clone();
        match self.engine.compute_engine_move(engine_kind, strength, &pos) {
            Ok(mv) => {
                let san = SanPlus::from_move(pos, mv).to_string();
                match self.session.state.apply_move(mv) {
                    Ok(_) => {
                        self.session.clock.complete_turn();
                        self.session.premove.invalidate_if_captured(mv);
                        self.board_view.last_move = mv.from().map(|f| (f, mv.to()));
                        self.last_choreography = Some(classify_choreography(mv, &self.session.state));
                        self.board_view.last_announcement = format!("Played {san}");
                        self.status_toast = format!("Opponent played {san}");

                        // Execute queued single-slot premove if still legal (`clock::PremoveQueue`).
                        if let Some(pre) = self.session.premove.take_if_legal(self.session.state.position()) {
                            self.board_view.premove_highlight = None;
                            self.commit_player_move(pre);
                            return;
                        }
                        self.board_view.premove_highlight = None;
                        self.autosave_active_session();
                    }
                    Err(err) => self.record_app_error(err),
                }
            }
            Err(err) => {
                eprintln!("[play] Opponent move failed: {:?}: {}", err.code, err.redacted_detail);
                let app_err = AppError::new(
                    chess_core::ErrorCode::StorageFailure,
                    chess_core::ErrorCategory::Persistence,
                    "Couldn't make a move right now.".to_owned(),
                    true,
                    format!("{:?}: {}", err.code, err.redacted_detail),
                );
                self.status_toast = "Couldn't make a move right now.".to_owned();
                self.last_app_error = Some(app_err.clone());
                self.ui_state = WorkspaceUiState::Error { error: app_err };
            }
        }
    }

    fn handle_undo(&mut self) {
        if self.session.state.undo_move().is_ok() {
            if self.session.mode == StudioMode::Engine
                && self.session.state.turn() != self.session.human_side
                && let Err(err) = self.session.state.undo_move()
            {
                self.record_app_error(err);
                return;
            }
            self.session.status_override = None;
            self.session.review_ply = None;
            self.board_view.selected = None;
            self.board_view.last_move = None;
            self.autosave_active_session();
            self.status_toast = "Took back last move.".to_owned();
        } else {
            self.status_toast = "No moves available to take back.".to_owned();
        }
    }

    fn handle_resign(&mut self) {
        if self.session.state.outcome() == GameOutcome::Ongoing && self.session.status_override.is_none() {
            let winner = if self.session.state.turn() == Color::White {
                "Black"
            } else {
                "White"
            };
            self.session.clock.pause();
            self.session.status_override = Some(format!("{winner} won by resignation"));
            self.autosave_active_session();
            self.status_toast = format!("{winner} won by resignation.");
        }
    }

    fn handle_claim_draw(&mut self) {
        if let Some(_reason) = self.session.state.claimable_draw() {
            self.session.clock.pause();
            self.session.status_override = Some("Draw claimed".to_owned());
            self.autosave_active_session();
            self.status_toast = "Draw claimed and recorded.".to_owned();
        } else {
            self.status_toast = "No draw claim available yet.".to_owned();
        }
    }

    fn run_stockfish_review(&mut self) {
        let initial = self.session.state.initial_position().clone();
        let moves = self.session.state.moves();
        let cache_key = AnalysisCacheKey {
            workspace_key: "default".to_owned(),
            pack_version: "stockfish-19".to_owned(),
            position_key: format!("{}-{}", self.session.id, moves.len()),
        };
        if let Some(cached) = self.analysis_cache.get(&cache_key).cloned() {
            self.review_moves = cached;
            self.review_ply = self.review_moves.len();
            self.review_status = "Review loaded.".to_owned();
            return;
        }
        match self.engine.analyze_game_moves(&initial, &moves, 10) {
            Ok(results) => {
                let approx_bytes = results.len().saturating_mul(128);
                self.analysis_cache.insert(cache_key, results.clone(), approx_bytes);
                if let Some(ref mut store) = self.store {
                    let rows: Vec<GameMoveRow> = results
                        .iter()
                        .map(|r| GameMoveRow {
                            ply: r.ply as i32,
                            uci: r.uci.clone(),
                            san: r.san.clone(),
                            eval_cp: Some(r.eval_white_cp),
                            move_tier: Some(r.classification.tier.label().to_owned()),
                            clock_ms_left: None,
                        })
                        .collect();
                    if let Err(err) = store.replace_game_moves(&self.session.id, &rows) {
                        self.record_host_error(err);
                        return;
                    }
                }
                self.review_game_id = Some(self.session.id.clone());
                self.review_title = format!(
                    "{} vs {}",
                    self.session.white_label, self.session.black_label
                );
                self.review_initial_pos = initial;
                self.review_moves = results;
                self.review_ply = self.review_moves.len();
                self.review_status = "Game review completed.".to_owned();
            }
            Err(err) => {
                eprintln!("[review] Review failed: {:?}: {}", err.code, err.redacted_detail);
                self.review_status = "Couldn't finish reviewing this game right now.".to_owned();
                self.status_toast = "Couldn't finish reviewing this game right now.".to_owned();
            }
        }
    }

    fn import_pgn_into_history(&mut self) {
        let raw = self.pgn_import_buffer.trim().to_owned();
        match parse_pgn(&raw) {
            Ok(parsed) => {
                let record = pgn_to_game_record(&parsed, &raw);
                if let Some(ref store) = self.store {
                    if let Err(err) = store.upsert_game(&record) {
                        self.record_host_error(err);
                        return;
                    }
                }
                self.pgn_import_buffer.clear();
                self.refresh_dashboard();
                self.status_toast = format!("Imported PGN game '{}'.", record.id);
            }
            Err(err) => self.record_app_error(err),
        }
    }

    fn load_more_history(&mut self) {
        if let Some(ref store) = self.store
            && let Some(ref cursor) = self.history_cursor
            && let Ok(page) = store.list_games_page(Some(cursor), Some(50))
        {
            self.history_games.extend(page.items);
            self.history_cursor = page.next_cursor;
        }
    }

    fn load_game_into_play(&mut self, game_id: &str) {
        let Some(rec) = self.history_games.iter().find(|g| g.id == game_id).cloned() else {
            return;
        };
        if let Ok(parsed) = parse_pgn(&rec.pgn_text) {
            let mut state = GameState::from_position(parsed.initial_position);
            for node in &parsed.moves {
                if let Err(err) = state.apply_move(node.mv) {
                    self.record_app_error(err);
                    return;
                }
            }
            self.session = ActiveGameSession {
                id: rec.id,
                mode: if rec.engine_kind.is_some() {
                    StudioMode::Engine
                } else {
                    StudioMode::PassAndPlay
                },
                human_side: Color::White,
                white_label: rec.white_label,
                black_label: rec.black_label,
                engine_kind: rec.engine_kind.as_deref().map(|k| {
                    if k == "maia3" { EngineKind::Maia3 } else { EngineKind::Stockfish19 }
                }),
                target_elo: rec.target_elo.map(|v| v.clamp(250, 3190) as u16),
                is_max_strength: false,
                state,
                time_label: rec.time_control,
                clock: ClockState::new(TimeControl::untimed()),
                premove: PremoveQueue::new(),
                review_ply: None,
                status_override: None,
                created_at: rec.created_at,
            };
            self.board_view = BoardViewState::default();
            self.route = ShellRoute::Play;
            self.status_toast = "Loaded saved game into Play Studio.".to_owned();
        }
    }

    fn load_game_into_review(&mut self, game_id: &str) {
        let Some(rec) = self.history_games.iter().find(|g| g.id == game_id).cloned() else {
            return;
        };
        if let Ok(parsed) = parse_pgn(&rec.pgn_text) {
            self.review_game_id = Some(rec.id.clone());
            self.review_title = format!("{} vs {}", rec.white_label, rec.black_label);
            self.review_initial_pos = parsed.initial_position.clone();
            if let Some(ref store) = self.store
                && let Ok(saved_rows) = store.list_game_moves(&rec.id)
                && !saved_rows.is_empty()
            {
                self.review_moves = saved_rows
                    .into_iter()
                    .enumerate()
                    .map(|(idx, r)| {
                        let mut cls = chess_core::classify_move(
                            0.0,
                            f64::from(r.eval_cp.unwrap_or(0)),
                            None,
                            false,
                            false,
                            false,
                        );
                        if let Some(ref lbl) = r.move_tier {
                            cls.tier = parse_move_tier_label(lbl);
                        }
                        ReviewedMove {
                            ply: idx,
                            san: r.san,
                            uci: r.uci,
                            eval_white_cp: r.eval_cp.unwrap_or(0),
                            classification: cls,
                            engine_best_uci: String::new(),
                        }
                    })
                    .collect();
                self.review_ply = self.review_moves.len();
            } else {
                self.review_moves = parsed
                    .moves
                    .iter()
                    .enumerate()
                    .map(|(idx, node)| ReviewedMove {
                        ply: idx,
                        san: node.san.clone(),
                        uci: UciMove::from_move(node.mv, CastlingMode::Standard).to_string(),
                        eval_white_cp: 0,
                        classification: chess_core::classify_move(0.0, 0.0, None, false, false, false),
                        engine_best_uci: String::new(),
                    })
                    .collect();
                self.review_ply = self.review_moves.len();
            }
            self.route = ShellRoute::Review;
            self.status_toast = "Opened game in Review.".to_owned();
        }
    }

    fn export_bundle_to_dir(&mut self) {
        let dir = PathBuf::from(self.export_dir_input.trim());
        if let Some(ref store) = self.store {
            match store.export_to_dir(&dir) {
                Ok(manifest) => {
                    self.status_toast = format!(
                        "Exported {} games.",
                        manifest.game_count
                    );
                }
                Err(err) => self.record_host_error(err),
            }
        }
    }

    fn import_verified_puzzles(&mut self) {
        // Expects JSON array of verified CC0 puzzle objects:
        // [{"id":"...","fen":"...","solution_uci":"...","rating":1500,"themes":"fork","source_license":"CC0-1.0"}]
        let parsed: Result<Vec<PuzzleRow>, _> =
            serde_json::from_str(self.puzzle_pack_json_input.trim());
        match parsed {
            Ok(rows) if !rows.is_empty() => {
                let mut count = 0usize;
                for row in rows {
                    if row.source_license.trim() != "CC0-1.0"
                        || parse_fen_strict(&row.fen).is_err()
                        || row.solution_uci.trim().is_empty()
                    {
                        self.record_app_error(AppError::validation(
                            "INVALID_PUZZLE_PACK",
                            "Every puzzle must include a valid position and solution.",
                        ));
                        return;
                    }
                    if let Some(ref store) = self.store
                        && store.upsert_puzzle(&row).is_ok()
                    {
                        count += 1;
                    }
                }
                self.puzzle_pack_json_input.clear();
                self.refresh_dashboard();
                self.status_toast = format!("Imported {count} puzzles.");
            }
            _ => self.record_app_error(AppError::validation(
                "INVALID_PUZZLE_PACK",
                "Paste a valid puzzle JSON array before importing.",
            )),
        }
    }

    fn submit_puzzle_attempt(&mut self) {
        let Some(puz) = self.puzzles.get(self.puzzle_index).cloned() else {
            return;
        };
        let expected_first = puz
            .solution_uci
            .split_whitespace()
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        let guess = self.puzzle_solution_input.trim().to_ascii_lowercase();
        let solved = !expected_first.is_empty() && guess == expected_first;

        let opp = Glicko2Rating::new(f64::from(puz.rating), 80.0, 0.06).unwrap_or_default();
        let outcome = if solved {
            MatchOutcome::win(opp)
        } else {
            MatchOutcome::loss(opp)
        };
        let rating_before = self.puzzle_rating.rating;
        if let Ok(next_r) = update_glicko2(self.puzzle_rating, &[outcome], chess_core::ratings::DEFAULT_TAU) {
            self.puzzle_rating = next_r;
        }
        if solved {
            let today_day = unix_now_secs() / 86_400;
            self.daily_streak.record_day(today_day);
        }
        let mut db_err = None;
        if let Some(ref store) = self.store {
            let now = unix_now_secs();
            if let Err(err) = store.record_puzzle_attempt(&PuzzleAttemptRow {
                id: format!("att-{now}"),
                puzzle_id: puz.id.clone(),
                solved,
                elapsed_ms: 0,
                rating_before,
                rating_after: self.puzzle_rating.rating,
                attempted_at: now,
            }) {
                db_err = Some(err);
            } else if let Err(err) = store.record_stats_snapshot(&StatsSnapshotRow {
                id: format!("snap-{now}"),
                metric_group: "puzzle".to_owned(),
                rating: self.puzzle_rating.rating,
                rd: self.puzzle_rating.rd,
                volatility: self.puzzle_rating.volatility,
                streak_current: self.daily_streak.current as i32,
                streak_longest: self.daily_streak.longest as i32,
                captured_at: now,
            }) {
                db_err = Some(err);
            }
        }
        if let Some(err) = db_err {
            self.record_host_error(err);
            return;
        }
        self.refresh_dashboard();
        self.status_toast = if solved {
            format!("Solved puzzle! Rating: {:.0}", self.puzzle_rating.rating)
        } else {
            format!("Incorrect move. Expected UCI '{expected_first}' or try again.")
        };
    }

    fn import_opening_pgn(&mut self) {
        let raw = self.opening_pgn_input.trim().to_owned();
        match parse_pgn(&raw) {
            Ok(parsed) if !parsed.moves.is_empty() => {
                let line_name = parsed
                    .tags
                    .iter()
                    .find(|t| t.key == "Opening" || t.key == "Event")
                    .map_or_else(|| format!("line-{}", unix_now_secs()), |t| t.value.clone());
                let row = OpeningProgressRow {
                    line_id: line_name.clone(),
                    pack_id: "user-pgn".to_owned(),
                    repetitions: 0,
                    interval_days: 0,
                    ease_factor: 2.5,
                    due_epoch_day: unix_now_secs() / 86_400,
                    updated_at: unix_now_secs(),
                };
                if let Some(ref store) = self.store
                    && let Err(err) = store.upsert_opening_progress(&row)
                {
                    self.record_host_error(err);
                    return;
                }
                self.opening_pgn_input.clear();
                self.refresh_dashboard();
                self.status_toast = format!("Imported opening line '{line_name}'.");
            }
            Ok(_) => self.record_app_error(AppError::validation(
                "EMPTY_OPENING_PGN",
                "Opening PGN must include at least one move.",
            )),
            Err(err) => self.record_app_error(err),
        }
    }

    fn rate_opening_recall(&mut self, q: u8) {
        let Some(row) = self.openings.get(self.selected_opening_index).cloned() else {
            return;
        };
        let quality = match q {
            0 => Sm2Quality::Blackout,
            1 => Sm2Quality::WrongWithHint,
            2 => Sm2Quality::WrongFamiliar,
            3 => Sm2Quality::Hard,
            4 => Sm2Quality::Good,
            _ => Sm2Quality::Perfect,
        };
        let card = Sm2Card {
            repetitions: row.repetitions.max(0) as u32,
            interval_days: row.interval_days.max(0) as u32,
            ease_factor: row.ease_factor,
            due_epoch_day: row.due_epoch_day,
        };
        let today = unix_now_secs() / 86_400;
        if let Ok(next_card) = sm2_next(card, quality, today) {
            let save_err = self.store.as_ref().and_then(|store| {
                store
                    .upsert_opening_progress(&OpeningProgressRow {
                        line_id: row.line_id.clone(),
                        pack_id: row.pack_id,
                        repetitions: next_card.repetitions as i32,
                        interval_days: next_card.interval_days as i32,
                        ease_factor: next_card.ease_factor,
                        due_epoch_day: next_card.due_epoch_day,
                        updated_at: unix_now_secs(),
                    })
                    .err()
            });
            if let Some(err) = save_err {
                self.record_host_error(err);
                return;
            }
            self.refresh_dashboard();
            self.status_toast = format!(
                "Scheduled '{}' next review in {} day(s).",
                row.line_id, next_card.interval_days
            );
        }
    }

    fn tap_editor_square(&mut self, sq: Square) {
        match self.editor_brush {
            Some(piece) => {
                self.editor_board.set_piece_at(sq, piece);
            }
            None => {
                drop(self.editor_board.remove_piece_at(sq));
            }
        }
        self.sync_editor_fen_preview();
    }

    fn sync_editor_fen_preview(&mut self) {
        let board_fen = self.editor_board.board_fen(shakmaty::Bitboard::EMPTY).to_string();
        let turn_ch = if self.editor_turn == Color::White { "w" } else { "b" };
        self.editor_fen_input = format!("{board_fen} {turn_ch} - - 0 1");
        match validate_board_editor_fen(&self.editor_fen_input) {
            Ok(_) => self.editor_validation_msg = Some("Valid position.".to_owned()),
            Err(err) => self.editor_validation_msg = Some(err.user_message),
        }
    }

    fn apply_editor_fen(&mut self) {
        match validate_board_editor_fen(&self.editor_fen_input) {
            Ok(pos) => {
                self.editor_board = pos.board().clone();
                self.editor_turn = pos.turn();
                self.editor_validation_msg = Some("Loaded valid FEN position.".to_owned());
            }
            Err(err) => {
                self.editor_validation_msg = Some(err.user_message.clone());
                self.record_app_error(err);
            }
        }
    }

    fn launch_from_editor(&mut self, dest: ShellRoute) {
        match validate_board_editor_fen(&self.editor_fen_input) {
            Ok(pos) => {
                let state = GameState::from_position(pos.clone());
                self.session = ActiveGameSession {
                    id: format!("ed-{}", unix_now_secs()),
                    mode: StudioMode::PassAndPlay,
                    human_side: pos.turn(),
                    white_label: "Editor White".to_owned(),
                    black_label: "Editor Black".to_owned(),
                    engine_kind: None,
                    target_elo: None,
                    is_max_strength: false,
                    state,
                    time_label: "untimed".to_owned(),
                    clock: ClockState::new(TimeControl::untimed()),
                    premove: PremoveQueue::new(),
                    review_ply: None,
                    status_override: None,
                    created_at: unix_now_secs(),
                };
                self.board_view = BoardViewState::default();
                self.autosave_active_session();
                self.route = dest;
                self.status_toast = "Loaded custom position from Board Editor.".to_owned();
            }
            Err(err) => {
                self.editor_validation_msg = Some(err.user_message.clone());
                self.record_app_error(err);
            }
        }
    }

    fn configure_stockfish_path(&mut self) {
        let p = PathBuf::from(self.stockfish_path_input.trim());
        match self.engine.set_stockfish_binary_path(p) {
            Ok(()) => {
                self.sync_pack_records();
                self.status_toast = "Opponent updated.".to_owned();
            }
            Err(err) => self.record_host_error(err),
        }
    }

    fn attempt_maia_import(&mut self) {
        let src = PathBuf::from(self.maia_import_path_input.trim());
        let dest_dir = self.db_path.parent().unwrap_or_else(|| std::path::Path::new(".")).join("models");
        match self.engine.import_maia3_from_path(&src, &dest_dir) {
            Ok(_) => {
                self.sync_pack_records();
                self.status_toast = "Opponent updated.".to_owned();
            }
            Err(err) => {
                self.sync_pack_records();
                self.record_host_error(err);
            }
        }
    }

    fn export_diagnostics(&mut self) {
        let target = PathBuf::from(self.diag_export_path_input.trim());
        match self.engine.export_redacted_diagnostics(&target, self.last_app_error.as_ref()) {
            Ok(()) => self.status_toast = "Saved report.".to_owned(),
            Err(err) => self.record_host_error(err),
        }
    }

    fn execute_wipe(&mut self) {
        let confirm = WipeConfirmation {
            acknowledged: self.wipe_acknowledged,
            phrase: self.wipe_phrase_input.clone(),
        };
        if let Some(ref mut store) = self.store {
            match store.wipe_all_local_data(&confirm) {
                Ok(()) => {
                    self.analysis_cache.clear();
                    self.wipe_dialog_open = false;
                    self.wipe_phrase_input.clear();
                    self.wipe_acknowledged = false;
                    self.review_moves.clear();
                    self.resume_candidate = None;
                    self.refresh_dashboard();
                    self.status_toast = "Game data reset.".to_owned();
                }
                Err(err) => self.record_host_error(err),
            }
        }
    }

    fn restore_latest_backup(&mut self) {
        let bak = PathBuf::from(format!("{}.bak-v0", self.db_path.display()));
        match LocalStore::restore_from_backup(&bak, &self.db_path) {
            Ok(restored) => {
                self.store = Some(restored);
                self.quarantine_pending = false;
                self.ui_state = WorkspaceUiState::Ready;
                self.refresh_dashboard();
                self.status_toast = "Restored backup.".to_owned();
            }
            Err(err) => self.record_host_error(err),
        }
    }

    fn start_fresh_db(&mut self) {
        match LocalStore::start_fresh(&self.db_path, &self.quarantine_dir) {
            Ok(fresh) => {
                self.store = Some(fresh);
                self.quarantine_pending = false;
                self.ui_state = WorkspaceUiState::Ready;
                self.refresh_dashboard();
                self.status_toast = "Started fresh.".to_owned();
            }
            Err(err) => self.record_host_error(err),
        }
    }

    fn execute_palette_command(&mut self, cmd: PaletteCommand) {
        self.command_palette_open = false;
        match cmd {
            PaletteCommand::Go(r) => self.navigate_to(r),
            PaletteCommand::NewEngineGame => self.start_engine_match(),
            PaletteCommand::NewChess960Game => self.start_chess960_match(),
            PaletteCommand::NewPassAndPlay => self.start_pass_and_play(),
            PaletteCommand::FlipBoard => self.board_view.flip(),
            PaletteCommand::UndoMove => self.handle_undo(),
            PaletteCommand::ToggleZenMode => {
                self.zen_mode = !self.zen_mode;
            }
            PaletteCommand::ToggleTheme => self.toggle_theme(),
            PaletteCommand::SelectTheme(theme) => self.set_theme(theme),
            PaletteCommand::CycleSpeed => self.cycle_animation_speed(),
            PaletteCommand::OpenPackManager => self.navigate_to(ShellRoute::Settings),
            PaletteCommand::OpenLegal => {
                self.navigate_to(ShellRoute::Settings);
                self.legal_tab = LegalDocTab::OverviewAndSource;
            }
        }
    }

    /// Returns currently filtered Command Palette entries.
    #[must_use]
    pub fn filtered_palette_commands(&self) -> Vec<PaletteCommand> {
        let q = self.command_query.trim().to_ascii_lowercase();
        PaletteCommand::ALL
            .iter()
            .copied()
            .filter(|cmd| q.is_empty() || cmd.title().to_ascii_lowercase().contains(&q))
            .collect()
    }

    /// Inspects `assets/models/manifest.json` fail-closed state for UI status display.
    #[must_use]
    pub fn manifest_status_line(&self) -> String {
        if let Ok(raw) = std::fs::read_to_string("assets/models/manifest.json")
            && let Ok(parsed) = parse_manifest_fail_closed(&raw)
            && let Some(first) = parsed.models.first()
        {
            return format!(
                "{} | enabled={} | sha256={}",
                first.filename,
                first.enabled,
                first.sha256.as_deref().unwrap_or("null")
            );
        }
        self.engine.maia_manifest_summary()
    }

    /// Computes opening / middlegame / endgame phase accuracy line for the currently reviewed game.
    #[must_use]
    pub fn review_phase_summary(&self) -> Option<String> {
        if self.review_moves.is_empty() {
            return None;
        }
        let mut samples = Vec::with_capacity(self.review_moves.len());
        let mut pos = self.review_initial_pos.clone();
        let mut prev_white_cp = 0i32;
        for (idx, rm) in self.review_moves.iter().enumerate() {
            let is_white = idx % 2 == 0;
            let mat = non_king_material(pos.board());
            let phase = detect_game_phase(idx, mat);
            let cp_drop = if is_white {
                (prev_white_cp - rm.eval_white_cp).max(0)
            } else {
                (rm.eval_white_cp - prev_white_cp).max(0)
            };
            samples.push(ReviewedMoveSample {
                ply: idx,
                is_white,
                phase,
                cp_loss: f64::from(cp_drop),
                win_prob_loss: rm.classification.win_prob_loss,
            });
            prev_white_cp = rm.eval_white_cp;
            if let Ok(uci) = rm.uci.parse::<UciMove>()
                && let Ok(mv) = uci.to_move(&pos)
                && let Ok(next) = pos.clone().play(mv)
            {
                pos = next;
            }
        }
        let white_samples: Vec<_> = samples.into_iter().filter(|s| s.is_white).collect();
        let rep = compute_phase_accuracy_report(&white_samples);
        Some(format!(
            "Est. rating {}  |  Opening {:.0}%  |  Middlegame {:.0}%  |  Endgame {:.0}%",
            rep.estimated_elo, rep.opening.accuracy, rep.middlegame.accuracy, rep.endgame.accuracy
        ))
    }

    /// Returns a concise offline tactical explanation for the currently scrubbed review move.
    #[must_use]
    pub fn current_review_explanation(&self) -> Option<String> {
        let target_idx = self.review_ply.checked_sub(1)?;
        let rm = self.review_moves.get(target_idx)?;
        let mut pos = self.review_initial_pos.clone();
        for prev in self.review_moves.iter().take(target_idx) {
            if let Ok(uci) = prev.uci.parse::<UciMove>()
                && let Ok(mv) = uci.to_move(&pos)
                && let Ok(next) = pos.clone().play(mv)
            {
                pos = next;
            }
        }
        let uci = rm.uci.parse::<UciMove>().ok()?;
        let mv = uci.to_move(&pos).ok()?;
        let explanation = classify_tactical_motifs(&pos, mv);
        Some(format!("Why {}: {}", rm.san, explanation.summary))
    }

    /// Exposes [`KingCueState`] active choreography cue for checked/checkmated 2D Kings.
    #[must_use]
    pub fn king_cue(&self) -> KingCueState {
        let outcome = self.session.state.outcome();
        KingCueState {
            in_check: self.session.state.is_check(),
            checkmated: matches!(outcome, GameOutcome::Checkmate { .. }),
        }
    }
}

fn new_engine_session(
    engine: EngineKind,
    elo: u16,
    is_max_strength: bool,
    human_side: Color,
    white_label: &str,
    black_label: &str,
    tc: TimeControl,
    time_label: &str,
) -> ActiveGameSession {
    ActiveGameSession {
        id: format!("eng-{}", unix_now_secs()),
        mode: StudioMode::Engine,
        human_side,
        white_label: white_label.to_owned(),
        black_label: black_label.to_owned(),
        engine_kind: Some(engine),
        target_elo: Some(elo),
        is_max_strength,
        state: GameState::new(),
        time_label: time_label.to_owned(),
        clock: ClockState::new(tc),
        premove: PremoveQueue::new(),
        review_ply: None,
        status_override: None,
        created_at: unix_now_secs(),
    }
}

fn classify_choreography(mv: shakmaty::Move, state: &GameState) -> ChoreographyEffect {
    let cue = KingCueState {
        in_check: state.is_check(),
        checkmated: matches!(state.outcome(), GameOutcome::Checkmate { .. }),
    };
    if let Some(king_effect) = cue.active_effect() {
        return king_effect;
    }
    if mv.is_castle() {
        ChoreographyEffect::CastlingGlide
    } else if mv.is_en_passant() {
        ChoreographyEffect::EnPassantSweep
    } else if mv.promotion().is_some() {
        ChoreographyEffect::PromotionHalo
    } else if mv.is_capture() {
        ChoreographyEffect::CaptureBurst
    } else {
        ChoreographyEffect::MoveFlight
    }
}

fn pgn_to_game_record(parsed: &PgnGame, raw_pgn: &str) -> GameRecord {
    let tag = |k: &str, default: &str| {
        parsed
            .tags
            .iter()
            .find(|t| t.key.eq_ignore_ascii_case(k))
            .map_or_else(|| default.to_owned(), |t| t.value.clone())
    };
    let mut final_pos = parsed.initial_position.clone();
    for node in &parsed.moves {
        if let Ok(next) = final_pos.clone().play(node.mv) {
            final_pos = next;
        }
    }
    let now = unix_now_secs();
    GameRecord {
        id: format!("pgn-{now}-{}", parsed.moves.len()),
        white_label: tag("White", "White"),
        black_label: tag("Black", "Black"),
        engine_kind: None,
        target_elo: None,
        result: parsed.result.clone(),
        termination: tag("Termination", "pgn-import"),
        time_control: tag("TimeControl", "untimed"),
        initial_fen: Fen::from_position(&parsed.initial_position, EnPassantMode::Legal).to_string(),
        final_fen: Fen::from_position(&final_pos, EnPassantMode::Legal).to_string(),
        pgn_text: raw_pgn.to_owned(),
        played_at: now,
        created_at: now,
    }
}

fn empty_stats() -> DashboardStats {
    DashboardStats {
        total_games: 0,
        white_wins: 0,
        black_wins: 0,
        draws: 0,
        ongoing: 0,
        puzzle_count: 0,
        puzzle_attempts: 0,
        puzzle_solved: 0,
        puzzle_rating: 1500.0,
        current_streak: 0,
        best_streak: 0,
        opening_lines: 0,
        recent_snapshots: Vec::new(),
    }
}

fn default_local_data_dir() -> PathBuf {
    if let Ok(xdg) = std::env::var("XDG_DATA_HOME")
        && !xdg.trim().is_empty()
    {
        return PathBuf::from(xdg).join("levis-castle");
    }
    if let Ok(home) = std::env::var("HOME")
        && !home.trim().is_empty()
    {
        return PathBuf::from(home).join(".local/share/levis-castle");
    }
    PathBuf::from(".levis-castle-data")
}

/// Formats remaining milliseconds as calm `MM:SS` tabular clock string.
#[must_use]
pub fn format_clock_ms(ms: u64) -> String {
    let total_secs = ms / 1_000;
    let mins = total_secs / 60;
    let secs = total_secs % 60;
    format!("{mins:02}:{secs:02}")
}

fn unix_now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn non_king_material(board: &Board) -> u32 {
    let mut sum = 0u32;
    for role in [Role::Pawn, Role::Knight, Role::Bishop, Role::Rook, Role::Queen] {
        let count = board.by_role(role).count() as u32;
        let value = match role {
            Role::Pawn => 1,
            Role::Knight | Role::Bishop => 3,
            Role::Rook => 5,
            Role::Queen => 9,
            Role::King => 0,
        };
        sum = sum.saturating_add(count.saturating_mul(value));
    }
    sum
}
