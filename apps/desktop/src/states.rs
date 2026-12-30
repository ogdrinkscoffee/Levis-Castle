//! Canonical UI state views & zero-CLS skeleton descriptors for `apps/desktop`.
//!
//! Covers all 6 required states (`DESIGN.md` §6, `docs/RESPONSIVE_LAYOUT.md` §1.6):
//! - Empty (first-run / no active game yet — zero fake live rows)
//! - Loading (geometry-matched skeleton sharing exact track heights with live views)
//! - Error (safe [`chess_core::AppError`] message + `trace_id` + Retry action; zero raw paths/stacks)
//! - Offline / Local-Only (explicit offline badge — zero cloud sync implied)
//! - Degraded / Model-Locked (Maia-3 `manifest.json` locked; Stockfish/Pass & Play remain usable)
//! - Corrupt-DB Quarantine Recovery (guided reset/restore notice without silent wipe)

use iced::widget::{button, column, container, row, text};
use iced::{Alignment, Border, Element, Length};

use chess_core::AppError;

use crate::chrome::{raised_panel_style, recessed_well_style, tactile_button_style};
use crate::theme::{MIN_TOUCH_TARGET_PX, ParlorPalette, RADIUS_SM};

/// Active high-level shell presentation state for primary workspace panels.
#[derive(Debug, Clone)]
pub enum WorkspaceUiState {
    /// Normal parlor shell ready for `M4` live feature wiring.
    Ready,
    /// First-run / empty collection view with zero fabricated games or stats.
    Empty {
        /// Short plain-language heading.
        title: &'static str,
        /// Guidance explaining what appears here after `M4` live play.
        detail: &'static str,
    },
    /// Geometry-matched skeleton placeholder (`CLS = 0.00` against live panel tracks).
    Loading {
        /// Label read by assistive technologies.
        label: &'static str,
        /// Number of skeleton rows matching target list height.
        rows: u8,
        /// Fixed row height (px) matched to live list rows.
        row_height_px: f32,
    },
    /// Safe user-facing failure panel mapped from [`AppError`].
    Error {
        /// Typed domain error carrying redacted internal cause & correlation ID.
        error: AppError,
    },
    /// Explicitly offline/local-only banner state (no cloud sync configured).
    OfflineLocalOnly,
    /// Degraded engine state when `maia3_5m.onnx` remains fail-closed in `manifest.json`.
    ModelLocked {
        /// Plain explanation of why neural mode is paused.
        reason: &'static str,
    },
    /// Quarantine recovery state shown when SQLite `quick_check` moved a corrupt DB aside.
    QuarantineRecovery {
        /// Safe summary without exposing raw host filesystem paths.
        summary: &'static str,
    },
}

/// Geometry spec ensuring skeleton blocks share identical dimensions with live content.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SkeletonSlot {
    /// Target height matching the live widget height (px).
    pub height_px: f32,
    /// Width fraction relative to parent container (`0.0..=1.0`).
    pub width_ratio: f32,
}

/// Standard move-row skeleton geometry matched to the `M4` move list row (`32px`).
pub const MOVE_ROW_SKELETON: SkeletonSlot = SkeletonSlot {
    height_px: 32.0,
    width_ratio: 1.0,
};

/// Standard board-slot skeleton geometry matching the clamped square board edge.
#[must_use]
pub const fn board_skeleton_slot(board_side_px: f32) -> SkeletonSlot {
    SkeletonSlot {
        height_px: board_side_px,
        width_ratio: 1.0,
    }
}

/// Renders a quiet, zero-CLS placeholder bar (static under reduced motion / Low Battery).
pub fn skeleton_bar<'a, M: 'a>(height_px: f32, pal: ParlorPalette) -> Element<'a, M> {
    container(text("").size(12))
        .width(Length::Fill)
        .height(Length::Fixed(height_px.max(12.0)))
        .style(move |_theme| container::Style {
            background: Some(pal.bg_recessed.into()),
            border: Border {
                color: pal.border_subtle,
                width: 1.0,
                radius: RADIUS_SM.into(),
            },
            ..container::Style::default()
        })
        .into()
}

/// Renders the active [`WorkspaceUiState`] banner/card inside outer chrome.
pub fn render_state_panel<'a, M: Clone + 'a>(
    state: &'a WorkspaceUiState,
    pal: ParlorPalette,
    static_motion: bool,
    on_retry: M,
    on_dismiss: M,
) -> Option<Element<'a, M>> {
    match state {
        WorkspaceUiState::Ready => None,
        WorkspaceUiState::Empty { title, detail } => Some(
            container(
                column![
                    text(*title).size(16).color(pal.fg_primary),
                    text(*detail).size(13).color(pal.fg_secondary),
                ]
                .spacing(6),
            )
            .width(Length::Fill)
            .padding(14)
            .style(raised_panel_style(pal))
            .into(),
        ),
        WorkspaceUiState::Loading {
            label,
            rows,
            row_height_px,
        } => {
            let mode_note = if static_motion {
                "Static placeholder (reduced motion active)"
            } else {
                "Loading layout-matched view"
            };
            let mut col = column![
                text(*label).size(14).color(pal.fg_primary),
                text(mode_note).size(12).color(pal.fg_secondary),
            ]
            .spacing(8);
            let clamped = (*rows).clamp(1, 8);
            for _ in 0..clamped {
                col = col.push(skeleton_bar(*row_height_px, pal));
            }
            Some(
                container(col)
                    .width(Length::Fill)
                    .padding(14)
                    .style(raised_panel_style(pal))
                    .into(),
            )
        }
        WorkspaceUiState::Error { error } => Some(
            container(
                column![
                    text("Action could not be completed")
                        .size(16)
                        .color(pal.status_danger_fg),
                    text(error.user_message.clone())
                        .size(13)
                        .color(pal.fg_primary),
                    text(format!("Code: {}  |  Ref: {}", error.code, error.trace_id))
                        .size(12)
                        .color(pal.fg_secondary),
                    row![
                        button(text("Retry").size(13))
                            .height(MIN_TOUCH_TARGET_PX)
                            .style(tactile_button_style(pal, true))
                            .on_press(on_retry),
                        button(text("Dismiss").size(13))
                            .height(MIN_TOUCH_TARGET_PX)
                            .style(tactile_button_style(pal, false))
                            .on_press(on_dismiss),
                    ]
                    .spacing(8)
                    .align_y(Alignment::Center),
                ]
                .spacing(8),
            )
            .width(Length::Fill)
            .padding(14)
            .style(recessed_well_style(pal))
            .into(),
        ),
        WorkspaceUiState::OfflineLocalOnly => Some(
            container(
                row![
                    text("Local-only mode").size(13).color(pal.status_info_fg),
                    text("Games, settings, and reviews stay on this device. Zero cloud sync.")
                        .size(12)
                        .color(pal.fg_secondary),
                    button(text("Hide").size(12))
                        .style(tactile_button_style(pal, false))
                        .on_press(on_dismiss),
                ]
                .spacing(10)
                .align_y(Alignment::Center),
            )
            .width(Length::Fill)
            .padding([8, 12])
            .style(recessed_well_style(pal))
            .into(),
        ),
        WorkspaceUiState::ModelLocked { reason } => Some(
            container(
                column![
                    text("Maia-3 weights locked (fail-closed)")
                        .size(14)
                        .color(pal.status_warn_fg),
                    text(*reason).size(12).color(pal.fg_secondary),
                    button(text("Acknowledge").size(12))
                        .height(MIN_TOUCH_TARGET_PX)
                        .style(tactile_button_style(pal, false))
                        .on_press(on_dismiss),
                ]
                .spacing(6),
            )
            .width(Length::Fill)
            .padding(12)
            .style(recessed_well_style(pal))
            .into(),
        ),
        WorkspaceUiState::QuarantineRecovery { summary } => Some(
            container(
                column![
                    text("Database quarantined for safety")
                        .size(15)
                        .color(pal.status_warn_fg),
                    text(*summary).size(12).color(pal.fg_primary),
                    row![
                        button(text("Re-check backup").size(12))
                            .height(MIN_TOUCH_TARGET_PX)
                            .style(tactile_button_style(pal, true))
                            .on_press(on_retry),
                        button(text("Close notice").size(12))
                            .height(MIN_TOUCH_TARGET_PX)
                            .style(tactile_button_style(pal, false))
                            .on_press(on_dismiss),
                    ]
                    .spacing(8),
                ]
                .spacing(8),
            )
            .width(Length::Fill)
            .padding(14)
            .style(raised_panel_style(pal))
            .into(),
        ),
    }
}
