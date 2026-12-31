//! Parlor Design System tokens for `apps/desktop` (`design-tokens.tokens.json`, W3C `2025.10`).
//!
//! - Default theme: [`ParlorTheme::Dark`] (`parlor-dark`: espresso / walnut / brushed-brass).
//! - Accessible light theme: [`ParlorTheme::Light`] (`parlor-light`: parchment / alabaster / espresso).
//! - Cohesive triads: [`ParlorTheme::Midnight`], [`ParlorTheme::Tournament`], and [`ParlorTheme::Slate`].
//! - `border_control` is strictly SC 1.4.11 non-text UI border chrome and MUST never be used as
//!   foreground text. All text tokens verify WCAG AA `>= 4.5:1`.

use iced::Color;

/// Active parlor color theme.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum ParlorTheme {
    /// Warm espresso, walnut, and brushed-brass default theme.
    #[default]
    Dark,
    /// Accessible parchment, alabaster, and darkened-brass light theme.
    Light,
    /// Pure black OLED chrome with midnight slate board and moonstone pieces.
    Midnight,
    /// Clubhouse pine chrome with tournament green board and boxwood pieces.
    Tournament,
    /// Cool editorial stone chrome with Nordic slate board and frost/gunmetal pieces.
    Slate,
}

impl ParlorTheme {
    /// All supported parlor themes in UI presentation order.
    pub const ALL: [Self; 5] = [
        Self::Dark,
        Self::Light,
        Self::Midnight,
        Self::Tournament,
        Self::Slate,
    ];

    /// Plain-language display label shown in Settings and header controls.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::Dark => "Parlor Dark",
            Self::Light => "Parlor Light",
            Self::Midnight => "Midnight",
            Self::Tournament => "Tournament",
            Self::Slate => "Nordic Slate",
        }
    }

    /// Stable serialized key persisted in local settings.
    #[must_use]
    pub const fn storage_key(self) -> &'static str {
        match self {
            Self::Dark => "dark",
            Self::Light => "light",
            Self::Midnight => "midnight",
            Self::Tournament => "tournament",
            Self::Slate => "slate",
        }
    }

    /// Parses a persisted theme string cleanly, defaulting to [`ParlorTheme::Dark`].
    #[must_use]
    pub fn from_storage_key(raw: &str) -> Self {
        let norm = raw.trim().trim_matches('"').to_ascii_lowercase();
        match norm.as_str() {
            "light" => Self::Light,
            "midnight" | "amoled" => Self::Midnight,
            "tournament" => Self::Tournament,
            "slate" | "nordic_slate" => Self::Slate,
            _ => Self::Dark,
        }
    }

    /// Cycles to the next parlor theme.
    #[must_use]
    pub const fn next(self) -> Self {
        match self {
            Self::Dark => Self::Light,
            Self::Light => Self::Midnight,
            Self::Midnight => Self::Tournament,
            Self::Tournament => Self::Slate,
            Self::Slate => Self::Dark,
        }
    }

    /// Returns true when the underlying window surface is dark.
    #[must_use]
    pub const fn is_dark(self) -> bool {
        matches!(self, Self::Dark | Self::Midnight | Self::Tournament)
    }

    /// Default paired chessboard surface for this theme.
    #[must_use]
    pub const fn default_board(self) -> BoardPaletteChoice {
        match self {
            Self::Dark | Self::Light => BoardPaletteChoice::Walnut,
            Self::Midnight => BoardPaletteChoice::Midnight,
            Self::Tournament => BoardPaletteChoice::Tournament,
            Self::Slate => BoardPaletteChoice::Slate,
        }
    }

    /// Resolves semantic color tokens for this theme.
    #[must_use]
    pub const fn palette(self) -> ParlorPalette {
        match self {
            Self::Dark => PARLOR_DARK,
            Self::Light => PARLOR_LIGHT,
            Self::Midnight => PARLOR_MIDNIGHT,
            Self::Tournament => PARLOR_TOURNAMENT,
            Self::Slate => PARLOR_SLATE,
        }
    }
}

/// Optional chessboard surface selection (`MatchTheme` follows active [`ParlorTheme`]).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum BoardPaletteChoice {
    /// Pair the board surface automatically with the active [`ParlorTheme`].
    #[default]
    MatchTheme,
    Walnut,
    Slate,
    Tournament,
    Emerald,
    Ocean,
    Midnight,
}

impl BoardPaletteChoice {
    /// All board choices shown in Settings.
    pub const ALL: [Self; 7] = [
        Self::MatchTheme,
        Self::Walnut,
        Self::Slate,
        Self::Tournament,
        Self::Emerald,
        Self::Ocean,
        Self::Midnight,
    ];

    /// Plain-language display label.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::MatchTheme => "Match theme",
            Self::Walnut => "Walnut",
            Self::Slate => "Slate",
            Self::Tournament => "Tournament",
            Self::Emerald => "Emerald",
            Self::Ocean => "Ocean",
            Self::Midnight => "Midnight",
        }
    }

    /// Stable serialized key persisted in local settings.
    #[must_use]
    pub const fn storage_key(self) -> &'static str {
        match self {
            Self::MatchTheme => "match",
            Self::Walnut => "walnut",
            Self::Slate => "slate",
            Self::Tournament => "tournament",
            Self::Emerald => "emerald",
            Self::Ocean => "ocean",
            Self::Midnight => "midnight",
        }
    }

    /// Parses a persisted board palette choice cleanly.
    #[must_use]
    pub fn from_storage_key(raw: &str) -> Self {
        let norm = raw.trim().trim_matches('"').to_ascii_lowercase();
        match norm.as_str() {
            "walnut" => Self::Walnut,
            "slate" => Self::Slate,
            "tournament" => Self::Tournament,
            "emerald" => Self::Emerald,
            "ocean" => Self::Ocean,
            "midnight" => Self::Midnight,
            _ => Self::MatchTheme,
        }
    }
}

/// SVG piece hex replacements derived from canonical crescent-staunton SVGs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PieceThemeColors {
    pub w_fill: &'static str,
    pub w_stroke: &'static str,
    pub w_detail: &'static str,
    pub b_fill: &'static str,
    pub b_stroke: &'static str,
    pub b_detail: &'static str,
}

/// Semantic parlor palette mapped 1:1 from `design-tokens.tokens.json`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ParlorPalette {
    /// Root window canvas background.
    pub bg_canvas: Color,
    /// Primary elevated panel surface.
    pub bg_surface: Color,
    /// Secondary raised card/dialog surface.
    pub bg_surface_raised: Color,
    /// Recessed control well background (slider track, input field, toggle trough).
    pub bg_recessed: Color,
    /// Primary body/heading foreground (`>= 14.0:1`).
    pub fg_primary: Color,
    /// Muted secondary label foreground (`>= 6.5:1`).
    pub fg_secondary: Color,
    /// High-contrast foreground on accent buttons (`>= 5.7:1`).
    pub fg_on_accent: Color,
    /// Subtle structural hairline divider.
    pub border_subtle: Color,
    /// Non-text UI control border (`SC 1.4.11` ONLY; never text).
    pub border_control: Color,
    /// Primary accent color.
    pub accent_primary: Color,
    /// Hover highlight for primary accent.
    pub accent_hover: Color,
    /// Unobstructed `2px` keyboard focus ring (`WCAG 2.4.11`).
    pub focus_ring: Color,
    /// Light chessboard square.
    pub board_light: Color,
    /// Dark chessboard square.
    pub board_dark: Color,
    /// Outer chessboard frame.
    pub board_frame: Color,
    /// Corner inlay pin.
    pub board_brass_pin: Color,
    /// Blended last-move highlight on light square.
    pub board_last_light: Color,
    /// Blended last-move highlight on dark square.
    pub board_last_dark: Color,
    /// Blended selected-square highlight on light square.
    pub board_selected_light: Color,
    /// Blended selected-square highlight on dark square.
    pub board_selected_dark: Color,
    /// Legal destination dot on light square.
    pub board_legal_dot_light: Color,
    /// Legal destination dot on dark square.
    pub board_legal_dot_dark: Color,
    /// Info foreground.
    pub status_info_fg: Color,
    /// Success foreground.
    pub status_success_fg: Color,
    /// Warning foreground.
    pub status_warn_fg: Color,
    /// Danger foreground.
    pub status_danger_fg: Color,
    /// Cohesive White/Black chess piece SVG hex palette.
    pub piece_palette: PieceThemeColors,
}

const fn rgb_hex(hex: u32) -> Color {
    Color::from_rgb(
        ((hex >> 16) & 0xFF) as f32 / 255.0,
        ((hex >> 8) & 0xFF) as f32 / 255.0,
        (hex & 0xFF) as f32 / 255.0,
    )
}

const fn rgba_hex(hex: u32, alpha: f32) -> Color {
    Color::from_rgba(
        ((hex >> 16) & 0xFF) as f32 / 255.0,
        ((hex >> 8) & 0xFF) as f32 / 255.0,
        (hex & 0xFF) as f32 / 255.0,
        alpha,
    )
}

/// Resolves the active [`ParlorPalette`] combining app theme and optional board override.
#[must_use]
pub const fn resolve_palette(theme: ParlorTheme, board: BoardPaletteChoice) -> ParlorPalette {
    let mut pal = theme.palette();
    let effective_board = match board {
        BoardPaletteChoice::MatchTheme => theme.default_board(),
        other => other,
    };
    match effective_board {
        BoardPaletteChoice::Walnut | BoardPaletteChoice::MatchTheme => {
            if matches!(theme, ParlorTheme::Light) {
                pal.board_light = rgb_hex(0xF4ECDF);
            } else {
                pal.board_light = rgb_hex(0xE8DCC8);
            }
            pal.board_dark = rgb_hex(0x7A543A);
            pal.board_frame = rgb_hex(0x5E3F2C);
            pal.board_brass_pin = rgb_hex(0xD4A857);
        }
        BoardPaletteChoice::Slate => {
            pal.board_light = rgb_hex(0xD7DDE4);
            pal.board_dark = rgb_hex(0x566A7E);
            pal.board_frame = rgb_hex(0x26303A);
            pal.board_brass_pin = rgb_hex(0x7BA3C9);
        }
        BoardPaletteChoice::Tournament => {
            pal.board_light = rgb_hex(0xECE6CD);
            pal.board_dark = rgb_hex(0x5E7F4E);
            pal.board_frame = rgb_hex(0x2C3826);
            pal.board_brass_pin = rgb_hex(0xD4B363);
        }
        BoardPaletteChoice::Emerald => {
            pal.board_light = rgb_hex(0xE3EFE9);
            pal.board_dark = rgb_hex(0x2F6F5E);
            pal.board_frame = rgb_hex(0x19362E);
            pal.board_brass_pin = rgb_hex(0x88CFAF);
        }
        BoardPaletteChoice::Ocean => {
            pal.board_light = rgb_hex(0xDDEBF2);
            pal.board_dark = rgb_hex(0x3D6E8F);
            pal.board_frame = rgb_hex(0x1A3142);
            pal.board_brass_pin = rgb_hex(0x7EB4D9);
        }
        BoardPaletteChoice::Midnight => {
            pal.board_light = rgb_hex(0xC5C8D4);
            pal.board_dark = rgb_hex(0x3B3F52);
            pal.board_frame = rgb_hex(0x181A24);
            pal.board_brass_pin = rgb_hex(0x8FB3EC);
        }
    }
    pal
}

const CANONICAL_PIECES: PieceThemeColors = PieceThemeColors {
    w_fill: "#F6EFE2",
    w_stroke: "#1B1410",
    w_detail: "#8C6F52",
    b_fill: "#241B15",
    b_stroke: "#E8D8BF",
    b_detail: "#B9945E",
};

const MIDNIGHT_PIECES: PieceThemeColors = PieceThemeColors {
    w_fill: "#EDF2FA",
    w_stroke: "#181D29",
    w_detail: "#5F6E87",
    b_fill: "#1C202C",
    b_stroke: "#D0D9E8",
    b_detail: "#8FA2C2",
};

const TOURNAMENT_PIECES: PieceThemeColors = PieceThemeColors {
    w_fill: "#F3ECD5",
    w_stroke: "#1F291D",
    w_detail: "#6D7A56",
    b_fill: "#1D241E",
    b_stroke: "#DCE2CE",
    b_detail: "#92AB82",
};

const SLATE_PIECES: PieceThemeColors = PieceThemeColors {
    w_fill: "#F4F7FA",
    w_stroke: "#1B2633",
    w_detail: "#5B6F84",
    b_fill: "#222C38",
    b_stroke: "#DAE3ED",
    b_detail: "#8FA5BD",
};

/// Default `parlor-dark` palette.
pub const PARLOR_DARK: ParlorPalette = ParlorPalette {
    bg_canvas: rgb_hex(0x120D0A),
    bg_surface: rgb_hex(0x1B1410),
    bg_surface_raised: rgb_hex(0x271E18),
    bg_recessed: rgb_hex(0x0D0907),
    fg_primary: rgb_hex(0xF4ECDF),
    fg_secondary: rgb_hex(0xC4B5A2),
    fg_on_accent: rgb_hex(0x120D0A),
    border_subtle: rgb_hex(0x382B23),
    border_control: rgb_hex(0x8C7563),
    accent_primary: rgb_hex(0xD4A857),
    accent_hover: rgb_hex(0xE3BE73),
    focus_ring: rgb_hex(0xE3BE73),
    board_light: rgb_hex(0xE8DCC8),
    board_dark: rgb_hex(0x7A543A),
    board_frame: rgb_hex(0x5E3F2C),
    board_brass_pin: rgb_hex(0xD4A857),
    board_last_light: rgb_hex(0xD8BC83),
    board_last_dark: rgb_hex(0x9E7847),
    board_selected_light: rgb_hex(0xDFBE78),
    board_selected_dark: rgb_hex(0xAE8348),
    board_legal_dot_light: rgba_hex(0x1C1611, 0.34),
    board_legal_dot_dark: rgba_hex(0xF6F0E6, 0.40),
    status_info_fg: rgb_hex(0x7DB4DA),
    status_success_fg: rgb_hex(0x6FBF8D),
    status_warn_fg: rgb_hex(0xE6B450),
    status_danger_fg: rgb_hex(0xE57A6D),
    piece_palette: CANONICAL_PIECES,
};

/// Accessible `parlor-light` palette.
pub const PARLOR_LIGHT: ParlorPalette = ParlorPalette {
    bg_canvas: rgb_hex(0xFAF6EF),
    bg_surface: rgb_hex(0xF4ECDF),
    bg_surface_raised: rgb_hex(0xFFFFFF),
    bg_recessed: rgb_hex(0xE8DCC8),
    fg_primary: rgb_hex(0x1B1410),
    fg_secondary: rgb_hex(0x594A3E),
    fg_on_accent: rgb_hex(0xFAF6EF),
    border_subtle: rgb_hex(0xD8C6AB),
    border_control: rgb_hex(0x7D6A5B),
    accent_primary: rgb_hex(0x7D5B1C),
    accent_hover: rgb_hex(0x634714),
    focus_ring: rgb_hex(0x7D5B1C),
    board_light: rgb_hex(0xF4ECDF),
    board_dark: rgb_hex(0x7A543A),
    board_frame: rgb_hex(0x5E3F2C),
    board_brass_pin: rgb_hex(0xD4A857),
    board_last_light: rgb_hex(0xE1C690),
    board_last_dark: rgb_hex(0x9E7847),
    board_selected_light: rgb_hex(0xD7B570),
    board_selected_dark: rgb_hex(0xAD8247),
    board_legal_dot_light: rgba_hex(0x1C1611, 0.34),
    board_legal_dot_dark: rgba_hex(0xF6F0E6, 0.40),
    status_info_fg: rgb_hex(0x1E5278),
    status_success_fg: rgb_hex(0x1F5D3A),
    status_warn_fg: rgb_hex(0x7A4F0A),
    status_danger_fg: rgb_hex(0x8F271E),
    piece_palette: CANONICAL_PIECES,
};

/// Midnight OLED pure-black + silver-indigo palette.
pub const PARLOR_MIDNIGHT: ParlorPalette = ParlorPalette {
    bg_canvas: rgb_hex(0x000000),
    bg_surface: rgb_hex(0x0D0F16),
    bg_surface_raised: rgb_hex(0x161925),
    bg_recessed: rgb_hex(0x07090E),
    fg_primary: rgb_hex(0xEEF2FA),
    fg_secondary: rgb_hex(0xB6C1D4),
    fg_on_accent: rgb_hex(0x070B12),
    border_subtle: rgb_hex(0x23293B),
    border_control: rgb_hex(0x6D7B99),
    accent_primary: rgb_hex(0x8FB3EC),
    accent_hover: rgb_hex(0xA6C4F5),
    focus_ring: rgb_hex(0xA6C4F5),
    board_light: rgb_hex(0xC5C8D4),
    board_dark: rgb_hex(0x3B3F52),
    board_frame: rgb_hex(0x181A24),
    board_brass_pin: rgb_hex(0x8FB3EC),
    board_last_light: rgb_hex(0xADC0DE),
    board_last_dark: rgb_hex(0x5B6E91),
    board_selected_light: rgb_hex(0x9CB7E3),
    board_selected_dark: rgb_hex(0x6881AE),
    board_legal_dot_light: rgba_hex(0x181D29, 0.38),
    board_legal_dot_dark: rgba_hex(0xEDF2FA, 0.45),
    status_info_fg: rgb_hex(0x8FB3EC),
    status_success_fg: rgb_hex(0x5ED39F),
    status_warn_fg: rgb_hex(0xE8BE68),
    status_danger_fg: rgb_hex(0xEC776C),
    piece_palette: MIDNIGHT_PIECES,
};

/// Tournament pine & boxwood clubhouse palette.
pub const PARLOR_TOURNAMENT: ParlorPalette = ParlorPalette {
    bg_canvas: rgb_hex(0x0E1612),
    bg_surface: rgb_hex(0x16211B),
    bg_surface_raised: rgb_hex(0x1F2E26),
    bg_recessed: rgb_hex(0x09100D),
    fg_primary: rgb_hex(0xEFF4F0),
    fg_secondary: rgb_hex(0xB9CBC0),
    fg_on_accent: rgb_hex(0x09140E),
    border_subtle: rgb_hex(0x283A30),
    border_control: rgb_hex(0x6D8777),
    accent_primary: rgb_hex(0x75C99A),
    accent_hover: rgb_hex(0x8CD6AC),
    focus_ring: rgb_hex(0x8CD6AC),
    board_light: rgb_hex(0xECE6CD),
    board_dark: rgb_hex(0x5E7F4E),
    board_frame: rgb_hex(0x2C3826),
    board_brass_pin: rgb_hex(0xD4B363),
    board_last_light: rgb_hex(0xDFCF9C),
    board_last_dark: rgb_hex(0x819655),
    board_selected_light: rgb_hex(0xDAC684),
    board_selected_dark: rgb_hex(0x90A45A),
    board_legal_dot_light: rgba_hex(0x1F291D, 0.36),
    board_legal_dot_dark: rgba_hex(0xF3ECD5, 0.44),
    status_info_fg: rgb_hex(0x7EBCE6),
    status_success_fg: rgb_hex(0x75C99A),
    status_warn_fg: rgb_hex(0xE6BD5A),
    status_danger_fg: rgb_hex(0xEA766A),
    piece_palette: TOURNAMENT_PIECES,
};

/// Nordic Slate editorial light stone palette.
pub const PARLOR_SLATE: ParlorPalette = ParlorPalette {
    bg_canvas: rgb_hex(0xEAEFF4),
    bg_surface: rgb_hex(0xF6F9FC),
    bg_surface_raised: rgb_hex(0xFFFFFF),
    bg_recessed: rgb_hex(0xDCE4EC),
    fg_primary: rgb_hex(0x17212B),
    fg_secondary: rgb_hex(0x455566),
    fg_on_accent: rgb_hex(0xFFFFFF),
    border_subtle: rgb_hex(0xC6D2DF),
    border_control: rgb_hex(0x617385),
    accent_primary: rgb_hex(0x24598A),
    accent_hover: rgb_hex(0x1C476F),
    focus_ring: rgb_hex(0x24598A),
    board_light: rgb_hex(0xD7DDE4),
    board_dark: rgb_hex(0x566A7E),
    board_frame: rgb_hex(0x26303A),
    board_brass_pin: rgb_hex(0x7BA3C9),
    board_last_light: rgb_hex(0xABC2D9),
    board_last_dark: rgb_hex(0x5D82A6),
    board_selected_light: rgb_hex(0x96B4D4),
    board_selected_dark: rgb_hex(0x5682AE),
    board_legal_dot_light: rgba_hex(0x1B2633, 0.36),
    board_legal_dot_dark: rgba_hex(0xF4F7FA, 0.44),
    status_info_fg: rgb_hex(0x1D5182),
    status_success_fg: rgb_hex(0x146E4E),
    status_warn_fg: rgb_hex(0x7D4F09),
    status_danger_fg: rgb_hex(0x992D24),
    piece_palette: SLATE_PIECES,
};

/// Colorblind-safe move-tier badge colors (always paired with symbol + label!).
#[must_use]
pub const fn move_tier_color(tier: chess_core::MoveTier) -> Color {
    match tier {
        chess_core::MoveTier::Brilliant => rgb_hex(0x26C2A3),
        chess_core::MoveTier::Great => rgb_hex(0x5C9CE6),
        chess_core::MoveTier::Best => rgb_hex(0x78B857),
        chess_core::MoveTier::Excellent => rgb_hex(0x96C46A),
        chess_core::MoveTier::Good => rgb_hex(0xB8A98E),
        chess_core::MoveTier::Book => rgb_hex(0xC49A6C),
        chess_core::MoveTier::Inaccuracy => rgb_hex(0xE6B450),
        chess_core::MoveTier::Mistake => rgb_hex(0xE8834A),
        chess_core::MoveTier::Blunder => rgb_hex(0xDC5449),
    }
}

/// Offline font family names.
pub const FONT_DISPLAY_STACK: [&str; 3] = ["Fraunces", "Georgia", "serif"];
/// Offline UI sans font family stack.
pub const FONT_UI_STACK: [&str; 3] = ["Inter", "system-ui", "sans-serif"];
/// Offline monospace font family stack (apply `tabular-nums` for clocks/Elo/eval/checksums).
pub const FONT_MONO_STACK: [&str; 3] = ["JetBrains Mono", "ui-monospace", "monospace"];

/// Radii tokens (px) from `design-tokens.tokens.json`.
pub const RADIUS_XS: f32 = 4.0;
/// Small radius token (px).
pub const RADIUS_SM: f32 = 6.0;
/// Medium radius token (px).
pub const RADIUS_MD: f32 = 10.0;
/// Large radius token (px).
pub const RADIUS_LG: f32 = 14.0;

/// Minimum touch/click target size on compact controls (px).
pub const MIN_TOUCH_TARGET_PX: f32 = 44.0;
/// Tactile keycap press travel applied strictly to UI chrome buttons (px).
pub const CHROME_PRESS_TRAVEL_PX: f32 = 1.5;
