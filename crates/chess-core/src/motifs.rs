//! Deterministic tactical motif classifier and plain-language explanation builder.
//!
//! Runs 100% offline using `shakmaty` attack bitboards—zero LLMs, zero network calls.
//! Powers Web "Why?" explanations, Desktop mistake ledgers, and Android puzzle filtering.

use shakmaty::{Bitboard, Chess, Color, Move, Position, Role, Square};

/// Recognized tactical or positional motif detected on a move transition.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum TacticalMotif {
    /// Gives check to the opposing king.
    Check,
    /// Delivers checkmate.
    Checkmate,
    /// Captures an opposing piece.
    Capture,
    /// Moves the king and rook together to safety.
    Castling,
    /// Advances a pawn to the final rank for promotion.
    Promotion,
    /// Attacks two or more valuable opposing targets simultaneously with the moved piece.
    Fork,
    /// Leaves an opposing piece pinned in front of a more valuable piece or king along a line.
    Pin,
    /// Moves a piece off a line, revealing an attack from a friendly slider behind it.
    DiscoveredAttack,
    /// Leaves a valuable piece undefended and attacked by the opponent.
    HangingPiece,
    /// Pushes a pawn that has no opposing pawns ahead on its file or adjacent files.
    PassedPawn,
}

impl TacticalMotif {
    /// Human-readable short title.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::Check => "Check",
            Self::Checkmate => "Checkmate",
            Self::Capture => "Capture",
            Self::Castling => "Castling",
            Self::Promotion => "Promotion",
            Self::Fork => "Fork",
            Self::Pin => "Pin",
            Self::DiscoveredAttack => "Discovered attack",
            Self::HangingPiece => "Hanging piece",
            Self::PassedPawn => "Passed pawn",
        }
    }
}

/// Classification result pairing detected motifs with concise player-facing reasoning.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MoveExplanation {
    /// Ordered list of detected motifs.
    pub motifs: Vec<TacticalMotif>,
    /// One or two concise plain-English sentences explaining what the move achieved or missed.
    pub summary: String,
}

/// Scans `before -> after` for the played move `mv` and returns detected motifs plus a plain summary.
#[must_use]
pub fn classify_tactical_motifs(before: &Chess, mv: Move) -> MoveExplanation {
    let mover = before.turn();
    let opponent = mover.other();
    let mut after = before.clone();
    after.play_unchecked(mv);

    let mut motifs: Vec<TacticalMotif> = Vec::new();
    let mut notes: Vec<String> = Vec::new();

    if after.is_checkmate() {
        motifs.push(TacticalMotif::Checkmate);
        notes.push("Delivers checkmate and ends the game.".to_owned());
    } else if after.is_check() {
        motifs.push(TacticalMotif::Check);
        notes.push("Puts the opposing king in check.".to_owned());
    }

    if mv.is_castle() {
        motifs.push(TacticalMotif::Castling);
        notes.push("Tucks the king away and activates the rook.".to_owned());
    }

    if let Some(promo) = mv.promotion() {
        motifs.push(TacticalMotif::Promotion);
        notes.push(format!("Promotes a pawn to a {}.", role_word(promo)));
    }

    if mv.is_capture() {
        motifs.push(TacticalMotif::Capture);
        if let Some(captured) = mv.capture() {
            notes.push(format!("Captures a {} on {}.", role_word(captured), mv.to()));
        }
    }

    let moved_sq = mv.to();
    let moved_board = after.board();
    let occupied = moved_board.occupied();
    if let Some(moved_piece) = moved_board.piece_at(moved_sq) {
        // Fork check: attacks >= 2 valuable opponent pieces (or king + undefended piece).
        let attacks = moved_board.attacks_from(moved_sq);
        let valuable_targets: Vec<(Square, Role)> = (attacks & moved_board.by_color(opponent))
            .into_iter()
            .filter_map(|sq| {
                let p = moved_board.piece_at(sq)?;
                let is_target = matches!(
                    p.role,
                    Role::King | Role::Queen | Role::Rook | Role::Bishop | Role::Knight
                ) && (p.role == Role::King
                    || piece_value(p.role) > piece_value(moved_piece.role)
                    || moved_board.attacks_to(sq, opponent, occupied).is_empty());
                if is_target {
                    Some((sq, p.role))
                } else {
                    None
                }
            })
            .collect();
        if valuable_targets.len() >= 2 && moved_piece.role != Role::King {
            motifs.push(TacticalMotif::Fork);
            notes.push(format!(
                "Forks the {} on {} and {} on {}.",
                role_word(valuable_targets[0].1),
                valuable_targets[0].0,
                role_word(valuable_targets[1].1),
                valuable_targets[1].0
            ));
        }

        // Passed pawn advance.
        if moved_piece.role == Role::Pawn && is_passed_pawn(moved_board, moved_sq, mover) {
            motifs.push(TacticalMotif::PassedPawn);
            notes.push(format!("Creates or pushes a passed pawn on {moved_sq}."));
        }
    }

    // Discovered attack: moved away from a square revealing a friendly slider hitting an enemy valuable piece.
    if let Some(from_sq) = mv.from() {
        let enemy_high = moved_board.by_color(opponent)
            & (moved_board.kings() | moved_board.queens() | moved_board.rooks());
        let friendly_sliders = moved_board.by_color(mover)
            & (moved_board.bishops() | moved_board.rooks() | moved_board.queens());
        let mut found_discovered = false;
        for slider_sq in friendly_sliders {
            if slider_sq == moved_sq {
                continue;
            }
            let before_hits = before.board().attacks_from(slider_sq) & enemy_high;
            let after_hits = moved_board.attacks_from(slider_sq) & enemy_high;
            if (after_hits & !before_hits).any() && from_sq != slider_sq {
                found_discovered = true;
                break;
            }
        }
        if found_discovered {
            motifs.push(TacticalMotif::DiscoveredAttack);
            notes.push("Uncovers a line attack from a piece behind it.".to_owned());
        }
    }

    // Hanging piece warning: own non-pawn piece attacked by opponent with zero defenders.
    let hanging = detect_hanging_piece(moved_board, mover, occupied);
    if let Some((sq, role)) = hanging {
        motifs.push(TacticalMotif::HangingPiece);
        notes.push(format!(
            "Leaves your {} on {sq} undefended and attacked.",
            role_word(role)
        ));
    }

    // Simple king-pin detection on the opponent's king after the move.
    if let Some(enemy_king) = moved_board.king_of(opponent) {
        let enemy_pieces = moved_board.by_color(opponent) & !moved_board.kings();
        let our_sliders = moved_board.by_color(mover)
            & (moved_board.bishops() | moved_board.rooks() | moved_board.queens());
        let mut pinned_sq = None;
        for slider_sq in our_sliders {
            let line = shakmaty::attacks::between(slider_sq, enemy_king);
            if line.is_empty() {
                continue;
            }
            let blockers = line & occupied;
            if blockers.count() == 1 {
                if let Some(single) = blockers.into_iter().next() {
                    if enemy_pieces.contains(single) {
                        let slider_role = moved_board.piece_at(slider_sq).map(|p| p.role);
                        let aligned = match slider_role {
                            Some(Role::Rook) => slider_sq.file() == enemy_king.file() || slider_sq.rank() == enemy_king.rank(),
                            Some(Role::Bishop) => {
                                let df = (slider_sq.file() as i32 - enemy_king.file() as i32).abs();
                                let dr = (slider_sq.rank() as i32 - enemy_king.rank() as i32).abs();
                                df == dr
                            }
                            Some(Role::Queen) => {
                                let df = (slider_sq.file() as i32 - enemy_king.file() as i32).abs();
                                let dr = (slider_sq.rank() as i32 - enemy_king.rank() as i32).abs();
                                slider_sq.file() == enemy_king.file()
                                    || slider_sq.rank() == enemy_king.rank()
                                    || df == dr
                            }
                            _ => false,
                        };
                        if aligned {
                            pinned_sq = Some(single);
                            break;
                        }
                    }
                }
            }
        }
        if let Some(sq) = pinned_sq {
            motifs.push(TacticalMotif::Pin);
            if let Some(p) = moved_board.piece_at(sq) {
                notes.push(format!("Pins the {} on {sq} to the king.", role_word(p.role)));
            }
        }
    }

    let summary = if notes.is_empty() {
        "Develops or improves piece placement while keeping the position balanced.".to_owned()
    } else {
        notes.into_iter().take(2).collect::<Vec<_>>().join(" ")
    };

    MoveExplanation { motifs, summary }
}

fn detect_hanging_piece(
    board: &shakmaty::Board,
    side: Color,
    occupied: Bitboard,
) -> Option<(Square, Role)> {
    let opponent = side.other();
    let candidates = board.by_color(side) & !board.kings() & !board.pawns();
    let mut worst: Option<(u8, Square, Role)> = None;
    for sq in candidates {
        let attackers = board.attacks_to(sq, opponent, occupied);
        let defenders = board.attacks_to(sq, side, occupied);
        if attackers.any() && defenders.is_empty() {
            if let Some(piece) = board.piece_at(sq) {
                let val = piece_value(piece.role);
                if worst.is_none_or(|(best_v, _, _)| val > best_v) {
                    worst = Some((val, sq, piece.role));
                }
            }
        }
    }
    worst.map(|(_, sq, role)| (sq, role))
}

fn is_passed_pawn(board: &shakmaty::Board, sq: Square, color: Color) -> bool {
    let enemy_pawns = board.by_color(color.other()) & board.pawns();
    let file_idx = sq.file() as i32;
    let rank_idx = sq.rank() as i32;
    for ep in enemy_pawns {
        let ef = ep.file() as i32;
        let er = ep.rank() as i32;
        let adjacent_file = (ef - file_idx).abs() <= 1;
        let ahead = match color {
            Color::White => er > rank_idx,
            Color::Black => er < rank_idx,
        };
        if adjacent_file && ahead {
            return false;
        }
    }
    true
}

const fn piece_value(role: Role) -> u8 {
    match role {
        Role::Pawn => 1,
        Role::Knight | Role::Bishop => 3,
        Role::Rook => 5,
        Role::Queen => 9,
        Role::King => 100,
    }
}

const fn role_word(role: Role) -> &'static str {
    match role {
        Role::Pawn => "pawn",
        Role::Knight => "knight",
        Role::Bishop => "bishop",
        Role::Rook => "rook",
        Role::Queen => "queen",
        Role::King => "king",
    }
}
