//! Canonical responsive layout breakpoints, splitter clamping & route definitions
//! synced 1:1 with `docs/RESPONSIVE_LAYOUT.md`.
//!
//! Zero magic numbers outside these constants. Never masks overflow with hidden clipping;
//! preserves user `preferred_side_panel_px` separately from runtime clamped `effective_size`.

/// Canonical viewport tier (`docs/RESPONSIVE_LAYOUT.md` §2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ViewportTier {
    /// `320–479` logical px (narrow split-screen / tiny window).
    Xs,
    /// `480–767` logical px (compact window).
    Sm,
    /// `768–1023` logical px (tablet portrait / 50% laptop split).
    Md,
    /// `1024–1279` logical px (compact laptop / 1080p @ 150%).
    Lg,
    /// `1280–1535` logical px (standard laptop / 1080p @ 125%).
    Xl,
    /// `1536–1919` logical px (Full HD 100%).
    Xxl,
    /// `>= 1920` logical px (QHD / 4K / ultrawide — rail capped, extra width to board).
    Wide,
}

impl ViewportTier {
    /// Classifies an effective logical width (post OS DPI scale).
    #[must_use]
    pub fn from_logical_width(width_px: f32) -> Self {
        if width_px < 480.0 {
            Self::Xs
        } else if width_px < 768.0 {
            Self::Sm
        } else if width_px < 1024.0 {
            Self::Md
        } else if width_px < 1280.0 {
            Self::Lg
        } else if width_px < 1536.0 {
            Self::Xl
        } else if width_px < 1920.0 {
            Self::Xxl
        } else {
            Self::Wide
        }
    }

    /// Short human-readable label for compact layout chrome.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::Xs => "xs",
            Self::Sm => "sm",
            Self::Md => "md",
            Self::Lg => "lg",
            Self::Xl => "xl",
            Self::Xxl => "2xl",
            Self::Wide => "wide",
        }
    }

    /// Whether primary navigation docks as a slim/full vertical rail (vs compact drawer/top bar).
    #[must_use]
    pub const fn uses_side_rail(self) -> bool {
        matches!(self, Self::Lg | Self::Xl | Self::Xxl | Self::Wide)
    }

    /// Whether the secondary inspector panel docks side-by-side with the board.
    #[must_use]
    pub const fn docks_inspector(self) -> bool {
        matches!(self, Self::Lg | Self::Xl | Self::Xxl | Self::Wide)
    }
}

/// Short-height adaptation threshold (`docs/RESPONSIVE_LAYOUT.md` §2).
pub const SHORT_HEIGHT_PX: f32 = 640.0;
/// Minimum protected board workspace width (px).
pub const WORKSPACE_MIN_PX: f32 = 300.0;
/// Capped navigation rail width on wide/ultrawide monitors (px).
pub const NAV_RAIL_WIDE_PX: f32 = 216.0;
/// Slim icon/short-label navigation rail width on `lg`/`xl` (px).
pub const NAV_RAIL_SLIM_PX: f32 = 160.0;
/// Minimum inspector side-panel width (px).
pub const SIDE_PANEL_MIN_PX: f32 = 260.0;
/// Maximum inspector side-panel width (px).
pub const SIDE_PANEL_MAX_PX: f32 = 460.0;
/// Default user preferred inspector side-panel width (px).
pub const SIDE_PANEL_DEFAULT_PX: f32 = 320.0;
/// Keyboard step delta for resizing the inspector splitter (px).
pub const SPLITTER_KEY_STEP_PX: f32 = 24.0;

/// Computes runtime clamped side-panel width without mutating user preference (`§4`).
#[must_use]
pub fn clamp_side_panel_px(preferred_px: f32, container_width_px: f32, rail_width_px: f32) -> f32 {
    let available_max = (container_width_px - rail_width_px - WORKSPACE_MIN_PX).max(0.0);
    let upper = SIDE_PANEL_MAX_PX.min(available_max);
    if upper < SIDE_PANEL_MIN_PX {
        return 0.0;
    }
    preferred_px.clamp(SIDE_PANEL_MIN_PX, upper)
}

/// Computes effective navigation rail width (capped on `wide` so extra width goes to the board).
#[must_use]
pub const fn nav_rail_width_px(tier: ViewportTier, rail_expanded: bool) -> f32 {
    match tier {
        ViewportTier::Xs | ViewportTier::Sm | ViewportTier::Md => 0.0,
        ViewportTier::Lg | ViewportTier::Xl => {
            if rail_expanded {
                NAV_RAIL_WIDE_PX
            } else {
                NAV_RAIL_SLIM_PX
            }
        }
        ViewportTier::Xxl | ViewportTier::Wide => NAV_RAIL_WIDE_PX,
    }
}

/// Snapshot of runtime shell layout derived from logical viewport width/height and preferences.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LayoutSnapshot {
    /// Active canonical breakpoint tier.
    pub tier: ViewportTier,
    /// Whether short-height chrome tightening is active (`height <= 640px`).
    pub short_height: bool,
    /// Effective rail width (px; `0` when collapsed to top/bottom bar).
    pub rail_width_px: f32,
    /// Effective inspector width (px; `0` when stacked or folded into drawer).
    pub inspector_width_px: f32,
    /// Remaining logical width dedicated to the strictly 2D chessboard workspace.
    pub workspace_width_px: f32,
    /// Effective outer padding token (px).
    pub outer_padding_px: u16,
}

impl LayoutSnapshot {
    /// Derives layout metrics from logical viewport dimensions without destroying user state.
    #[must_use]
    pub fn compute(
        logical_width: f32,
        logical_height: f32,
        preferred_side_panel_px: f32,
        rail_expanded: bool,
        inspector_open: bool,
    ) -> Self {
        let width = logical_width.max(320.0);
        let height = logical_height.max(360.0);
        let tier = ViewportTier::from_logical_width(width);
        let short_height = height <= SHORT_HEIGHT_PX;
        let rail_width_px = nav_rail_width_px(tier, rail_expanded);
        let inspector_width_px = if inspector_open && tier.docks_inspector() {
            clamp_side_panel_px(preferred_side_panel_px, width, rail_width_px)
        } else {
            0.0
        };
        let outer_padding_px = if short_height || matches!(tier, ViewportTier::Xs | ViewportTier::Sm) {
            8
        } else {
            16
        };
        let workspace_width_px = (width - rail_width_px - inspector_width_px - f32::from(outer_padding_px) * 2.0)
            .max(WORKSPACE_MIN_PX.min(width - f32::from(outer_padding_px) * 2.0));
        Self {
            tier,
            short_height,
            rail_width_px,
            inspector_width_px,
            workspace_width_px,
            outer_padding_px,
        }
    }
}

/// Primary parlor navigation routes covering all 16 P0 desktop workflows (`M4a`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum ShellRoute {
    /// Home Dashboard: Resume Active Game card, quick-launch tiles, live stats, 2D preview.
    #[default]
    Home,
    /// Merged Engine Picker (`Bot Roster | Custom Elo`) and Live Play Studio.
    Play,
    /// Unlimited Stockfish 19 Game Review, Eval Bar & 9-tier move classifications.
    Review,
    /// Rated Puzzles (Glicko-2) + Daily Streak (`RULE-03` empty state until CC0 pack imported).
    Puzzles,
    /// Opening Trainer (SM-2 lite) + PGN line import (`RULE-03` empty state until imported).
    Openings,
    /// Interactive 2D Board Editor with strict `chess-core` FEN validation.
    Editor,
    /// Cursor-paginated local Game History, PGN import/export, and checksummed bundle export.
    History,
    /// Live local SQLite Stats Dashboard (`tabular-nums`, zero fake numbers).
    Stats,
    /// Theme, motion, Stockfish caps, Pack Manager, diagnostics, Legal/Source, EU AI Act Art. 50 & Wipe.
    Settings,
}

impl ShellRoute {
    /// Ordered navigation items rendered across rail/bar/overflow views (zero feature deletion).
    pub const ALL: [Self; 9] = [
        Self::Home,
        Self::Play,
        Self::Review,
        Self::Puzzles,
        Self::Openings,
        Self::Editor,
        Self::History,
        Self::Stats,
        Self::Settings,
    ];

    /// Plain-language button label.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::Home => "Home",
            Self::Play => "Play",
            Self::Review => "Review",
            Self::Puzzles => "Puzzles",
            Self::Openings => "Openings",
            Self::Editor => "Board Editor",
            Self::History => "History",
            Self::Stats => "Stats",
            Self::Settings => "Settings",
        }
    }

    /// Concise route subtitle rendered inside workspace header chrome.
    #[must_use]
    pub const fn shell_description(self) -> &'static str {
        match self {
            Self::Home => "Local-first parlor dashboard backed by SQLite storage.",
            Self::Play => "Play vs. Maia-3 (5m), Stockfish 19, original parlor bots, or Pass & Play.",
            Self::Review => "Unlimited Stockfish 19 Game Review, evaluation bar, and 9-tier badges.",
            Self::Puzzles => "Glicko-2 rated puzzles and calendar-day streak (verified CC0 packs only).",
            Self::Openings => "SM-2 spaced-repetition opening repertoire drill (user PGN lines only).",
            Self::Editor => "2D piece placement with strict chess-core FEN validation.",
            Self::History => "Cursor-paginated local games, hostile-validated PGN import/export, and bundles.",
            Self::Stats => "Live SQLite game outcomes, puzzle Glicko-2 rating, and streak snapshots.",
            Self::Settings => "Appearance, motion, engine limits, Pack Manager, Legal, and local data wipe.",
        }
    }
}
