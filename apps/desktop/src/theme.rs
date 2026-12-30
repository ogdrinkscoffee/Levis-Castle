//! Parlor Design System tokens for `apps/desktop` (`design-tokens.tokens.json`, W3C `2025.10`).
//!
//! - Default theme: [`ParlorTheme::Dark`] (`parlor-dark`: espresso / walnut / brushed-brass).
//! - Accessible light theme: [`ParlorTheme::Light`] (`parlor-light`: parchment / alabaster / espresso).
//! - `studio_charcoal` remains deferred to `P1` (Per Phase 2 Q39).
//! - `border_control` is strictly SC 1.4.11 non-text UI border chrome (`4.19:1` dark / `4.38:1` light)
//!   and MUST never be used as foreground text. All text tokens verify `>= 5.76:1`.
//! - Offline typography declares `Fraunces`, `Inter`, and `JetBrains Mono` with system fallbacks
//!   while binary `.ttf`/`.woff2` assets remain `Blocked (Manual)` (`Q37`). Zero Google Fonts CDN calls.

use iced::Color;

/// Active parlor color theme (`studio_charcoal` deferred to P1).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum ParlorTheme {
    /// Warm espresso, walnut, and brushed-brass default theme.
    #[default]
    Dark,
    /// Accessible parchment, alabaster, and darkened-brass light theme.
    Light,
}

impl ParlorTheme {
    /// Toggles between `ParlorDark` and `ParlorLight`.
    #[must_use]
    pub const fn toggle(self) -> Self {
        match self {
            Self::Dark => Self::Light,
            Self::Light => Self::Dark,
        }
    }

    /// Resolves semantic color tokens for this theme.
    #[must_use]
    pub const fn palette(self) -> ParlorPalette {
        match self {
            Self::Dark => PARLOR_DARK,
            Self::Light => PARLOR_LIGHT,
        }
    }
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
    /// Primary body/heading foreground (`>= 15.5:1`).
    pub fg_primary: Color,
    /// Muted secondary label foreground (`>= 7.2:1`).
    pub fg_secondary: Color,
    /// High-contrast foreground on accent buttons (`>= 5.7:1`).
    pub fg_on_accent: Color,
    /// Subtle structural hairline divider.
    pub border_subtle: Color,
    /// Non-text UI control border (SC 1.4.11 ONLY: `4.19:1` dark / `4.38:1` light; never text).
    pub border_control: Color,
    /// Primary brushed-brass accent.
    pub accent_primary: Color,
    /// Hover highlight for brushed-brass accent.
    pub accent_hover: Color,
    /// Unobstructed `2px` keyboard focus ring (`WCAG 2.4.11`).
    pub focus_ring: Color,
    /// Light chessboard square (alabaster).
    pub board_light: Color,
    /// Dark chessboard square (walnut).
    pub board_dark: Color,
    /// Oiled walnut board frame.
    pub board_frame: Color,
    /// Brushed-brass corner inlay pin.
    pub board_brass_pin: Color,
    /// Info foreground (`>= 7.0:1`).
    pub status_info_fg: Color,
    /// Success foreground (`>= 6.6:1`).
    pub status_success_fg: Color,
    /// Warning foreground (`>= 6.0:1`).
    pub status_warn_fg: Color,
    /// Danger foreground (`>= 6.3:1`).
    pub status_danger_fg: Color,
}

const fn rgb_hex(hex: u32) -> Color {
    Color::from_rgb(
        ((hex >> 16) & 0xFF) as f32 / 255.0,
        ((hex >> 8) & 0xFF) as f32 / 255.0,
        (hex & 0xFF) as f32 / 255.0,
    )
}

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
    status_info_fg: rgb_hex(0x7DB4DA),
    status_success_fg: rgb_hex(0x6FBF8D),
    status_warn_fg: rgb_hex(0xE6B450),
    status_danger_fg: rgb_hex(0xE57A6D),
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
    status_info_fg: rgb_hex(0x1E5278),
    status_success_fg: rgb_hex(0x1F5D3A),
    status_warn_fg: rgb_hex(0x7A4F0A),
    status_danger_fg: rgb_hex(0x8F271E),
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

/// Offline font family names (`Blocked (Manual)` for binary `.ttf`/`.woff2` files per Q37).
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
