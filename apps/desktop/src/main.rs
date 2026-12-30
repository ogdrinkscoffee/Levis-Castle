//! Levi's Castle native PC desktop application (`levis-castle-desktop`, `M4a`).
//!
//! Connects the strictly 2D `iced 0.14.0` workspace to `chess-core` and `engine-host` across all
//! 16 `P0` flows (`Home`, `Play` + `Merged Engine Picker`, `Review`, `Puzzles`, `Openings`,
//! `Board Editor`, `History` + PGN/bundle, `Stats`, `Command Palette`, `Settings` + Pack Manager +
//! Redacted Diagnostics + Legal/Source/EU AI Act Art. 50 + Wipe & Quarantine Recovery).
//!
//! Strict invariants:
//! - Strictly 2D chessboard & crescent-finial SVG chessmen (zero 3D board, zero cross finials).
//! - Zero Google Fonts CDN calls, zero Firebase, zero fake live data (`RULE-03`).
//! - Zero `unwrap()`, `expect()`, `panic!()`, or `unsafe`.

mod app_state;
mod board;
mod chrome;
mod components;
mod engine_worker;
mod layout;
mod legal_texts;
mod motion;
mod states;
mod theme;
mod views;

use std::time::Duration;

use iced::widget::{button, column, container, row, scrollable, stack, text};
use iced::{Alignment, Element, Length, Size, Subscription, Theme, keyboard, window};

use app_state::{Message, ParlorApp};
use chrome::{raised_panel_style, recessed_well_style, tactile_button_style};
use components::{view_command_palette_modal, view_quarantine_modal, view_wipe_modal};
use layout::{LayoutSnapshot, ShellRoute};
use states::render_state_panel;
use theme::{MIN_TOUCH_TARGET_PX, ParlorTheme};

fn view_app(app: &ParlorApp) -> Element<'_, Message> {
    let pal = app.theme_choice.palette();
    let snap = LayoutSnapshot::compute(
        app.window_size.width,
        app.window_size.height,
        app.preferred_side_panel_px,
        app.rail_expanded,
        app.inspector_open && app.route == ShellRoute::Play && !app.zen_mode,
    );
    let board_side = board::clamped_board_size_px(
        snap.workspace_width_px,
        app.window_size.height - if snap.short_height { 150.0 } else { 220.0 },
        1.0,
    );

    let zen_play = app.zen_mode && app.route == ShellRoute::Play;
    let mut root_col = column![].spacing(if snap.short_height { 6 } else { 12 });

    if !zen_play {
        root_col = root_col.push(view_header(app, pal, snap));
    }

    if !zen_play
        && let Some(banner) = render_state_panel(
            &app.ui_state,
            pal,
            app.motion.is_static(),
            Message::RetryStatePanel,
            Message::DismissStatePanel,
        )
    {
        root_col = root_col.push(banner);
    }

    let workspace = match app.route {
        ShellRoute::Home => views::view_home(app, pal, board_side),
        ShellRoute::Play => views::view_play(app, pal, board_side),
        ShellRoute::Review => views::view_review(app, pal, board_side),
        ShellRoute::Puzzles => views::view_puzzles(app, pal, board_side),
        ShellRoute::Openings => views::view_openings(app, pal),
        ShellRoute::Editor => views::view_editor(app, pal, board_side),
        ShellRoute::History => views::view_history(app, pal),
        ShellRoute::Stats => views::view_stats(app, pal),
        ShellRoute::Settings => views::view_settings(app, pal, snap),
    };

    if zen_play {
        root_col = root_col.push(workspace);
    } else if snap.tier.uses_side_rail() {
        let rail = view_nav_rail(app, pal, snap.rail_width_px);
        let mut body_row = row![rail, workspace].spacing(12).height(Length::Fill);
        if app.route == ShellRoute::Play && snap.inspector_width_px > 0.0 {
            body_row = body_row.push(views::view_play_inspector(
                app,
                pal,
                snap.inspector_width_px,
            ));
        }
        root_col = root_col.push(body_row);
    } else {
        root_col = root_col.push(view_compact_nav(app, pal));
        if app.route == ShellRoute::Play {
            root_col = root_col.push(
                scrollable(column![workspace, views::view_play_inspector(app, pal, 0.0)].spacing(12))
                    .height(Length::Fill),
            );
        } else {
            root_col = root_col.push(workspace);
        }
    }

    if !zen_play {
        let footer = container(
            row![
                text(app.status_toast.as_str())
                    .size(12)
                    .color(pal.fg_secondary)
                    .width(Length::Fill),
                text(format!(
                    "tier: {}  |  board: {}px  |  maia3: {:?}",
                    snap.tier.label(),
                    board_side as u32,
                    app.engine.maia_state()
                ))
                .size(12)
                .color(pal.fg_secondary),
            ]
            .spacing(12)
            .align_y(Alignment::Center),
        )
        .width(Length::Fill)
        .padding([6, 12])
        .style(recessed_well_style(pal));
        root_col = root_col.push(footer);
    }

    let base_view: Element<'_, Message> = container(root_col)
        .width(Length::Fill)
        .height(Length::Fill)
        .padding(snap.outer_padding_px)
        .style(move |_theme| container::Style {
            background: Some(pal.bg_canvas.into()),
            text_color: Some(pal.fg_primary),
            ..container::Style::default()
        })
        .into();

    let mut layers = vec![base_view];
    if app.command_palette_open {
        layers.push(view_command_palette_modal(app, pal));
    }
    if app.wipe_dialog_open {
        layers.push(view_wipe_modal(app, pal));
    }
    if app.quarantine_pending {
        layers.push(view_quarantine_modal(pal));
    }

    stack(layers)
        .width(Length::Fill)
        .height(Length::Fill)
        .into()
}

fn view_header<'a>(
    app: &'a ParlorApp,
    pal: theme::ParlorPalette,
    snap: LayoutSnapshot,
) -> Element<'a, Message> {
    let brand = text("Levi's Castle")
        .size(if snap.short_height { 18 } else { 22 })
        .color(pal.fg_primary)
        .width(Length::Fill);

    let theme_label = match app.theme_choice {
        ParlorTheme::Dark => "Parlor Light",
        ParlorTheme::Light => "Parlor Dark",
    };

    let mut actions = row![
        button(text("Commands (Ctrl+K)").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::OpenCommandPalette),
        button(text(theme_label).size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::ToggleTheme),
    ]
    .spacing(8)
    .align_y(Alignment::Center);

    if app.route == ShellRoute::Play && snap.tier.docks_inspector() {
        actions = actions.push(
            button(
                text(if app.inspector_open {
                    "Hide Setup Panel"
                } else {
                    "Show Setup Panel"
                })
                .size(12),
            )
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, false))
            .on_press(Message::ToggleInspectorOpen),
        );
    }

    actions = actions.push(
        button(text("More").size(12))
            .height(MIN_TOUCH_TARGET_PX)
            .style(tactile_button_style(pal, app.overflow_open))
            .on_press(Message::ToggleOverflowMenu),
    );

    let bar = row![brand, actions]
        .spacing(12)
        .align_y(Alignment::Center);
    let mut col = column![bar].spacing(8);

    if app.overflow_open {
        col = col.push(
            container(
                row![
                    button(text("Cycle Speed").size(12))
                        .height(MIN_TOUCH_TARGET_PX)
                        .style(tactile_button_style(pal, false))
                        .on_press(Message::CycleAnimationSpeed),
                    button(
                        text(if app.motion.os_reduced_motion {
                            "Reduced: On"
                        } else {
                            "Reduced: Off"
                        })
                        .size(12),
                    )
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, app.motion.os_reduced_motion))
                    .on_press(Message::ToggleOsReducedMotion),
                    button(
                        text(if app.motion.low_battery_mode {
                            "Battery Saver: On"
                        } else {
                            "Battery Saver: Off"
                        })
                        .size(12),
                    )
                    .height(MIN_TOUCH_TARGET_PX)
                    .style(tactile_button_style(pal, app.motion.low_battery_mode))
                    .on_press(Message::ToggleLowBattery),
                    button(text("Expand Rail").size(12))
                        .height(MIN_TOUCH_TARGET_PX)
                        .style(tactile_button_style(pal, app.rail_expanded))
                        .on_press(Message::ToggleRailExpanded),
                ]
                .spacing(8),
            )
            .width(Length::Fill)
            .padding(8)
            .style(recessed_well_style(pal)),
        );
    }

    container(col)
        .width(Length::Fill)
        .padding([8, 14])
        .style(raised_panel_style(pal))
        .into()
}

fn view_nav_rail<'a>(
    app: &'a ParlorApp,
    pal: theme::ParlorPalette,
    width_px: f32,
) -> Element<'a, Message> {
    let mut col = column![].spacing(6).width(Length::Fill);
    for route in ShellRoute::ALL {
        let is_active = route == app.route;
        col = col.push(
            button(text(route.label()).size(13))
                .width(Length::Fill)
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, is_active))
                .on_press(Message::Navigate(route)),
        );
    }
    container(scrollable(col))
        .width(Length::Fixed(width_px))
        .height(Length::Fill)
        .padding(10)
        .style(raised_panel_style(pal))
        .into()
}

fn view_compact_nav<'a>(app: &'a ParlorApp, pal: theme::ParlorPalette) -> Element<'a, Message> {
    let mut nav = row![].spacing(6);
    for route in ShellRoute::ALL {
        let is_active = route == app.route;
        nav = nav.push(
            button(text(route.label()).size(12))
                .height(MIN_TOUCH_TARGET_PX)
                .style(tactile_button_style(pal, is_active))
                .on_press(Message::Navigate(route)),
        );
    }
    scrollable(nav)
        .direction(scrollable::Direction::Horizontal(
            scrollable::Scrollbar::default(),
        ))
        .into()
}

fn theme_app(app: &ParlorApp) -> Theme {
    match app.theme_choice {
        ParlorTheme::Dark => Theme::Dark,
        ParlorTheme::Light => Theme::Light,
    }
}

fn subscription_app(_app: &ParlorApp) -> Subscription<Message> {
    // TODO(Verify exact iced 0.14.0 keyboard/time subscription signatures & `tokio` feature on local cargo check)
    let resize = window::resize_events().map(|(_id, size)| Message::WindowResized(size));
    let keys = keyboard::on_key_press(|key, modifiers| match key {
        keyboard::Key::Character(ref ch)
            if ch.eq_ignore_ascii_case("k") && (modifiers.control() || modifiers.command()) =>
        {
            Some(Message::OpenCommandPalette)
        }
        keyboard::Key::Named(keyboard::key::Named::Escape) => Some(Message::CloseCommandPalette),
        _ => None,
    });
    let tick = iced::time::every(Duration::from_secs(1)).map(|_| Message::ClockTick);
    Subscription::batch([resize, keys, tick])
}

fn main() -> iced::Result {
    // TODO(Verify exact iced 0.14.0 application builder & default boot closure on local cargo check)
    iced::application("Levi's Castle", ParlorApp::update, view_app)
        .theme(theme_app)
        .subscription(subscription_app)
        .window_size(Size::new(1366.0, 820.0))
        .run()
}
