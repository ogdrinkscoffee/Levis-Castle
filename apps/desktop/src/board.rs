//! Strictly 2D chessboard state, coordinate/DPR geometry, `WCAG 2.5.7` input parity,
//! capture material tracking, promotion state, and crescent-finial SVG piece mapping.
//!
//! Zero 3D board transforms, zero `perspective`, zero standing pieces, zero cross finials.

use shakmaty::{Board, Color, File, Move, Piece, Position, Rank, Role, Square};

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
