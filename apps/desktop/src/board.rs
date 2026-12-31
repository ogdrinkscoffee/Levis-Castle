//! Strictly 2D chessboard state, coordinate/DPR geometry, `WCAG 2.5.7` input parity,
//! capture material tracking, promotion state, and crescent-finial SVG piece mapping.
//!
//! Zero 3D board transforms, zero `perspective`, zero standing pieces, zero cross finials.

use shakmaty::{Board, Color, File, Move, Piece, Position, Rank, Role, Square};

use crate::theme::PieceThemeColors;

/// Returns the canonical relative SVG path for any chessman (`assets/pieces/crescent-staunton/`).
#[must_use]
pub const fn piece_svg_path(color: Color, role: Role) -> &'static str {
    match (color, role) {
        (Color::White, Role::Pawn) => "assets/pieces/crescent-staunton/wP.svg",
        (Color::White, Role::Rook) => "assets/pieces/crescent-staunton/wR.svg",
        (Color::White, Role::Knight) => "assets/pieces/crescent-staunton/wN.svg",
        (Color::White, Role::Bishop) => "assets/pieces/crescent-staunton/wB.svg",
        (Color::White, Role::Queen) => "assets/pieces/crescent-staunton/wQ.svg",
        (Color::White, Role::King) => "assets/pieces/crescent-staunton/wK.svg",
        (Color::Black, Role::Pawn) => "assets/pieces/crescent-staunton/bP.svg",
        (Color::Black, Role::Rook) => "assets/pieces/crescent-staunton/bR.svg",
        (Color::Black, Role::Knight) => "assets/pieces/crescent-staunton/bN.svg",
        (Color::Black, Role::Bishop) => "assets/pieces/crescent-staunton/bB.svg",
        (Color::Black, Role::Queen) => "assets/pieces/crescent-staunton/bQ.svg",
        (Color::Black, Role::King) => "assets/pieces/crescent-staunton/bK.svg",
    }
}

/// Renders an explicit theme-colored canonical crescent-staunton SVG in memory (zero CSS filters, zero cross finials).
#[must_use]
pub fn themed_piece_svg_bytes(color: Color, role: Role, pieces: PieceThemeColors) -> Vec<u8> {
    let (fill, stroke, detail, sw) = match color {
        Color::White => (pieces.w_fill, pieces.w_stroke, pieces.w_detail, "2.6"),
        Color::Black => (pieces.b_fill, pieces.b_stroke, pieces.b_detail, "2.4"),
    };
    let (bodies, details): (&[&str], &[&str]) = match role {
        Role::Pawn => (
            &[
                "M 50 34 C 42 34 38 40 38 46 C 38 51 41 55 45 57 L 36 74 L 64 74 L 55 57 C 59 55 62 51 62 46 C 62 40 58 34 50 34 Z",
                "M 38 58 L 62 58 L 60 62 L 40 62 Z",
                "M 27 80 L 73 80 L 68 74 L 32 74 Z",
                "M 22 88 L 78 88 L 76 80 L 24 80 Z",
            ],
            &["M 45 41 C 43 43 43 47 45 49", "M 33 84 L 67 84"],
        ),
        Role::Rook => (
            &[
                "M 28 28 L 36 28 L 36 35 L 44 35 L 44 28 L 56 28 L 56 35 L 64 35 L 64 28 L 72 28 L 72 41 L 64 47 L 64 74 L 36 74 L 36 47 L 28 41 Z",
                "M 33 46 L 67 46 L 66 50 L 34 50 Z",
                "M 27 80 L 73 80 L 68 74 L 32 74 Z",
                "M 22 88 L 78 88 L 76 80 L 24 80 Z",
            ],
            &["M 41 54 L 41 70", "M 31 84 L 69 84"],
        ),
        Role::Knight => (
            &[
                "M 34 74 L 66 74 L 64 60 C 66 47 64 32 54 25 L 50 23 L 47 28 C 39 28 33 34 29 44 C 27 49 27 54 31 56 L 37 56 C 41 56 44 52 46 49 C 47 54 43 59 37 64 Z",
                "M 27 80 L 73 80 L 68 74 L 32 74 Z",
                "M 22 88 L 78 88 L 76 80 L 24 80 Z",
            ],
            &[
                "M 52 33 C 58 39 59 51 58 67",
                "M 36 40 C 37 39 39 39 40 40",
                "M 31 84 L 69 84",
            ],
        ),
        Role::Bishop => (
            &[
                "M 50 18 C 46 18 44 21 44 24 C 44 26 45 27 46 28 C 37 33 34 42 36 50 C 37 54 40 57 43 58 L 35 74 L 65 74 L 57 58 C 60 57 63 54 64 50 C 66 42 63 33 54 28 C 55 27 56 26 56 24 C 56 21 54 18 50 18 Z",
                "M 37 58 L 63 58 L 61 62 L 39 62 Z",
                "M 27 80 L 73 80 L 68 74 L 32 74 Z",
                "M 22 88 L 78 88 L 76 80 L 24 80 Z",
            ],
            &["M 45 36 L 56 47", "M 44 43 L 44 52", "M 31 84 L 69 84"],
        ),
        Role::Queen => (
            &[
                "M 24 26 L 34 42 L 39 20 L 45 40 L 50 14 L 55 40 L 61 20 L 66 42 L 76 26 L 68 58 L 64 74 L 36 74 L 32 58 Z",
                "M 33 58 L 67 58 L 65 62 L 35 62 Z",
                "M 27 80 L 73 80 L 68 74 L 32 74 Z",
                "M 22 88 L 78 88 L 76 80 L 24 80 Z",
            ],
            &[
                "M 24 24 A 2.5 2.5 0 1 0 24.01 24",
                "M 39 18 A 2.5 2.5 0 1 0 39.01 18",
                "M 50 12 A 2.8 2.8 0 1 0 50.01 12",
                "M 61 18 A 2.5 2.5 0 1 0 61.01 18",
                "M 76 24 A 2.5 2.5 0 1 0 76.01 24",
                "M 31 84 L 69 84",
            ],
        ),
        Role::King => (
            &[
                "M 40 10 A 11 11 0 1 0 60 10 A 8.2 8.2 0 1 1 40 10 Z",
                "M 44 23 L 56 23 L 56 28 L 44 28 Z",
                "M 50 27 C 37 27 29 36 29 48 C 29 53 31 57 35 59 L 35 74 L 65 74 L 65 59 C 69 57 71 53 71 48 C 71 36 63 27 50 27 Z",
                "M 33 58 L 67 58 L 65 62 L 35 62 Z",
                "M 27 80 L 73 80 L 68 74 L 32 74 Z",
                "M 22 88 L 78 88 L 76 80 L 24 80 Z",
            ],
            &[
                "M 40 37 C 36 42 36 50 40 54",
                "M 50 32 L 50 54",
                "M 30 84 L 70 84",
            ],
        ),
    };

    let mut svg = String::from(r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">"#);
    for d in bodies {
        svg.push_str(r#"<path d=""#);
        svg.push_str(d);
        svg.push_str(r#"" fill=""#);
        svg.push_str(fill);
        svg.push_str(r#"" stroke=""#);
        svg.push_str(stroke);
        svg.push_str(r#"" stroke-width=""#);
        svg.push_str(sw);
        svg.push_str(r#"" stroke-linejoin="round" stroke-linecap="round"/>"#);
    }
    for d in details {
        svg.push_str(r#"<path d=""#);
        svg.push_str(d);
        svg.push_str(r#"" fill="none" stroke=""#);
        svg.push_str(detail);
        svg.push_str(r#"" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round"/>"#);
    }
    svg.push_str("</svg>");
    svg.into_bytes()
}

/// Computes a clamped, crisp square edge size in logical pixels for a flat 2D 8×8 board.
#[must_use]
pub fn clamped_board_size_px(available_width: f32, available_height: f32, dpr: f32) -> f32 {
    let safe_dpr = dpr.clamp(1.0, 3.0);
    let raw_side = available_width.min(available_height).max(240.0);
    let frame_margin = (raw_side * 0.04).clamp(8.0, 20.0);
    let inner = (raw_side - frame_margin * 2.0).max(192.0);
    let sq_phys = ((inner / 8.0) * safe_dpr).floor().max(24.0);
    (sq_phys / safe_dpr) * 8.0
}

/// Maps a visual grid coordinate `(row 0..8, col 0..8)` to a logical [`Square`] respecting flip.
#[must_use]
pub fn visual_cell_to_square(row: usize, col: usize, flipped: bool) -> Option<Square> {
    if row >= 8 || col >= 8 {
        return None;
    }
    let file_idx = if flipped { 7 - col } else { col };
    let rank_idx = if flipped { row } else { 7 - row };
    let file = File::ALL.get(file_idx)?;
    let rank = Rank::ALL.get(rank_idx)?;
    Some(Square::from_coords(*file, *rank))
}

/// Tracks strictly 2D pointer drag ghost state (zero 3D lift/tilt).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DragGhost2D {
    /// Origin square where drag began.
    pub from: Square,
    /// Current cursor X in board-local logical pixels.
    pub x: f32,
    /// Current cursor Y in board-local logical pixels.
    pub y: f32,
}

/// Pending 2D pawn promotion choice `(from, to, mover_color)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PendingPromotion {
    /// Source square.
    pub from: Square,
    /// Promotion target rank square.
    pub to: Square,
    /// Color of the promoting pawn.
    pub color: Color,
}

/// Screen-reader announcement for a single board square (`WCAG 4.1.2`, TalkBack/VoiceOver parity).
#[must_use]
pub fn describe_square_a11y(position: &shakmaty::Chess, square: Square) -> String {
    describe_board_square(position.board(), square)
}

/// Screen-reader announcement for any [`Board`] (including Board Editor positions).
#[must_use]
pub fn describe_board_square(board: &Board, square: Square) -> String {
    let coord = square.to_string();
    match board.piece_at(square) {
        None => format!("{coord}, empty"),
        Some(piece) => format!("{coord}, {} {}", color_name(piece.color), role_name(piece.role)),
    }
}

/// Computes captured pieces relative to a standard initial chess set (`Q, R, B, N, P`).
#[must_use]
pub fn compute_captured_trays(board: &Board) -> (Vec<Piece>, Vec<Piece>) {
    let counts = [
        (Role::Queen, 1usize),
        (Role::Rook, 2usize),
        (Role::Bishop, 2usize),
        (Role::Knight, 2usize),
        (Role::Pawn, 8usize),
    ];
    let mut captured_by_white = Vec::new();
    let mut captured_by_black = Vec::new();

    for (role, standard_count) in counts {
        let black_on_board = (board.by_color(Color::Black) & board.by_role(role)).count();
        for _ in 0..standard_count.saturating_sub(black_on_board) {
            captured_by_white.push(Piece {
                color: Color::Black,
                role,
            });
        }
        let white_on_board = (board.by_color(Color::White) & board.by_role(role)).count();
        for _ in 0..standard_count.saturating_sub(white_on_board) {
            captured_by_black.push(Piece {
                color: Color::White,
                role,
            });
        }
    }
    (captured_by_white, captured_by_black)
}

/// Formats legal destination squares for the selected origin piece.
#[must_use]
pub fn legal_targets_from(position: &shakmaty::Chess, from: Square) -> Vec<Square> {
    position
        .legal_moves()
        .into_iter()
        .filter_map(|mv| if mv.from() == Some(from) { Some(mv.to()) } else { None })
        .collect()
}

/// Returns a matching legal move between `from` and `to`, separating promotion choices cleanly.
#[must_use]
pub fn matching_moves(position: &shakmaty::Chess, from: Square, to: Square) -> Vec<Move> {
    position
        .legal_moves()
        .into_iter()
        .filter(|mv| mv.from() == Some(from) && mv.to() == to)
        .collect()
}

/// View state for the strictly 2D chessboard widget.
#[derive(Debug, Clone)]
pub struct BoardViewState {
    /// Board orientation (`false` = White bottom, `true` = Black bottom).
    pub flipped: bool,
    /// Currently selected source square (`tap source -> tap target`).
    pub selected: Option<Square>,
    /// Optional last-move highlight `(from, to)`.
    pub last_move: Option<(Square, Square)>,
    /// Optional premove highlight `(from, to)`.
    pub premove_highlight: Option<(Square, Square)>,
    /// Optional active 2D drag ghost.
    pub drag_ghost: Option<DragGhost2D>,
    /// Pending 2D promotion picker overlay.
    pub pending_promotion: Option<PendingPromotion>,
    /// `WCAG 2.5.7` single-tap / keyboard coordinate move input buffer.
    pub coordinate_input: String,
    /// Last accessible status announcement read by screen readers.
    pub last_announcement: String,
}

impl Default for BoardViewState {
    fn default() -> Self {
        Self {
            flipped: false,
            selected: None,
            last_move: None,
            premove_highlight: None,
            drag_ghost: None,
            pending_promotion: None,
            coordinate_input: String::new(),
            last_announcement: "Ready. Select a square or enter a coordinate move.".to_owned(),
        }
    }
}

impl BoardViewState {
    /// Toggles board orientation cleanly.
    pub fn flip(&mut self) {
        self.flipped = !self.flipped;
        self.last_announcement = if self.flipped {
            "Board flipped: Black pieces at bottom.".to_owned()
        } else {
            "Board flipped: White pieces at bottom.".to_owned()
        };
    }

    /// Toggles selection of `square` cleanly.
    pub fn select_or_toggle(&mut self, square: Square, position: &shakmaty::Chess) {
        if self.selected == Some(square) {
            self.selected = None;
            self.last_announcement = format!("Deselected {square}");
        } else {
            self.selected = Some(square);
            self.last_announcement = describe_square_a11y(position, square);
        }
    }
}

const fn color_name(color: Color) -> &'static str {
    match color {
        Color::White => "White",
        Color::Black => "Black",
    }
}

const fn role_name(role: Role) -> &'static str {
    match role {
        Role::Pawn => "pawn",
        Role::Rook => "rook",
        Role::Knight => "knight",
        Role::Bishop => "bishop",
        Role::Queen => "queen",
        Role::King => "king",
    }
}
