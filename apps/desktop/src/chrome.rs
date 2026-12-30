//! Tactile 3D hardware-depth **UI chrome ONLY** (`DESIGN.md` §4, `RULE-08`).
//!
//! Applies subtle lit top bevels, recessed wells, and `1.5px` keycap press travel strictly
//! to buttons, segmented toggles, slider tracks/knobs, and panels — NEVER to the 2D board.
//! Zero blur over live board canvas areas. Dense move tables stay flat and calm.

use iced::widget::{button, container, row, text};
use iced::{Alignment, Border, Element, Shadow, Vector};

use crate::theme::{CHROME_PRESS_TRAVEL_PX, MIN_TOUCH_TARGET_PX, ParlorPalette, RADIUS_MD, RADIUS_SM};

/// `WCAG 2.5.7` slider model paired with single-tap `−` / `+` stepper buttons and keyboard steps.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SteppedSliderModel {
    /// Current numeric value.
    pub value: i32,
    /// Minimum inclusive bound.
    pub min: i32,
    /// Maximum inclusive bound.
    pub max: i32,
    /// Small step (`−`/`+` button & Left/Right arrow).
    pub step: i32,
    /// Large step (`PageDown`/`PageUp`).
    pub page_step: i32,
}

impl SteppedSliderModel {
    /// Increments by one small step (clamped to `max`).
    pub fn increment(&mut self) {
        self.value = self.value.saturating_add(self.step).clamp(self.min, self.max);
    }

    /// Decrements by one small step (clamped to `min`).
    pub fn decrement(&mut self) {
        self.value = self.value.saturating_sub(self.step).clamp(self.min, self.max);
    }

    /// Applies a keyboard page jump (clamped to `[min, max]`).
    pub fn page_delta(&mut self, forward: bool) {
        let next = if forward {
            self.value.saturating_add(self.page_step)
        } else {
            self.value.saturating_sub(self.page_step)
        };
        self.value = next.clamp(self.min, self.max);
    }
}

/// Tactile raised chrome button style (pressed state drops depth subtly with zero blur on board).
#[must_use]
pub fn tactile_button_style(pal: ParlorPalette, primary: bool) -> impl Fn(&iced::Theme, button::Status) -> button::Style {
    move |_theme, status| {
        let (bg, fg, border_color, offset_y) = match (primary, status) {
            (true, button::Status::Pressed) => (pal.accent_primary, pal.fg_on_accent, pal.accent_primary, CHROME_PRESS_TRAVEL_PX),
            (true, button::Status::Hovered) => (pal.accent_hover, pal.fg_on_accent, pal.focus_ring, 0.0),
            (true, _) => (pal.accent_primary, pal.fg_on_accent, pal.accent_primary, 0.0),
            (false, button::Status::Pressed) => (pal.bg_recessed, pal.fg_primary, pal.border_control, CHROME_PRESS_TRAVEL_PX),
            (false, button::Status::Hovered) => (pal.bg_surface_raised, pal.fg_primary, pal.focus_ring, 0.0),
            (false, _) => (pal.bg_surface_raised, pal.fg_primary, pal.border_control, 0.0),
        };
        button::Style {
            background: Some(bg.into()),
            text_color: fg,
            border: Border {
                color: border_color,
                width: 1.0,
                radius: RADIUS_SM.into(),
            },
            shadow: Shadow {
                color: iced::Color::from_rgba(0.0, 0.0, 0.0, if offset_y > 0.0 { 0.10 } else { 0.28 }),
                offset: Vector::new(0.0, 2.0 - offset_y),
                blur_radius: 0.0,
            },
            ..button::Style::default()
        }
    }
}

/// Raised card panel style strictly for outer UI chrome.
#[must_use]
pub fn raised_panel_style(pal: ParlorPalette) -> impl Fn(&iced::Theme) -> container::Style {
    move |_theme| container::Style {
        background: Some(pal.bg_surface.into()),
        text_color: Some(pal.fg_primary),
        border: Border {
            color: pal.border_subtle,
            width: 1.0,
            radius: RADIUS_MD.into(),
        },
        shadow: Shadow {
            color: iced::Color::from_rgba(0.0, 0.0, 0.0, 0.24),
            offset: Vector::new(0.0, 2.0),
            blur_radius: 0.0,
        },
        ..container::Style::default()
    }
}

/// Recessed well style for slider tracks, toggle troughs, and coordinate inputs.
#[must_use]
pub fn recessed_well_style(pal: ParlorPalette) -> impl Fn(&iced::Theme) -> container::Style {
    move |_theme| container::Style {
        background: Some(pal.bg_recessed.into()),
        text_color: Some(pal.fg_primary),
        border: Border {
            color: pal.border_control,
            width: 1.0,
            radius: RADIUS_SM.into(),
        },
        ..container::Style::default()
    }
}

/// Builds a compact `WCAG 2.5.7` single-tap stepper control row (`−` | readout | `+`).
pub fn stepper_row<'a, M: Clone + 'a>(
    label: &'a str,
    model: SteppedSliderModel,
    pal: ParlorPalette,
    on_dec: M,
    on_inc: M,
) -> Element<'a, M> {
    let dec_btn = button(text("−").size(18))
        .width(MIN_TOUCH_TARGET_PX)
        .height(MIN_TOUCH_TARGET_PX)
        .style(tactile_button_style(pal, false))
        .on_press(on_dec);
    let inc_btn = button(text("+").size(18))
        .width(MIN_TOUCH_TARGET_PX)
        .height(MIN_TOUCH_TARGET_PX)
        .style(tactile_button_style(pal, false))
        .on_press(on_inc);
    let readout = container(text(format!("{label}: {}", model.value)).size(14))
        .padding([8, 12])
        .style(recessed_well_style(pal));
    row![dec_btn, readout, inc_btn]
        .spacing(8)
        .align_y(Alignment::Center)
        .into()
}
