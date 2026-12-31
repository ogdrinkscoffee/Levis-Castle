//! Chess960 (Fischer Random) position generator and X-FEN / Shredder-FEN support.
//!
//! Uses Scharnagl's canonical `0..=959` numbering directly via `shakmaty::Chess::chess960`
//! and `CastlingMode::Chess960`. Zero randomness or external dependencies.

use shakmaty::fen::Fen;
use shakmaty::{CastlingMode, Chess, EnPassantMode, FromSetup, Role, Square};

use crate::error::{AppError, ErrorCategory, ErrorCode};
use crate::rules::{GameState, MAX_FEN_LEN};

/// Maximum valid Scharnagl Chess960 starting position index (`0..=959`).
pub const CHESS960_MAX_ID: u16 = 959;

/// Returns the standard chess back-rank starting index in Scharnagl numbering (`518`).
pub const CHESS960_STANDARD_ID: u16 = 518;

/// Computes the 8-piece back-rank layout (`a..=h`) for Scharnagl Chess960 index `0..=959`.
///
/// Follows the canonical Fischer Random encoding:
/// - Light-squared bishop, dark-squared bishop, queen, two knights, then `R-K-R`.
pub fn chess960_back_rank(id: u16) -> Result<[Role; 8], AppError> {
    if id > CHESS960_MAX_ID {
        return Err(AppError::new(
            ErrorCode::InvalidFen,
            ErrorCategory::Validation,
            "Chess960 position number must be between 0 and 959.",
            false,
            "chess960 id out of range",
        ));
    }

    let mut rank: [Option<Role>; 8] = [None; 8];
    let n = id as usize;

    // 1. Light-squared bishop (b, d, f, h -> indices 1, 3, 5, 7)
    let b1 = n % 4;
    let n2 = n / 4;
    rank[b1 * 2 + 1] = Some(Role::Bishop);

    // 2. Dark-squared bishop (a, c, e, g -> indices 0, 2, 4, 6)
    let b2 = n2 % 4;
    let n3 = n2 / 4;
    rank[b2 * 2] = Some(Role::Bishop);

    // 3. Queen on one of the 6 remaining empty squares
    let q_idx = n3 % 6;
    let n4 = n3 / 6;
    place_in_nth_empty(&mut rank, q_idx, Role::Queen);

    // 4. Two knights among the remaining 5 empty squares (10 combinations)
    let knight_pairs: [(usize, usize); 10] = [
        (0, 1),
        (0, 2),
        (0, 3),
        (0, 4),
        (1, 2),
        (1, 3),
        (1, 4),
        (2, 3),
        (2, 4),
        (3, 4),
    ];
    let (k1, k2) = knight_pairs[n4];
    place_in_nth_empty(&mut rank, k2, Role::Knight);
    place_in_nth_empty(&mut rank, k1, Role::Knight);

    // 5. Remaining 3 squares must be Rook, King, Rook from left to right.
    let remaining: [Role; 3] = [Role::Rook, Role::King, Role::Rook];
    let mut rem_idx = 0usize;
    for slot in &mut rank {
        if slot.is_none() {
            *slot = Some(remaining[rem_idx]);
            rem_idx += 1;
        }
    }

    Ok([
        rank[0].unwrap_or(Role::Rook),
        rank[1].unwrap_or(Role::Knight),
        rank[2].unwrap_or(Role::Bishop),
        rank[3].unwrap_or(Role::Queen),
        rank[4].unwrap_or(Role::King),
        rank[5].unwrap_or(Role::Bishop),
        rank[6].unwrap_or(Role::Knight),
        rank[7].unwrap_or(Role::Rook),
    ])
}

fn place_in_nth_empty(rank: &mut [Option<Role>; 8], n: usize, role: Role) {
    let mut seen = 0usize;
    for slot in rank {
        if slot.is_none() {
            if seen == n {
                *slot = Some(role);
                return;
            }
            seen += 1;
        }
    }
}

/// Formats a Chess960 starting position (`0..=959`) as an X-FEN string with Shredder castling rights.
pub fn chess960_starting_fen(id: u16) -> Result<String, AppError> {
    let back = chess960_back_rank(id)?;
    let mut white_rank = String::with_capacity(8);
    let mut black_rank = String::with_capacity(8);
    let mut castling_white = String::with_capacity(2);
    let mut castling_black = String::with_capacity(2);

    for (idx, role) in back.iter().enumerate() {
        let ch_upper = match role {
            Role::Pawn => 'P',
            Role::Knight => 'N',
            Role::Bishop => 'B',
            Role::Rook => 'R',
            Role::Queen => 'Q',
            Role::King => 'K',
        };
        white_rank.push(ch_upper);
        black_rank.push(ch_upper.to_ascii_lowercase());
        if *role == Role::Rook {
            let file_byte = b'a' + (idx as u8);
            castling_white.push((file_byte as char).to_ascii_uppercase());
            castling_black.push(file_byte as char);
        }
    }

    Ok(format!(
        "{black_rank}/pppppppp/8/8/8/8/PPPPPPPP/{white_rank} w {castling_white}{castling_black} - 0 1"
    ))
}

/// Builds a validated Chess960 [`Chess`] position from a Scharnagl position number (`0..=959`).
pub fn chess960_position(id: u16) -> Result<Chess, AppError> {
    let fen_str = chess960_starting_fen(id)?;
    parse_chess960_fen_strict(&fen_str)
}

/// Starts a [`GameState`] from a Chess960 starting position number (`0..=959`).
pub fn chess960_game(id: u16) -> Result<GameState, AppError> {
    let pos = chess960_position(id)?;
    Ok(GameState::from_position(pos))
}

/// Strictly parses a standard or Chess960 X-FEN / Shredder-FEN string (`<= 128` bytes).
pub fn parse_chess960_fen_strict(raw: &str) -> Result<Chess, AppError> {
    if raw.is_empty()
        || raw.len() > MAX_FEN_LEN
        || raw.contains('\0')
        || raw.chars().any(char::is_control)
    {
        return Err(AppError::new(
            ErrorCode::InvalidFen,
            ErrorCategory::Validation,
            "Invalid Chess960 position text.",
            false,
            "chess960 fen length/control rejected",
        ));
    }
    let fen: Fen = raw.trim().parse().map_err(|_| {
        AppError::new(
            ErrorCode::InvalidFen,
            ErrorCategory::Validation,
            "Could not parse the Chess960 position.",
            false,
            "chess960 fen parse failed",
        )
    })?;
    Chess::from_setup(fen.into_setup(), CastlingMode::Chess960).map_err(|_| {
        AppError::new(
            ErrorCode::InvalidFen,
            ErrorCategory::Validation,
            "The Chess960 position violates chess rules.",
            false,
            "chess960 setup rejected",
        )
    })
}

/// Serializes any [`Chess`] position using Shredder-FEN / X-FEN castling notation.
#[must_use]
pub fn to_chess960_fen(position: &Chess) -> String {
    Fen::from_position(position, EnPassantMode::Legal).to_string()
}

/// Returns the king and rook starting files for a Chess960 position (`(king_file, rooks)`).
#[must_use]
pub fn back_rank_files(back: [Role; 8]) -> (usize, Vec<Square>) {
    let mut king_file = 4usize;
    let mut rooks = Vec::new();
    for (idx, role) in back.iter().enumerate() {
        if *role == Role::King {
            king_file = idx;
        } else if *role == Role::Rook {
            if let Some(file) = shakmaty::File::ALL.get(idx) {
                rooks.push(Square::from_coords(*file, shakmaty::Rank::First));
            }
        }
    }
    (king_file, rooks)
}
