//! Reusable `M4a` desktop UI components (`Merged Engine Picker`, `Strictly 2D Board`,
//! capture trays, 2D pawn promotion picker, Command Palette, Wipe & Quarantine modals).
//!
//! Strict visual invariants:
//! - Strictly 2D board and crescent-finial SVG pieces (zero 3D board transforms or tilt).
//! - Tactile 3D depth applied ONLY to UI chrome (`chrome.rs`), never board squares.
//! - Zero `.unwrap()`, `.expect()`, `panic!()`, or `unsafe`.

use chess_core::{
    Color as ChessColor, EngineKind, GameOutcome, MAIA3_ELO_MAX, MAIA3_ELO_MIN, PARLOR_BOTS,
    STOCKFISH_ELO_MAX, STOCKFISH_ELO_MIN, elo_presets, format_engine_badge,
};
use engine_host::storage::WIPE_CONFIRMATION_PHRASE;
use iced::widget::{
    button, checkbox, column, container, row, scrollable, slider, stack, svg, text, text_input,
};
use iced::{Alignment, Border, Color, Element, Length};
use shakmaty::{Board, Piece, Position, Role, Square};

use crate::app_state::{Message, ParlorApp, PickerTab, PlayerSideChoice, TimePreset};
use crate::board::{
    BoardViewState, compute_captured_trays, describe_board_square, legal_targets_from,
    piece_svg_path, visual_cell_to_square,
};
use crate::chrome::{
    SteppedSliderModel, raised_panel_style, recessed_well_style, stepper_row, tactile_button_style,
};
use crate::layout::ShellRoute;
use crate::legal_texts::EU_AI_ACT_DISCLOSURE;
use crate::motion::{ChoreographyEffect, KingCueState};
use crate::theme::{MIN_TOUCH_TARGET_PX, ParlorPalette, RADIUS_MD, RADIUS_SM};

/// Renders the complete Merged Engine Picker (`Bot Roster | Custom Elo`) with `250–3190 + Max`
/// unified rating bar, `WCAG 2.5.7` steppers, `Human-like (Maia-3)` switch, dynamic non-dead presets,
/// engine-only badges, color selector, time controls, and EU AI Act Art. 50 disclosure.
pub fn view_engine_picker<'a>(app: &'a ParlorApp, pal: ParlorPalette) -> Element<'a, Message> {
    let tab_bar = row![
        button(text("Custom Elo").size(13))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, app.picker_tab == PickerTab::CustomElo))
            .on_press(Message::SelectPickerTab(PickerTab::CustomElo)),
        button(text("Bot Roster (12)").size(13))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, app.picker_tab == PickerTab::BotRoster))
            .on_press(Message::SelectPickerTab(PickerTab::BotRoster)),
    ]
    .spacing(8)
    .align_y(Alignment::Center);

    let mode_panel: Element<'a, Message> = match app.picker_tab {
        PickerTab::CustomElo => view_custom_elo_panel(app, pal),
        PickerTab::BotRoster => view_bot_roster_panel(app, pal),
    };

    let side_bar = row![
        text("Play as").size(13).color(pal.fg_secondary),
        side_btn("White", PlayerSideChoice::White, app.player_side_choice, pal),
        side_btn("Black", PlayerSideChoice::Black, app.player_side_choice, pal),
        side_btn("Random", PlayerSideChoice::Random, app.player_side_choice, pal),
    ]
    .spacing(6)
    .align_y(Alignment::Center);

    let mut time_row = row![].spacing(6).align_y(Alignment::Center);
    for tp in TimePreset::ALL {
        time_row = time_row.push(
            button(text(tp.label()).size(12))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, app.time_preset == tp))
                .on_press(Message::SelectTimePreset(tp)),
        );
    }

    let mut time_section = column![
        text("Time control").size(12).color(pal.fg_secondary),
        scrollable(time_row).direction(scrollable::Direction::Horizontal(
            scrollable::Scrollbar::default(),
        )),
    ]
    .spacing(6);

    if app.time_preset == TimePreset::Custom {
        time_section = time_section.push(
            row![
                text("Minutes").size(12).color(pal.fg_secondary),
                text_input("5", &app.custom_minutes_input)
                    .on_input(Message::CustomMinutesChanged)
                    .width(Length::Fixed(64.0))
                    .padding(8),
                text("Increment (s)").size(12).color(pal.fg_secondary),
                text_input("0", &app.custom_increment_input)
                    .on_input(Message::CustomIncrementChanged)
                    .width(Length::Fixed(64.0))
                    .padding(8),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
        );
    }

    let selected_cta = match app.picker_tab {
        PickerTab::BotRoster => {
            let b = &PARLOR_BOTS[app.selected_bot_index.min(PARLOR_BOTS.len() - 1)];
            format!("Play vs {} ({})", b.name, b.elo)
        }
        PickerTab::CustomElo => {
            let engine = if app.human_like_maia3 {
                EngineKind::Maia3
            } else {
                EngineKind::Stockfish19
            };
            let badge = format_engine_badge(engine);
            if app.custom_max_strength && !app.human_like_maia3 {
                format!("Play vs {} (Max)", badge.label)
            } else {
                format!("Play vs {} ({})", badge.label, app.custom_elo_slider)
            }
        }
    };

    let ctas = row![
        button(text(selected_cta).size(14))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, true))
            .on_press(Message::StartEngineMatch),
        button(text("Pass & Play (2P)").size(13))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::StartPassAndPlayMatch),
    ]
    .spacing(8)
    .align_y(Alignment::Center);

    let ai_notice = container(
        text(EU_AI_ACT_DISCLOSURE)
            .size(12)
            .color(pal.fg_secondary),
    )
    .width(Length::Fill)
    .padding([6, 10])
    .style(recessed_well_style(pal));

    container(
        column![
            text("Match Setup").size(16).color(pal.fg_primary),
            tab_bar,
            mode_panel,
            side_bar,
            time_section,
            ctas,
            ai_notice,
        ]
        .spacing(10),
    )
    .width(Length::Fill)
    .padding(12)
    .style(raised_panel_style(pal))
    .into()
}

fn side_btn<'a>(
    label: &'a str,
    choice: PlayerSideChoice,
    active: PlayerSideChoice,
    pal: ParlorPalette,
) -> Element<'a, Message> {
    button(text(label).size(12))
        .height(MIN_TOUCH_TARGET_PX)
        .style(tactile_button_style(pal, choice == active))
        .on_press(Message::SelectPlayerSide(choice))
        .into()
}

fn view_custom_elo_panel<'a>(app: &'a ParlorApp, pal: ParlorPalette) -> Element<'a, Message> {
    let active_engine = if app.human_like_maia3 {
        EngineKind::Maia3
    } else {
        EngineKind::Stockfish19
    };
    let badge = format_engine_badge(active_engine);

    let maia_toggle = button(
        text(if app.human_like_maia3 {
            "Human-like (Maia-3): ON"
        } else {
            "Human-like (Maia-3): OFF"
        })
        .size(13),
    )
    .height(MIN_TOUCH_TARGET_PX)
    .style(tactile_button_style(pal, app.human_like_maia3))
    .on_press(Message::ToggleHumanLikeMaia3);

    let (min_elo, max_elo) = if app.human_like_maia3 {
        (MAIA3_ELO_MIN, MAIA3_ELO_MAX)
    } else {
        (STOCKFISH_ELO_MIN, STOCKFISH_ELO_MAX)
    };

    let stepper = stepper_row(
        if app.custom_max_strength && !app.human_like_maia3 {
            "Strength (Max)"
        } else {
            "Target Elo"
        },
        SteppedSliderModel {
            value: i32::from(app.custom_elo_slider),
            min: i32::from(min_elo),
            max: i32::from(max_elo),
            step: 50,
            page_step: 200,
        },
        pal,
        Message::StepRatingDec,
        Message::StepRatingInc,
    );

    let elo_slider = slider(
        i32::from(min_elo)..=i32::from(max_elo),
        i32::from(app.custom_elo_slider),
        |v| Message::EloSliderChanged(v.clamp(0, i32::from(u16::MAX)) as u16),
    )
    .step(10);

    let mut presets_row = row![].spacing(6).align_y(Alignment::Center);
    for preset in elo_presets(app.human_like_maia3) {
        let is_selected = !app.custom_max_strength && app.custom_elo_slider == *preset;
        presets_row = presets_row.push(
            button(text(format!("{preset}")).size(12))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, is_selected))
                .on_press(Message::SelectEloPreset(*preset)),
        );
    }
    if !app.human_like_maia3 {
        presets_row = presets_row.push(
            button(text("Max").size(12))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, app.custom_max_strength))
                .on_press(Message::SelectMaxStrength),
        );
    }

    let badge_pill = container(text(badge.label).size(12).color(pal.accent_primary))
        .padding([4, 8])
        .style(recessed_well_style(pal));

    let mut col = column![
        row![maia_toggle, badge_pill]
            .spacing(10)
            .align_y(Alignment::Center),
        stepper,
        elo_slider,
        scrollable(presets_row).direction(scrollable::Direction::Horizontal(
            scrollable::Scrollbar::default(),
        )),
    ]
    .spacing(8);

    // Clean Pack Manager link without `.onnx` upload clutter inside the picker (`ACT-066`).
    if app.human_like_maia3 && !app.engine.is_maia3_ready() {
        col = col.push(
            container(
                row![
                    text("Maia-3 weights are locked in Settings -> Pack Manager (no silent fallback).")
                        .size(12)
                        .color(pal.status_warn_fg),
                    button(text("Open Pack Manager").size(12))
                        .height(MIN_TOUCH_TARGET_PX)
                        .style(tactile_button_style(pal, false))
                        .on_press(Message::Navigate(ShellRoute::Settings)),
                ]
                .spacing(8)
                .align_y(Alignment::Center),
            )
            .width(Length::Fill)
            .padding(8)
            .style(recessed_well_style(pal)),
        );
    }
    col.into()
}

fn view_bot_roster_panel<'a>(app: &'a ParlorApp, pal: ParlorPalette) -> Element<'a, Message> {
    let mut list = column![].spacing(6);
    for (idx, bot) in PARLOR_BOTS.iter().enumerate() {
        let selected = idx == app.selected_bot_index;
        let engine_badge = format_engine_badge(bot.engine);
        let title = format!("{} — {} Elo ({})", bot.name, bot.elo, engine_badge.label);
        list = list.push(
            button(
                column![
                    text(title).size(13),
                    text(bot.style_note).size(11).color(pal.fg_secondary),
                ]
                .spacing(2),
            )
            .width(Length::Fill)
            .padding([8, 10])
            .style(tactile_button_style(pal, selected))
            .on_press(Message::SelectBot(idx)),
        );
    }
    scrollable(list).height(Length::Fixed(240.0)).into()
}

/// Strictly flat 2D chessboard widget rendering SVG crescent-finial pieces, legal targets,
/// premove highlights, checked/checkmated King cues, capture trays, and 2D promotion overlay.
pub fn view_board_2d<'a, M: Clone + 'a>(
    board: &Board,
    position_for_legals: Option<&shakmaty::Chess>,
    view_state: &BoardViewState,
    outcome: Option<GameOutcome>,
    king_cue: KingCueState,
    pal: ParlorPalette,
    sq_size: f32,
    on_square: fn(Square) -> M,
    on_promote: fn(Role) -> M,
    on_cancel_promote: M,
) -> Element<'a, M> {
    let selected_legals: Vec<Square> = match (position_for_legals, view_state.selected) {
        (Some(pos), Some(from)) => legal_targets_from(pos, from),
        _ => Vec::new(),
    };

    let checked_king_sq: Option<Square> = position_for_legals.and_then(|pos| {
        if king_cue.in_check || king_cue.checkmated {
            board.king_of(pos.turn())
        } else {
            None
        }
    });

    let mut board_rows = column![].spacing(0);
    for row_idx in 0..8 {
        let mut rank_row = row![].spacing(0);
        for col_idx in 0..8 {
            let Some(square) = visual_cell_to_square(row_idx, col_idx, view_state.flipped) else {
                continue;
            };
            let is_light = square.is_light();
            let is_selected = view_state.selected == Some(square);
            let is_legal = selected_legals.contains(&square);
            let is_last_move = view_state
                .last_move
                .is_some_and(|(from, to)| from == square || to == square);
            let is_premove = view_state
                .premove_highlight
                .is_some_and(|(from, to)| from == square || to == square);
            let is_king_cue = checked_king_sq == Some(square);

            let base_color = if is_king_cue {
                pal.status_danger_fg
            } else if is_selected {
                pal.accent_primary
            } else if is_premove {
                pal.status_info_fg
            } else if is_last_move {
                pal.accent_hover
            } else if is_light {
                pal.board_light
            } else {
                pal.board_dark
            };

            let piece_opt = board.piece_at(square);
            let cell_content: Element<'a, M> = match piece_opt {
                Some(piece) => {
                    let is_defeated_king = king_cue.active_effect()
                        == Some(ChoreographyEffect::DefeatedKingTilt)
                        && is_king_cue
                        && matches!(outcome, Some(GameOutcome::Checkmate { .. }));
                    let size_factor = if is_defeated_king { 0.80 } else { 0.88 };
                    let svg_widget =
                        svg(svg::Handle::from_path(piece_svg_path(piece.color, piece.role)))
                            .width(Length::Fixed(sq_size * size_factor))
                            .height(Length::Fixed(sq_size * size_factor));
                    container(svg_widget)
                        .width(Length::Fixed(sq_size))
                        .height(Length::Fixed(sq_size))
                        .align_x(Alignment::Center)
                        .align_y(Alignment::Center)
                        .into()
                }
                None if is_legal => container(
                    container(text("").size(4))
                        .width(Length::Fixed((sq_size * 0.26).max(8.0)))
                        .height(Length::Fixed((sq_size * 0.26).max(8.0)))
                        .style(move |_theme| container::Style {
                            background: Some(Color::from_rgba(0.10, 0.08, 0.06, 0.45).into()),
                            border: Border {
                                color: pal.accent_primary,
                                width: 1.5,
                                radius: 999.0.into(),
                            },
                            ..container::Style::default()
                        }),
                )
                .width(Length::Fixed(sq_size))
                .height(Length::Fixed(sq_size))
                .align_x(Alignment::Center)
                .align_y(Alignment::Center)
                .into(),
                None => container(text("").size(10))
                    .width(Length::Fixed(sq_size))
                    .height(Length::Fixed(sq_size))
                    .into(),
            };

            let border_width = if is_selected || (is_legal && piece_opt.is_some()) {
                2.0
            } else {
                0.0
            };
            let border_color = if is_selected {
                pal.focus_ring
            } else if is_legal && piece_opt.is_some() {
                pal.accent_primary
            } else {
                base_color
            };

            let square_btn = button(cell_content)
                .padding(0)
                .width(Length::Fixed(sq_size))
                .height(Length::Fixed(sq_size))
                .style(move |_theme, _status| button::Style {
                    background: Some(base_color.into()),
                    border: Border {
                        color: border_color,
                        width: border_width,
                        radius: 0.0.into(),
                    },
                    ..button::Style::default()
                })
                .on_press(on_square(square));

            rank_row = rank_row.push(square_btn);
        }
        board_rows = board_rows.push(rank_row);
    }

    // Oiled walnut outer frame with four flat brushed-brass corner inlay pins.
    let pin = || {
        container(text("").size(4))
            .width(Length::Fixed(6.0))
            .height(Length::Fixed(6.0))
            .style(move |_theme| container::Style {
                background: Some(pal.board_brass_pin.into()),
                border: Border {
                    color: pal.board_frame,
                    width: 1.0,
                    radius: 3.0.into(),
                },
                ..container::Style::default()
            })
    };

    let top_pins = row![pin(), container(text("")).width(Length::Fill), pin()]
        .width(Length::Fill)
        .padding([3, 3]);
    let bot_pins = row![pin(), container(text("")).width(Length::Fill), pin()]
        .width(Length::Fill)
        .padding([3, 3]);

    let board_frame = container(board_rows)
        .padding(10)
        .style(move |_theme| container::Style {
            background: Some(pal.board_frame.into()),
            border: Border {
                color: pal.border_subtle,
                width: 1.0,
                radius: RADIUS_MD.into(),
            },
            ..container::Style::default()
        });

    let mut layers = vec![
        board_frame.into(),
        column![top_pins, container(text("")).height(Length::Fill), bot_pins]
            .width(Length::Fill)
            .height(Length::Fill)
            .into(),
    ];

    if let Some(promo) = view_state.pending_promotion {
        let choices = [Role::Queen, Role::Rook, Role::Bishop, Role::Knight];
        let mut promo_btns = row![].spacing(8).align_y(Alignment::Center);
        for role in choices {
            let icon = svg(svg::Handle::from_path(piece_svg_path(promo.color, role)))
                .width(Length::Fixed(34.0))
                .height(Length::Fixed(34.0));
            promo_btns = promo_btns.push(
                button(icon)
                    .width(MIN_TOUCH_TARGET_PX)
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(on_promote(role)),
            );
        }
        promo_btns = promo_btns.push(
            button(text("Cancel").size(12))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, false))
                .on_press(on_cancel_promote),
        );
        layers.push(
            container(
                container(
                    column![
                        text("Promote pawn to").size(14).color(pal.fg_primary),
                        promo_btns,
                    ]
                    .spacing(8)
                    .align_x(Alignment::Center),
                )
                .padding(12)
                .style(raised_panel_style(pal)),
            )
            .width(Length::Fill)
            .height(Length::Fill)
            .align_x(Alignment::Center)
            .align_y(Alignment::Center)
            .into(),
        );
    }

    let board_stack = stack(layers)
        .width(Length::Fixed(sq_size * 8.0 + 20.0))
        .height(Length::Fixed(sq_size * 8.0 + 20.0));

    let (cap_white, cap_black) = compute_captured_trays(board);
    let top_tray = if view_state.flipped {
        render_capture_tray("White captured", &cap_white, pal)
    } else {
        render_capture_tray("Black captured", &cap_black, pal)
    };
    let bottom_tray = if view_state.flipped {
        render_capture_tray("Black captured", &cap_black, pal)
    } else {
        render_capture_tray("White captured", &cap_white, pal)
    };

    let selected_desc = view_state
        .selected
        .map_or_else(|| view_state.last_announcement.clone(), |sq| describe_board_square(board, sq));

    column![
        top_tray,
        board_stack,
        bottom_tray,
        text(selected_desc).size(12).color(pal.fg_secondary),
    ]
    .spacing(6)
    .align_x(Alignment::Center)
    .into()
}

fn render_capture_tray<'a, M: 'a>(
    label: &'a str,
    pieces: &[Piece],
    pal: ParlorPalette,
) -> Element<'a, M> {
    let mut r = row![text(label).size(11).color(pal.fg_secondary)]
        .spacing(4)
        .align_y(Alignment::Center);
    for p in pieces.iter().take(16) {
        r = r.push(
            svg(svg::Handle::from_path(piece_svg_path(p.color, p.role)))
                .width(Length::Fixed(18.0))
                .height(Length::Fixed(18.0)),
        );
    }
    container(r)
        .padding([4, 8])
        .style(recessed_well_style(pal))
        .into()
}

/// Command Palette overlay modal (`Ctrl+K` / `Cmd+K`, zero backdrop blur over live canvas).
pub fn view_command_palette_modal<'a>(
    app: &'a ParlorApp,
    pal: ParlorPalette,
) -> Element<'a, Message> {
    let cmds = app.filtered_palette_commands();
    let mut list = column![].spacing(6);
    for cmd in cmds {
        list = list.push(
            button(text(cmd.title()).size(13))
                .width(Length::Fill)
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, false))
                .on_press(Message::RunPaletteCommand(cmd)),
        );
    }
    let card = container(
        column![
            row![
                text("Command Palette").size(16).color(pal.fg_primary),
                button(text("Close (Esc)").size(12))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::CloseCommandPalette),
            ]
            .spacing(12)
            .align_y(Alignment::Center),
            text_input("Filter commands...", &app.command_query)
                .on_input(Message::CommandQueryChanged)
                .padding(10)
                .size(13)
                .width(Length::Fill),
            scrollable(list).height(Length::Fixed(280.0)),
        ]
        .spacing(10),
    )
    .width(Length::Fixed(480.0))
    .padding(16)
    .style(raised_panel_style(pal));

    container(card)
        .width(Length::Fill)
        .height(Length::Fill)
        .align_x(Alignment::Center)
        .align_y(Alignment::Center)
        .style(move |_theme| container::Style {
            background: Some(Color::from_rgba(0.05, 0.04, 0.03, 0.82).into()),
            ..container::Style::default()
        })
        .into()
}

/// Double-confirmation Erase All Local Data modal (`FR-012`, exact phrase required).
pub fn view_wipe_modal<'a>(app: &'a ParlorApp, pal: ParlorPalette) -> Element<'a, Message> {
    let phrase_ok =
        app.wipe_acknowledged && app.wipe_phrase_input.trim() == WIPE_CONFIRMATION_PHRASE;

    // TODO(Verify iced 0.14.0 checkbox argument order on local cargo check)
    let ack_checkbox = checkbox(
        "I understand this permanently erases all saved games, reviews, puzzles, openings, and settings.",
        app.wipe_acknowledged,
    )
    .on_toggle(Message::WipeAcknowledgeToggled)
    .size(18)
    .text_size(12);

    let confirm_btn = button(text("Erase All Local Data").size(13))
        .height(MIN_TOUCH_TARGET_PX)
        .style(tactile_button_style(pal, phrase_ok))
        .on_press_maybe(phrase_ok.then_some(Message::ExecuteWipeAllData));

    let card = container(
        column![
            text("Erase All Local Data")
                .size(18)
                .color(pal.status_danger_fg),
            text(format!(
                "Type {WIPE_CONFIRMATION_PHRASE} and check the box below to confirm."
            ))
            .size(13)
            .color(pal.fg_primary),
            ack_checkbox,
            text_input(WIPE_CONFIRMATION_PHRASE, &app.wipe_phrase_input)
                .on_input(Message::WipePhraseChanged)
                .padding(10)
                .size(13),
            row![
                confirm_btn,
                button(text("Cancel").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::CloseWipeDialog),
            ]
            .spacing(8),
        ]
        .spacing(10),
    )
    .width(Length::Fixed(460.0))
    .padding(16)
    .style(raised_panel_style(pal));

    container(card)
        .width(Length::Fill)
        .height(Length::Fill)
        .align_x(Alignment::Center)
        .align_y(Alignment::Center)
        .style(move |_theme| container::Style {
            background: Some(Color::from_rgba(0.05, 0.04, 0.03, 0.84).into()),
            ..container::Style::default()
        })
        .into()
}

/// Guided Corrupt-DB Quarantine Recovery modal (`ACT-062`, zero silent wipe).
pub fn view_quarantine_modal<'a>(pal: ParlorPalette) -> Element<'a, Message> {
    let card = container(
        column![
            text("Corrupt database moved to quarantine")
                .size(17)
                .color(pal.status_warn_fg),
            text("Levi's Castle detected a damaged local database file and preserved it safely in quarantine. Restore a verified backup or initialize a fresh database.")
                .size(13)
                .color(pal.fg_primary),
            row![
                button(text("Restore Verified Backup").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, true))
                    .on_press(Message::QuarantineRestoreBackup),
                button(text("Start Fresh Database").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::QuarantineStartFresh),
            ]
            .spacing(8),
        ]
        .spacing(12),
    )
    .width(Length::Fixed(480.0))
    .padding(18)
    .style(raised_panel_style(pal));

    container(card)
        .width(Length::Fill)
        .height(Length::Fill)
        .align_x(Alignment::Center)
        .align_y(Alignment::Center)
        .style(move |_theme| container::Style {
            background: Some(Color::from_rgba(0.05, 0.04, 0.03, 0.86).into()),
            ..container::Style::default()
        })
        .into()
}

/// Colorblind-safe move classification badge (symbol + text label + bordered dot).
pub fn move_tier_chip<'a>(tier: chess_core::MoveTier, pal: ParlorPalette) -> Element<'a, Message> {
    let dot_color = crate::theme::move_tier_color(tier);
    container(
        row![
            text(tier.symbol()).size(11).color(dot_color),
            text(tier.label()).size(11).color(pal.fg_primary),
        ]
        .spacing(4)
        .align_y(Alignment::Center),
    )
    .padding([3, 6])
    .style(move |_theme| container::Style {
        background: Some(pal.bg_recessed.into()),
        border: Border {
            color: dot_color,
            width: 1.0,
            radius: RADIUS_SM.into(),
        },
        ..container::Style::default()
    })
    .into()
}

/// Formats side-to-move clock readout label cleanly.
#[must_use]
pub fn side_name(c: ChessColor) -> &'static str {
    match c {
        ChessColor::White => "White",
        ChessColor::Black => "Black",
    }
}
