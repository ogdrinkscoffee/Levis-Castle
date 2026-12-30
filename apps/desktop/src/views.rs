//! Modular `M4a` desktop workspace screens (`Home`, `Play`, `Review`, `Puzzles`, `Openings`,
//! `Board Editor`, `History`, `Stats`, `Settings` incl. Pack Manager, Diagnostics, Legal, Wipe).
//!
//! Zero fake live rows (`RULE-03`), zero `.unwrap()`, `.expect()`, `panic!()`, or `unsafe`.

use chess_core::{GameOutcome, parse_fen_strict, win_probability_from_cp};
use engine_host::storage::SyncRepository;
use iced::widget::{button, column, container, row, scrollable, svg, text, text_input};
use iced::{Alignment, Border, Element, Length};
use shakmaty::san::SanPlus;
use shakmaty::{Chess, Color, Piece, Position, Role};

use crate::app_state::{LegalDocTab, Message, ParlorApp, StudioMode, format_clock_ms};
use crate::board::{BoardViewState, piece_svg_path};
use crate::chrome::{raised_panel_style, recessed_well_style, tactile_button_style};
use crate::components::{move_tier_chip, side_name, view_board_2d, view_engine_picker};
use crate::layout::{LayoutSnapshot, ShellRoute};
use crate::legal_texts::{
    EU_AI_ACT_DISCLOSURE, LICENSE_SUMMARY, PRIVACY_POLICY_TEXT, SOURCE_REPO_URL,
    TERMS_OF_SERVICE_TEXT, THIRD_PARTY_NOTICES_SUMMARY,
};
use crate::motion::KingCueState;
use crate::theme::{MIN_TOUCH_TARGET_PX, ParlorPalette, ParlorTheme, RADIUS_SM};

/// Primary Home Dashboard (`ACT-064`, SQLite Resume card + live stats + 2D preview).
pub fn view_home<'a>(
    app: &'a ParlorApp,
    pal: ParlorPalette,
    board_side: f32,
) -> Element<'a, Message> {
    let sq_size = (board_side * 0.62 / 8.0).floor().clamp(24.0, 48.0);
    let preview_pos = app.session.displayed_position();
    let preview_board = view_board_2d(
        preview_pos.board(),
        Some(&preview_pos),
        &app.board_view,
        Some(app.session.state.outcome()),
        app.king_cue(),
        pal,
        sq_size,
        Message::TapSquare,
        Message::ChoosePromotion,
        Message::CancelPromotion,
    );

    let resume_card: Element<'a, Message> = match &app.resume_candidate {
        Some(rec) => container(
            column![
                text("Resume Active Game").size(16).color(pal.fg_primary),
                text(format!("{} vs {} ({})", rec.white_label, rec.black_label, rec.time_control))
                    .size(13)
                    .color(pal.fg_secondary),
                button(text("Resume Match").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, true))
                    .on_press(Message::ResumeOngoingGame),
            ]
            .spacing(8),
        )
        .width(Length::Fill)
        .padding(14)
        .style(raised_panel_style(pal))
        .into(),
        None => container(
            column![
                text("No unfinished local games").size(15).color(pal.fg_primary),
                text("Start a game against Maia-3, Stockfish 19, a Parlor Bot, or Pass & Play.")
                    .size(13)
                    .color(pal.fg_secondary),
                button(text("Open Match Setup").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, true))
                    .on_press(Message::Navigate(ShellRoute::Play)),
            ]
            .spacing(8),
        )
        .width(Length::Fill)
        .padding(14)
        .style(raised_panel_style(pal))
        .into(),
    };

    let quick_tiles = row![
        quick_tile("Play vs AI", "Maia-3 & Stockfish 19", ShellRoute::Play, pal),
        quick_tile("Game Review", "9-tier accuracy analysis", ShellRoute::Review, pal),
        quick_tile("Board Editor", "Strict FEN setup", ShellRoute::Editor, pal),
        quick_tile("PGN History", "Import & export bundles", ShellRoute::History, pal),
    ]
    .spacing(8);

    let stats_strip = container(
        row![
            stat_pill("Saved games", format!("{}", app.stats.total_games), pal),
            stat_pill("White wins", format!("{}", app.stats.white_wins), pal),
            stat_pill("Black wins", format!("{}", app.stats.black_wins), pal),
            stat_pill("Draws", format!("{}", app.stats.draws), pal),
            stat_pill("Puzzle Elo", format!("{:.0}", app.stats.puzzle_rating), pal),
            stat_pill("Streak", format!("{}d", app.stats.current_streak), pal),
        ]
        .spacing(8),
    )
    .width(Length::Fill)
    .padding(10)
    .style(recessed_well_style(pal));

    container(
        scrollable(
            column![
                text("Levi's Castle Parlor").size(20).color(pal.fg_primary),
                resume_card,
                quick_tiles,
                stats_strip,
                preview_board,
            ]
            .spacing(12)
            .align_x(Alignment::Center),
        )
        .height(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .padding(14)
    .style(raised_panel_style(pal))
    .into()
}

fn quick_tile<'a>(
    title: &'a str,
    subtitle: &'a str,
    route: ShellRoute,
    pal: ParlorPalette,
) -> Element<'a, Message> {
    button(
        column![
            text(title).size(13).color(pal.fg_primary),
            text(subtitle).size(11).color(pal.fg_secondary),
        ]
        .spacing(3),
    )
    .width(Length::Fill)
    .padding(10)
    .style(tactile_button_style(pal, false))
    .on_press(Message::Navigate(route))
    .into()
}

fn stat_pill<'a>(label: &'a str, value: String, pal: ParlorPalette) -> Element<'a, Message> {
    container(
        column![
            text(label).size(11).color(pal.fg_secondary),
            text(value).size(15).color(pal.fg_primary),
        ]
        .spacing(2),
    )
    .width(Length::Fill)
    .padding(8)
    .style(raised_panel_style(pal))
    .into()
}

/// Live Play Studio (`ACT-065..067`) combining strictly 2D board, clocks, premove, Zen mode,
/// and `WCAG 2.5.7` coordinate/single-tap parity.
pub fn view_play<'a>(
    app: &'a ParlorApp,
    pal: ParlorPalette,
    board_side: f32,
) -> Element<'a, Message> {
    let sq_size = (board_side / 8.0).floor().max(24.0);
    let displayed = app.session.displayed_position();
    let legals_ref = if app.session.review_ply.is_none() {
        Some(&displayed)
    } else {
        None
    };

    let board_el = view_board_2d(
        displayed.board(),
        legals_ref,
        &app.board_view,
        Some(app.session.state.outcome()),
        app.king_cue(),
        pal,
        sq_size,
        Message::TapSquare,
        Message::ChoosePromotion,
        Message::CancelPromotion,
    );

    let top_player = if app.board_view.flipped {
        format!(
            "{}  [{}]",
            app.session.white_label,
            format_clock_ms(app.session.clock.white.remaining_ms)
        )
    } else {
        format!(
            "{}  [{}]",
            app.session.black_label,
            format_clock_ms(app.session.clock.black.remaining_ms)
        )
    };
    let bottom_player = if app.board_view.flipped {
        format!(
            "{}  [{}]",
            app.session.black_label,
            format_clock_ms(app.session.clock.black.remaining_ms)
        )
    } else {
        format!(
            "{}  [{}]",
            app.session.white_label,
            format_clock_ms(app.session.clock.white.remaining_ms)
        )
    };

    let outcome_text = if let Some(ref msg) = app.session.status_override {
        msg.clone()
    } else {
        match app.session.state.outcome() {
            GameOutcome::Ongoing => format!("{} to move", side_name(app.session.state.turn())),
            GameOutcome::Checkmate { winner } => format!("Checkmate — {} wins", side_name(winner)),
            GameOutcome::Draw { reason } => format!("Draw ({reason:?})"),
        }
    };

    let mut controls = row![
        button(text("Flip").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::ToggleBoardFlip),
        button(text("Undo").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::UndoMove),
        button(text(if app.zen_mode { "Exit Zen" } else { "Zen Mode" }).size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, app.zen_mode))
            .on_press(Message::ToggleZenMode),
        button(text("Claim Draw").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::ClaimDraw),
        button(text("Resign").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::ResignGame),
    ]
    .spacing(6)
    .align_y(Alignment::Center);

    if app.session.premove.peek().is_some() {
        controls = controls.push(
            button(text("Clear Premove").size(12))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, true))
                .on_press(Message::ClearPremove),
        );
    }

    if app.session.mode == StudioMode::Engine
        && app.session.state.outcome() == GameOutcome::Ongoing
        && app.session.state.turn() != app.session.human_side
    {
        controls = controls.push(
            button(text("Request Engine Move").size(12))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, true))
                .on_press(Message::TriggerEngineReply),
        );
    }

    let coord_bar = row![
        text_input("Move (SAN e.g. Nf3, UCI e2e4, or square e2)", &app.board_view.coordinate_input)
            .on_input(Message::CoordinateInputChanged)
            .on_submit(Message::SubmitCoordinateInput)
            .padding(10)
            .size(13)
            .width(Length::Fill),
        button(text("Play Move").size(13))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, true))
            .on_press(Message::SubmitCoordinateInput),
    ]
    .spacing(8)
    .align_y(Alignment::Center);

    let mut studio = column![
        row![
            text(top_player).size(14).color(pal.fg_primary),
            text(outcome_text).size(13).color(pal.accent_primary),
        ]
        .spacing(16)
        .align_y(Alignment::Center),
    ]
    .spacing(10)
    .align_x(Alignment::Center);

    if app.session.mode == StudioMode::Engine {
        studio = studio.push(
            container(
                text(EU_AI_ACT_DISCLOSURE)
                    .size(11)
                    .color(pal.fg_secondary),
            )
            .padding([4, 8])
            .style(recessed_well_style(pal)),
        );
    }

    studio = studio
        .push(board_el)
        .push(text(bottom_player).size(14).color(pal.fg_primary))
        .push(controls)
        .push(coord_bar);

    container(scrollable(studio).height(Length::Fill))
        .width(Length::Fill)
        .height(Length::Fill)
        .padding(14)
        .style(raised_panel_style(pal))
        .into()
}

/// Docked or stacked Play Inspector (`Merged Engine Picker` + move list scrubbing).
pub fn view_play_inspector<'a>(
    app: &'a ParlorApp,
    pal: ParlorPalette,
    width_px: f32,
) -> Element<'a, Message> {
    let mut moves_col = column![].spacing(4);
    let mut pos = app.session.state.initial_position().clone();
    let moves = app.session.state.moves();
    for (idx, mv) in moves.iter().enumerate() {
        let san = SanPlus::from_move(pos.clone(), *mv).to_string();
        if let Ok(next) = pos.clone().play(*mv) {
            pos = next;
        }
        let move_num = if idx % 2 == 0 {
            format!("{}. {}", idx / 2 + 1, san)
        } else {
            format!("{}... {}", idx / 2 + 1, san)
        };
        let active = app.session.review_ply == Some(idx + 1);
        moves_col = moves_col.push(
            button(text(move_num).size(12))
                .width(Length::Fill)
                .style(tactile_button_style(pal, active))
                .on_press(Message::ScrubMove(Some(idx + 1))),
        );
    }

    let move_history_box = container(
        column![
            row![
                text("Move List").size(14).color(pal.fg_primary),
                button(text("Live Tip").size(11))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, app.session.review_ply.is_none()))
                    .on_press(Message::ScrubMove(None)),
                button(text("Review").size(11))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::Navigate(ShellRoute::Review)),
            ]
            .spacing(6)
            .align_y(Alignment::Center),
            scrollable(moves_col).height(Length::Fixed(180.0)),
        ]
        .spacing(8),
    )
    .width(Length::Fill)
    .padding(10)
    .style(raised_panel_style(pal));

    let splitter_row = row![
        text("Panel width").size(12).color(pal.fg_secondary),
        button(text("−").size(14))
            .width(MIN_TOUCH_TARGET_PX)
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::NarrowSplitter),
        button(text("+").size(14))
            .width(MIN_TOUCH_TARGET_PX)
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::WidenSplitter),
    ]
    .spacing(6)
    .align_y(Alignment::Center);

    let picker = view_engine_picker(app, pal);
    let inner = scrollable(column![picker, move_history_box, splitter_row].spacing(10));
    let panel = container(inner).padding(10).style(raised_panel_style(pal));
    if width_px > 0.0 {
        panel.width(Length::Fixed(width_px)).height(Length::Fill).into()
    } else {
        panel.width(Length::Fill).into()
    }
}

/// Stockfish 19 Game Review workspace (`Eval Bar`, 9-tier move classifications, ply scrub).
pub fn view_review<'a>(
    app: &'a ParlorApp,
    pal: ParlorPalette,
    board_side: f32,
) -> Element<'a, Message> {
    let mut pos = app.review_initial_pos.clone();
    let target_ply = app.review_ply.min(app.review_moves.len());
    for mv_row in app.review_moves.iter().take(target_ply) {
        if let Ok(uci) = mv_row.uci.parse::<shakmaty::uci::UciMove>()
            && let Ok(mv) = uci.to_move(&pos)
            && let Ok(next) = pos.clone().play(mv)
        {
            pos = next;
        }
    }

    let current_eval_cp = target_ply
        .checked_sub(1)
        .and_then(|i| app.review_moves.get(i))
        .map_or(20, |m| m.eval_white_cp);
    let white_share = win_probability_from_cp(f64::from(current_eval_cp)) as f32;
    let eval_bar_height = (board_side * 0.72).max(200.0);
    let white_h = (eval_bar_height * white_share).clamp(8.0, eval_bar_height - 8.0);
    let black_h = (eval_bar_height - white_h).max(8.0);

    let eval_bar = column![
        text(format!("{:+.2}", f64::from(current_eval_cp) / 100.0))
            .size(12)
            .color(pal.fg_primary),
        container(
            column![
                container(text("").size(4))
                    .width(Length::Fixed(20.0))
                    .height(Length::Fixed(black_h))
                    .style(move |_t| container::Style {
                        background: Some(pal.board_dark.into()),
                        ..container::Style::default()
                    }),
                container(text("").size(4))
                    .width(Length::Fixed(20.0))
                    .height(Length::Fixed(white_h))
                    .style(move |_t| container::Style {
                        background: Some(pal.board_light.into()),
                        ..container::Style::default()
                    }),
            ]
            .spacing(0),
        )
        .padding(2)
        .style(recessed_well_style(pal)),
    ]
    .spacing(6)
    .align_x(Alignment::Center);

    let board_el = view_board_2d(
        pos.board(),
        Some(&pos),
        &BoardViewState {
            flipped: app.board_view.flipped,
            ..BoardViewState::default()
        },
        None,
        KingCueState::default(),
        pal,
        (board_side * 0.72 / 8.0).floor().clamp(24.0, 56.0),
        Message::TapSquare,
        Message::ChoosePromotion,
        Message::CancelPromotion,
    );

    let mut white_acc_sum = 0.0f64;
    let mut white_cnt = 0usize;
    let mut black_acc_sum = 0.0f64;
    let mut black_cnt = 0usize;
    let mut move_rows_col = column![].spacing(6);

    for (idx, rm) in app.review_moves.iter().enumerate() {
        if idx % 2 == 0 {
            white_acc_sum += rm.classification.accuracy;
            white_cnt += 1;
        } else {
            black_acc_sum += rm.classification.accuracy;
            black_cnt += 1;
        }
        let active = app.review_ply == idx + 1;
        let label = format!(
            "{}. {}  ({:+.2})  best: {}",
            idx + 1,
            rm.san,
            f64::from(rm.eval_white_cp) / 100.0,
            if rm.engine_best_uci.is_empty() { "-" } else { &rm.engine_best_uci }
        );
        move_rows_col = move_rows_col.push(
            row![
                button(text(label).size(12))
                    .width(Length::Fill)
                    .style(tactile_button_style(pal, active))
                    .on_press(Message::ScrubReviewPly(idx + 1)),
                move_tier_chip(rm.classification.tier, pal),
            ]
            .spacing(6)
            .align_y(Alignment::Center),
        );
    }

    let white_acc = if white_cnt > 0 { white_acc_sum / white_cnt as f64 } else { 0.0 };
    let black_acc = if black_cnt > 0 { black_acc_sum / black_cnt as f64 } else { 0.0 };

    let scrub_controls = row![
        button(text("|<").size(12)).height(MIN_TOUCH_TARGET_PX).style(tactile_button_style(pal, false)).on_press(Message::ScrubReviewPly(0)),
        button(text("<").size(12)).height(MIN_TOUCH_TARGET_PX).style(tactile_button_style(pal, false)).on_press(Message::ScrubReviewPly(target_ply.saturating_sub(1))),
        button(text(">").size(12)).height(MIN_TOUCH_TARGET_PX).style(tactile_button_style(pal, false)).on_press(Message::ScrubReviewPly((target_ply + 1).min(app.review_moves.len()))),
        button(text(">|").size(12)).height(MIN_TOUCH_TARGET_PX).style(tactile_button_style(pal, false)).on_press(Message::ScrubReviewPly(app.review_moves.len())),
    ]
    .spacing(6);

    let header = row![
        button(text("Run Stockfish 19 Review").size(13))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, true))
            .on_press(Message::RunGameReview),
        button(text("Cancel").size(13))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::CancelGameReview),
        text(format!("Accuracy — White: {white_acc:.1}%  |  Black: {black_acc:.1}%"))
            .size(13)
            .color(pal.fg_primary),
    ]
    .spacing(10)
    .align_y(Alignment::Center);

    container(
        scrollable(
            column![
                text(format!("Game Review — {}", app.review_title))
                    .size(18)
                    .color(pal.fg_primary),
                header,
                text(app.review_status.as_str()).size(12).color(pal.fg_secondary),
                row![
                    eval_bar,
                    column![board_el, scrub_controls].spacing(8).align_x(Alignment::Center),
                    container(scrollable(move_rows_col).height(Length::Fixed(340.0)))
                        .width(Length::Fill)
                        .padding(10)
                        .style(recessed_well_style(pal)),
                ]
                .spacing(14)
                .align_y(Alignment::Start),
            ]
            .spacing(12),
        )
        .height(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .padding(14)
    .style(raised_panel_style(pal))
    .into()
}

/// Rated Puzzles view (Glicko-2 + Daily Streak; zero fabricated puzzles per `RULE-03`).
pub fn view_puzzles<'a>(
    app: &'a ParlorApp,
    pal: ParlorPalette,
    board_side: f32,
) -> Element<'a, Message> {
    let mut col = column![
        row![
            text("Rated Tactical Puzzles").size(18).color(pal.fg_primary),
            text(format!(
                "Glicko-2: {:.0} (RD {:.0})  |  Streak: {}d (Best {}d)",
                app.puzzle_rating.rating,
                app.puzzle_rating.rd,
                app.daily_streak.current,
                app.daily_streak.longest
            ))
            .size(13)
            .color(pal.accent_primary),
        ]
        .spacing(14)
        .align_y(Alignment::Center),
    ]
    .spacing(12);

    if let Some(puz) = app.puzzles.get(app.puzzle_index) {
        let pos = parse_fen_strict(&puz.fen).unwrap_or_else(|_| Chess::default());
        let sq = (board_side * 0.68 / 8.0).floor().clamp(24.0, 52.0);
        col = col.push(view_board_2d(
            pos.board(),
            Some(&pos),
            &BoardViewState::default(),
            None,
            KingCueState::default(),
            pal,
            sq,
            Message::TapSquare,
            Message::ChoosePromotion,
            Message::CancelPromotion,
        ));
        col = col.push(
            text(format!(
                "Puzzle #{} ({} Elo) — Themes: {} — License: {}",
                puz.id, puz.rating, puz.themes, puz.source_license
            ))
            .size(12)
            .color(pal.fg_secondary),
        );
        col = col.push(
            row![
                text_input("First move UCI (e.g. e2e4)", &app.puzzle_solution_input)
                    .on_input(Message::PuzzleSolutionInputChanged)
                    .on_submit(Message::SubmitPuzzleMove)
                    .padding(10)
                    .width(Length::Fixed(240.0)),
                button(text("Submit Move").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, true))
                    .on_press(Message::SubmitPuzzleMove),
                button(text("Hint").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::ShowPuzzleHint),
                button(text("Retry").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::RetryPuzzle),
                button(text("Next").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::NextPuzzle),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
        );
        if app.puzzle_hint_shown {
            col = col.push(
                container(text(format!("Hint solution line: {}", puz.solution_uci)).size(12).color(pal.status_info_fg))
                    .padding(8)
                    .style(recessed_well_style(pal)),
            );
        }
    } else {
        col = col.push(
            container(
                column![
                    text("No verified CC0 puzzle packs installed yet").size(15).color(pal.fg_primary),
                    text("Per RULE-03, Levi's Castle never bundles fake puzzles. Import an external CC0-1.0 Lichess puzzle JSON array below.")
                        .size(13)
                        .color(pal.fg_secondary),
                ]
                .spacing(6),
            )
            .width(Length::Fill)
            .padding(12)
            .style(recessed_well_style(pal)),
        );
    }

    col = col.push(
        container(
            column![
                text("Import Verified CC0-1.0 Puzzle JSON").size(13).color(pal.fg_primary),
                text_input(
                    "[{\"id\":\"p1\",\"fen\":\"...\",\"solution_uci\":\"e2e4\",\"rating\":1400,\"themes\":\"opening\",\"source_license\":\"CC0-1.0\"}]",
                    &app.puzzle_pack_json_input
                )
                .on_input(Message::PuzzlePackJsonChanged)
                .padding(10)
                .size(12),
                button(text("Verify & Import Puzzles").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::ImportVerifiedPuzzleJson),
            ]
            .spacing(8),
        )
        .width(Length::Fill)
        .padding(12)
        .style(recessed_well_style(pal)),
    );

    container(scrollable(col).height(Length::Fill))
        .width(Length::Fill)
        .height(Length::Fill)
        .padding(14)
        .style(raised_panel_style(pal))
        .into()
}

/// Openings Trainer view (`SM-2` spaced repetition + user PGN import, `RULE-03` empty state).
pub fn view_openings<'a>(app: &'a ParlorApp, pal: ParlorPalette) -> Element<'a, Message> {
    let mut col = column![
        text("Opening Repertoire Trainer (SM-2)").size(18).color(pal.fg_primary),
    ]
    .spacing(12);

    if app.openings.is_empty() {
        col = col.push(
            container(
                column![
                    text("No opening lines imported yet").size(15).color(pal.fg_primary),
                    text("Import any valid PGN opening line below to start SM-2 spaced repetition intervals.")
                        .size(13)
                        .color(pal.fg_secondary),
                ]
                .spacing(6),
            )
            .width(Length::Fill)
            .padding(12)
            .style(recessed_well_style(pal)),
        );
    } else {
        let mut list = column![].spacing(6);
        for (idx, line) in app.openings.iter().enumerate() {
            let active = idx == app.selected_opening_index;
            list = list.push(
                button(text(format!(
                    "{} — reps: {} | interval: {}d | ease: {:.2}",
                    line.line_id, line.repetitions, line.interval_days, line.ease_factor
                )).size(12))
                    .width(Length::Fill)
                    .style(tactile_button_style(pal, active))
                    .on_press(Message::SelectOpeningLine(idx)),
            );
        }
        col = col.push(scrollable(list).height(Length::Fixed(180.0)));
        col = col.push(
            row![
                text("Rate recall:").size(13).color(pal.fg_secondary),
                sm2_btn("0 Blackout", 0, pal),
                sm2_btn("2 Familiar", 2, pal),
                sm2_btn("3 Hard", 3, pal),
                sm2_btn("4 Good", 4, pal),
                sm2_btn("5 Perfect", 5, pal),
            ]
            .spacing(6)
            .align_y(Alignment::Center),
        );
    }

    col = col.push(
        container(
            column![
                text("Import Opening Line PGN").size(13).color(pal.fg_primary),
                text_input("[Opening \"Italian Game\"] 1. e4 e5 2. Nf3 Nc6 3. Bc4 *", &app.opening_pgn_input)
                    .on_input(Message::OpeningPgnInputChanged)
                    .padding(10)
                    .size(12),
                button(text("Import Opening PGN").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, true))
                    .on_press(Message::ImportOpeningPgn),
            ]
            .spacing(8),
        )
        .width(Length::Fill)
        .padding(12)
        .style(recessed_well_style(pal)),
    );

    container(scrollable(col).height(Length::Fill))
        .width(Length::Fill)
        .height(Length::Fill)
        .padding(14)
        .style(raised_panel_style(pal))
        .into()
}

fn sm2_btn<'a>(label: &'a str, q: u8, pal: ParlorPalette) -> Element<'a, Message> {
    button(text(label).size(12))
        .height(MIN_TOUCH_TARGET_PX)
        .style(tactile_button_style(pal, false))
        .on_press(Message::RateOpeningRecall(q))
        .into()
}

/// Interactive 2D Board Editor with strict `chess-core` FEN validation and Play/Analyze handoff.
pub fn view_editor<'a>(
    app: &'a ParlorApp,
    pal: ParlorPalette,
    board_side: f32,
) -> Element<'a, Message> {
    let sq = (board_side * 0.72 / 8.0).floor().clamp(24.0, 52.0);
    let board_el = view_board_2d(
        &app.editor_board,
        None,
        &BoardViewState::default(),
        None,
        KingCueState::default(),
        pal,
        sq,
        Message::TapEditorSquare,
        Message::ChoosePromotion,
        Message::CancelPromotion,
    );

    let white_palette = [
        Role::King,
        Role::Queen,
        Role::Rook,
        Role::Bishop,
        Role::Knight,
        Role::Pawn,
    ];
    let mut w_row = row![text("White:").size(12).color(pal.fg_secondary)]
        .spacing(4)
        .align_y(Alignment::Center);
    for r in white_palette {
        let p = Piece { color: Color::White, role: r };
        let active = app.editor_brush == Some(p);
        w_row = w_row.push(
            button(svg(svg::Handle::from_path(piece_svg_path(Color::White, r))).width(Length::Fixed(28.0)).height(Length::Fixed(28.0)))
                .width(MIN_TOUCH_TARGET_PX)
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, active))
                .on_press(Message::SelectEditorPiece(Some(p))),
        );
    }

    let mut b_row = row![text("Black:").size(12).color(pal.fg_secondary)]
        .spacing(4)
        .align_y(Alignment::Center);
    for r in white_palette {
        let p = Piece { color: Color::Black, role: r };
        let active = app.editor_brush == Some(p);
        b_row = b_row.push(
            button(svg(svg::Handle::from_path(piece_svg_path(Color::Black, r))).width(Length::Fixed(28.0)).height(Length::Fixed(28.0)))
                .width(MIN_TOUCH_TARGET_PX)
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, active))
                .on_press(Message::SelectEditorPiece(Some(p))),
        );
    }
    b_row = b_row.push(
        button(text("Eraser").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, app.editor_brush.is_none()))
            .on_press(Message::SelectEditorPiece(None)),
    );

    let fen_row = row![
        text_input("Paste FEN", &app.editor_fen_input)
            .on_input(Message::EditorFenInputChanged)
            .on_submit(Message::ApplyEditorFen)
            .padding(10)
            .size(12)
            .width(Length::Fill),
        button(text("Apply FEN").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::ApplyEditorFen),
    ]
    .spacing(8)
    .align_y(Alignment::Center);

    let action_row = row![
        button(text(format!("Turn: {}", side_name(app.editor_turn))).size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::ToggleEditorTurn),
        button(text("Startpos").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::ResetEditorStartPos),
        button(text("Clear to Kings").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::ClearEditorToKings),
        button(text("Play Position").size(13))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, true))
            .on_press(Message::PlayFromEditorPosition),
        button(text("Analyze Position").size(13))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::AnalyzeEditorPosition),
    ]
    .spacing(8);

    let validation_note = text(
        app.editor_validation_msg
            .as_deref()
            .unwrap_or("Place pieces and validate FEN with chess-core."),
    )
    .size(12)
    .color(pal.fg_secondary);

    container(
        scrollable(
            column![
                text("Board Editor & FEN Setup").size(18).color(pal.fg_primary),
                board_el,
                w_row,
                b_row,
                fen_row,
                action_row,
                validation_note,
            ]
            .spacing(10)
            .align_x(Alignment::Center),
        )
        .height(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .padding(14)
    .style(raised_panel_style(pal))
    .into()
}

/// Cursor-paginated Game History, hostile-validated PGN import, and checksummed bundle export.
pub fn view_history<'a>(app: &'a ParlorApp, pal: ParlorPalette) -> Element<'a, Message> {
    let mut games_col = column![].spacing(6);
    if app.history_games.is_empty() {
        games_col = games_col.push(
            container(
                text("No saved games yet. Finish moves in Play or import a PGN below.")
                    .size(13)
                    .color(pal.fg_secondary),
            )
            .width(Length::Fill)
            .padding(12)
            .style(recessed_well_style(pal)),
        );
    } else {
        for g in &app.history_games {
            let line = format!(
                "{} vs {}  [{}]  ({} | {})",
                g.white_label, g.black_label, g.result, g.time_control, g.termination
            );
            games_col = games_col.push(
                container(
                    row![
                        text(line).size(12).color(pal.fg_primary).width(Length::Fill),
                        button(text("Play").size(11))
                            .height(MIN_TOUCH_TARGET_PX)
                            .style(tactile_button_style(pal, false))
                            .on_press(Message::OpenGameInPlay(g.id.clone())),
                        button(text("Review").size(11))
                            .height(MIN_TOUCH_TARGET_PX)
                            .style(tactile_button_style(pal, true))
                            .on_press(Message::OpenGameInReview(g.id.clone())),
                    ]
                    .spacing(8)
                    .align_y(Alignment::Center),
                )
                .width(Length::Fill)
                .padding(8)
                .style(recessed_well_style(pal)),
            );
        }
    }

    let mut pagination_row = row![].spacing(8);
    if app.history_cursor.is_some() {
        pagination_row = pagination_row.push(
            button(text("Load Older Games (50)").size(12))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, false))
                .on_press(Message::LoadHistoryNextPage),
        );
    }

    let pgn_box = container(
        column![
            text("Import PGN (<= 5 MB, <= 1000 moves, <= 16 RAV depth)")
                .size(13)
                .color(pal.fg_primary),
            text_input("Paste PGN text here...", &app.pgn_import_buffer)
                .on_input(Message::PgnImportTextChanged)
                .padding(10)
                .size(12),
            button(text("Import PGN").size(13))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, true))
                .on_press(Message::ImportPgnText),
        ]
        .spacing(8),
    )
    .width(Length::Fill)
    .padding(12)
    .style(recessed_well_style(pal));

    let export_box = container(
        column![
            text("Export Local Bundle (games.pgn + data.json + manifest.json)")
                .size(13)
                .color(pal.fg_primary),
            row![
                text_input("Export directory", &app.export_dir_input)
                    .on_input(Message::ExportDirChanged)
                    .padding(10)
                    .size(12)
                    .width(Length::Fill),
                button(text("Export Bundle").size(13))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::ExportBundleToDir),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
        ]
        .spacing(8),
    )
    .width(Length::Fill)
    .padding(12)
    .style(recessed_well_style(pal));

    container(
        scrollable(
            column![
                text("Local Game History & PGN Archive").size(18).color(pal.fg_primary),
                scrollable(games_col).height(Length::Fixed(240.0)),
                pagination_row,
                pgn_box,
                export_box,
            ]
            .spacing(12),
        )
        .height(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .padding(14)
    .style(raised_panel_style(pal))
    .into()
}

/// Live local SQLite Stats Dashboard (`tabular-nums`, zero fake numbers).
pub fn view_stats<'a>(app: &'a ParlorApp, pal: ParlorPalette) -> Element<'a, Message> {
    let st = &app.stats;
    let mut snaps = column![].spacing(4);
    if st.recent_snapshots.is_empty() {
        snaps = snaps.push(
            text("No puzzle/game rating snapshots recorded yet.")
                .size(12)
                .color(pal.fg_secondary),
        );
    } else {
        for s in &st.recent_snapshots {
            snaps = snaps.push(
                text(format!(
                    "{} | rating {:.0} (RD {:.0}) | streak {}/{}",
                    s.metric_group, s.rating, s.rd, s.streak_current, s.streak_longest
                ))
                .size(12)
                .color(pal.fg_primary),
            );
        }
    }

    container(
        scrollable(
            column![
                text("Local Statistics (SQLite Live Queries)").size(18).color(pal.fg_primary),
                row![
                    stat_pill("Total Games", format!("{}", st.total_games), pal),
                    stat_pill("Ongoing", format!("{}", st.ongoing), pal),
                    stat_pill("White Wins", format!("{}", st.white_wins), pal),
                    stat_pill("Black Wins", format!("{}", st.black_wins), pal),
                    stat_pill("Draws", format!("{}", st.draws), pal),
                ]
                .spacing(8),
                row![
                    stat_pill("Puzzles Stored", format!("{}", st.puzzle_count), pal),
                    stat_pill("Puzzle Attempts", format!("{}", st.puzzle_attempts), pal),
                    stat_pill("Puzzles Solved", format!("{}", st.puzzle_solved), pal),
                    stat_pill("Glicko-2 Rating", format!("{:.0}", st.puzzle_rating), pal),
                    stat_pill("Opening Lines", format!("{}", st.opening_lines), pal),
                ]
                .spacing(8),
                container(
                    column![
                        text("Recent Rating Snapshots").size(14).color(pal.fg_primary),
                        snaps,
                    ]
                    .spacing(6),
                )
                .width(Length::Fill)
                .padding(12)
                .style(recessed_well_style(pal)),
            ]
            .spacing(12),
        )
        .height(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .padding(14)
    .style(raised_panel_style(pal))
    .into()
}

/// Complete Settings screen (`Appearance`, `Engine Limits`, `Pack Manager`, `Diagnostics`,
/// `Legal & EU AI Act Art. 50`, `Source Link`, and `Erase All Local Data`).
pub fn view_settings<'a>(
    app: &'a ParlorApp,
    pal: ParlorPalette,
    _snap: LayoutSnapshot,
) -> Element<'a, Message> {
    let appearance = container(
        column![
            text("Appearance & Motion").size(15).color(pal.fg_primary),
            row![
                button(text(match app.theme_choice {
                    ParlorTheme::Dark => "Theme: Parlor Dark",
                    ParlorTheme::Light => "Theme: Parlor Light",
                }).size(12))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::ToggleTheme),
                button(text(format!("Speed: {:?}", app.motion.speed)).size(12))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::CycleAnimationSpeed),
                button(text(if app.motion.os_reduced_motion { "Reduced Motion: ON" } else { "Reduced Motion: OFF" }).size(12))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, app.motion.os_reduced_motion))
                    .on_press(Message::ToggleOsReducedMotion),
                button(text(if app.motion.low_battery_mode { "Low Battery: ON" } else { "Low Battery: OFF" }).size(12))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, app.motion.low_battery_mode))
                    .on_press(Message::ToggleLowBattery),
            ]
            .spacing(8),
        ]
        .spacing(8),
    )
    .width(Length::Fill)
    .padding(12)
    .style(recessed_well_style(pal));

    let pack_manager = container(
        column![
            text("Pack Manager & Local Engine Paths").size(15).color(pal.fg_primary),
            text(format!("Maia-3 (5m) state: {:?} — {}", app.engine.maia_state(), app.manifest_status_line()))
                .size(12)
                .color(pal.status_warn_fg),
            text("Strict fail-closed rule: Maia-3 never silently falls back to Stockfish 19 when weights are locked.")
                .size(11)
                .color(pal.fg_secondary),
            row![
                text_input("Local path to verified maia3_5m.onnx", &app.maia_import_path_input)
                    .on_input(Message::MaiaImportPathInputChanged)
                    .padding(10)
                    .size(12)
                    .width(Length::Fill),
                button(text("Verify & Import Maia-3").size(12))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::ImportLocalMaia3Pack),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
            text(format!("Stockfish 19 state: {:?} | Hash: {} MiB | Threads: {}", app.engine.stockfish_state(), app.engine.hash_mb(), app.engine.threads()))
                .size(12)
                .color(pal.fg_primary),
            row![
                button(text("Hash 64 MiB").size(12)).height(MIN_TOUCH_TARGET_PX).style(tactile_button_style(pal, app.engine.hash_mb() == 64)).on_press(Message::SetHashCap(64)),
                button(text("Hash 256 MiB").size(12)).height(MIN_TOUCH_TARGET_PX).style(tactile_button_style(pal, app.engine.hash_mb() == 256)).on_press(Message::SetHashCap(256)),
                button(text("1 Thread").size(12)).height(MIN_TOUCH_TARGET_PX).style(tactile_button_style(pal, app.engine.threads() == 1)).on_press(Message::SetThreadCap(1)),
                button(text("2 Threads").size(12)).height(MIN_TOUCH_TARGET_PX).style(tactile_button_style(pal, app.engine.threads() == 2)).on_press(Message::SetThreadCap(2)),
                button(text("4 Threads").size(12)).height(MIN_TOUCH_TARGET_PX).style(tactile_button_style(pal, app.engine.threads() == 4)).on_press(Message::SetThreadCap(4)),
            ]
            .spacing(6),
            row![
                text_input("Local path to Stockfish 19 binary", &app.stockfish_path_input)
                    .on_input(Message::StockfishPathInputChanged)
                    .padding(10)
                    .size(12)
                    .width(Length::Fill),
                button(text("Set Stockfish Binary").size(12))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::ApplyStockfishPath),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
        ]
        .spacing(8),
    )
    .width(Length::Fill)
    .padding(12)
    .style(recessed_well_style(pal));

    let sync_and_diag = container(
        column![
            text(format!(
                "Local Storage & Diagnostics (Sync: {:?}, pending: {})",
                app.sync_adapter.status(),
                app.sync_adapter.pending_changes()
            ))
            .size(14)
            .color(pal.fg_primary),
            row![
                text_input("Redacted diagnostics output path", &app.diag_export_path_input)
                    .on_input(Message::DiagExportPathChanged)
                    .padding(10)
                    .size(12)
                    .width(Length::Fill),
                button(text("Export Redacted Diagnostics").size(12))
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, false))
                    .on_press(Message::ExportRedactedDiagnostics),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
        ]
        .spacing(8),
    )
    .width(Length::Fill)
    .padding(12)
    .style(recessed_well_style(pal));

    let legal_tabs = row![
        legal_tab_btn("Overview & Source", LegalDocTab::OverviewAndSource, app.legal_tab, pal),
        legal_tab_btn("AGPL-3.0-or-later", LegalDocTab::LicenseAgpl, app.legal_tab, pal),
        legal_tab_btn("Privacy Policy", LegalDocTab::PrivacyPolicy, app.legal_tab, pal),
        legal_tab_btn("Terms", LegalDocTab::TermsOfService, app.legal_tab, pal),
        legal_tab_btn("Third-Party", LegalDocTab::ThirdPartyNotices, app.legal_tab, pal),
    ]
    .spacing(6);

    let legal_body = match app.legal_tab {
        LegalDocTab::OverviewAndSource => {
            format!("Source Code Repository: {SOURCE_REPO_URL}\n\nEU AI Act Article 50: {EU_AI_ACT_DISCLOSURE}")
        }
        LegalDocTab::LicenseAgpl => LICENSE_SUMMARY.to_owned(),
        LegalDocTab::PrivacyPolicy => PRIVACY_POLICY_TEXT.to_owned(),
        LegalDocTab::TermsOfService => TERMS_OF_SERVICE_TEXT.to_owned(),
        LegalDocTab::ThirdPartyNotices => THIRD_PARTY_NOTICES_SUMMARY.to_owned(),
    };

    let legal_box = container(
        column![
            text("Legal, Source & EU AI Act Disclosures").size(15).color(pal.fg_primary),
            legal_tabs,
            text(legal_body).size(12).color(pal.fg_secondary),
        ]
        .spacing(8),
    )
    .width(Length::Fill)
    .padding(12)
    .style(recessed_well_style(pal));

    let wipe_zone = container(
        row![
            column![
                text("Danger Zone — Erase All Local Data").size(14).color(pal.status_danger_fg),
                text("Requires explicit checkbox + typed confirmation phrase. Keeps SQLite backups safe until confirmed.")
                    .size(12)
                    .color(pal.fg_secondary),
            ]
            .spacing(4)
            .width(Length::Fill),
            button(text("Erase All Local Data").size(13))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, true))
                .on_press(Message::OpenWipeDialog),
        ]
        .spacing(12)
        .align_y(Alignment::Center),
    )
    .width(Length::Fill)
    .padding(12)
    .style(move |_theme| container::Style {
        background: Some(pal.bg_recessed.into()),
        border: Border {
            color: pal.status_danger_fg,
            width: 1.0,
            radius: RADIUS_SM.into(),
        },
        ..container::Style::default()
    });

    container(
        scrollable(
            column![
                text("Settings & Pack Manager").size(18).color(pal.fg_primary),
                appearance,
                pack_manager,
                sync_and_diag,
                legal_box,
                wipe_zone,
            ]
            .spacing(12),
        )
        .height(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .padding(14)
    .style(raised_panel_style(pal))
    .into()
}

fn legal_tab_btn<'a>(
    label: &'a str,
    tab: LegalDocTab,
    active: LegalDocTab,
    pal: ParlorPalette,
) -> Element<'a, Message> {
    button(text(label).size(12))
        .height(MIN_TOUCH_TARGET_PX)
        .style(tactile_button_style(pal, tab == active))
        .on_press(Message::SelectLegalTab(tab))
        .into()
}
