//! Hostile-input FEN, SAN, and PGN codec (`RULE-07`).
//!
//! Enforces strict memory and nesting bounds:
//! - FEN `<= 128` bytes
//! - PGN `<= 5 MiB`
//! - Moves per game `<= 1000` (full moves = `2000` plies)
//! - Recursive Annotation Variation (RAV) nesting depth `<= 16`
//! - Valid UTF-8 with zero NUL bytes
//!
//! Parsing uses an **iterative explicit stack** (never unbounded call recursion) so
//! deeply nested hostile PGNs fail cleanly with [`ErrorCode::InvalidPgn`] instead of
//! overflowing the thread stack.

use std::fmt::Write as _;

use shakmaty::san::{San, SanPlus};
use shakmaty::{Chess, Move, Position};

use crate::error::{AppError, ErrorCategory, ErrorCode};
pub use crate::rules::MAX_FEN_LEN;
use crate::rules::validate_board_editor_fen;

/// Maximum accepted PGN payload size in bytes (`5 MiB`).
pub const MAX_PGN_BYTES: usize = 5 * 1024 * 1024;

/// Maximum accepted moves per game (full moves).
pub const MAX_MOVES_PER_GAME: usize = 1000;

/// Maximum accepted plies per game (`2 * MAX_MOVES_PER_GAME`).
pub const MAX_PLIES_PER_GAME: usize = MAX_MOVES_PER_GAME * 2;

/// Maximum accepted RAV (`(...)`) nesting depth.
pub const MAX_RAV_DEPTH: usize = 16;

/// PGN header tag pair (e.g., `[Event "Parlor Match"]`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PgnTag {
    /// Header tag key.
    pub key: String,
    /// Header tag value.
    pub value: String,
}

/// Standard PGN Seven-Tag Roster required on export.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SevenTagRoster {
    /// Name of the tournament or match event.
    pub event: String,
    /// Location of the event.
    pub site: String,
    /// Date formatted as `YYYY.MM.DD` (or `????.??.??`).
    pub date: String,
    /// Playing round ordinal.
    pub round: String,
    /// White player label.
    pub white: String,
    /// Black player label.
    pub black: String,
    /// Result token (`1-0`, `0-1`, `1/2-1/2`, or `*`).
    pub result: String,
}

impl Default for SevenTagRoster {
    fn default() -> Self {
        Self {
            event: "Levi's Castle Parlor Game".to_owned(),
            site: "Local".to_owned(),
            date: "????.??.??".to_owned(),
            round: "?".to_owned(),
            white: "White".to_owned(),
            black: "Black".to_owned(),
            result: "*".to_owned(),
        }
    }
}

/// Single parsed move node preserving comments, NAGs, and nested variations safely.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PgnNode {
    /// SAN text as emitted/validated against the active position.
    pub san: String,
    /// Legal move resolved from the position when this node was parsed.
    pub mv: Move,
    /// Inline `{...}` or `;...` comments attached after this move.
    pub comments: Vec<String>,
    /// Numeric Annotation Glyphs (`$1`, `$2`, `!`, `?`, etc.).
    pub nags: Vec<u8>,
    /// Recursive Annotation Variations branching from this move's **starting** position.
    pub variations: Vec<Vec<PgnNode>>,
}

/// Parsed single-game PGN document.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PgnGame {
    /// Header tags in source order.
    pub tags: Vec<PgnTag>,
    /// Optional leading comments appearing before move 1.
    pub leading_comments: Vec<String>,
    /// Mainline move tree.
    pub moves: Vec<PgnNode>,
    /// Termination marker (`1-0`, `0-1`, `1/2-1/2`, or `*`).
    pub result: String,
    /// Starting position (`Chess::default()` unless a `FEN` tag overrides it).
    pub initial_position: Chess,
}

/// Strictly parses and validates a FEN string for untrusted input (`<= 128` chars).
pub fn parse_fen_strict(raw: &str) -> Result<Chess, AppError> {
    validate_board_editor_fen(raw)
}

/// Strictly parses a SAN move string against the given position.
pub fn parse_san_move(position: &Chess, raw: &str) -> Result<Move, AppError> {
    if raw.contains('\0') || raw.chars().any(char::is_control) {
        return Err(AppError::new(
            ErrorCode::InvalidEncoding,
            ErrorCategory::Validation,
            "Move text contains unsupported control characters.",
            false,
            "control byte in SAN input",
        ));
    }
    let cleaned = raw.trim().trim_end_matches(['!', '?']);
    if cleaned.is_empty() || cleaned.len() > 16 {
        return Err(AppError::new(
            ErrorCode::InvalidMove,
            ErrorCategory::Validation,
            "Move notation is empty or too long.",
            false,
            "SAN length out of bounds",
        ));
    }
    let san: San = cleaned.parse().map_err(|_| {
        AppError::new(
            ErrorCode::InvalidMove,
            ErrorCategory::Validation,
            "Could not understand that move notation.",
            false,
            "shakmaty San parse failure",
        )
    })?;
    san.to_move(position).map_err(|_| {
        AppError::new(
            ErrorCode::InvalidMove,
            ErrorCategory::RuleViolation,
            "That move is illegal or ambiguous in this position.",
            false,
            "SAN failed legal move resolution",
        )
    })
}

/// Parses a single untrusted PGN game with strict bounds and iterative RAV stack.
pub fn parse_pgn(raw: &str) -> Result<PgnGame, AppError> {
    if raw.len() > MAX_PGN_BYTES {
        return Err(AppError::new(
            ErrorCode::InputTooLarge,
            ErrorCategory::Validation,
            "PGN file exceeds the 5 MB safety limit.",
            false,
            "PGN byte size exceeded MAX_PGN_BYTES",
        ));
    }
    if raw.contains('\0') {
        return Err(AppError::new(
            ErrorCode::InvalidEncoding,
            ErrorCategory::Validation,
            "PGN text contains a forbidden NUL byte.",
            false,
            "NUL byte detected in PGN",
        ));
    }

    let tokens = tokenize_pgn(raw)?;
    let mut idx = 0usize;
    let mut tags: Vec<PgnTag> = Vec::new();
    let mut initial_position = Chess::default();
    let mut tag_result: Option<String> = None;

    while idx < tokens.len() {
        match &tokens[idx] {
            Token::Tag(key, value) => {
                if tags.len() >= 128 {
                    return Err(AppError::new(
                        ErrorCode::InputTooLarge,
                        ErrorCategory::Validation,
                        "PGN header contains too many tags.",
                        false,
                        "PGN tag count exceeded 128",
                    ));
                }
                if key == "FEN" {
                    initial_position = validate_board_editor_fen(value)?;
                } else if key == "Result" {
                    tag_result = Some(value.clone());
                }
                tags.push(PgnTag {
                    key: key.clone(),
                    value: value.clone(),
                });
                idx += 1;
            }
            _ => break,
        }
    }

    let mut stack: Vec<ParseFrame> = vec![ParseFrame {
        nodes: Vec::new(),
        position: initial_position.clone(),
        last_pos_before_move: initial_position.clone(),
    }];
    let mut leading_comments: Vec<String> = Vec::new();
    let mut total_plies = 0usize;
    let mut result_marker: Option<String> = None;

    while idx < tokens.len() {
        let tok = &tokens[idx];
        idx += 1;
        match tok {
            Token::Tag(_, _) => {
                return Err(AppError::new(
                    ErrorCode::InvalidPgn,
                    ErrorCategory::Validation,
                    "Unexpected header tag inside PGN move text.",
                    false,
                    "header tag appeared after movetext started",
                ));
            }
            Token::MoveNumber => {}
            Token::Comment(text) => {
                if let Some(frame) = stack.last_mut() {
                    if let Some(last_node) = frame.nodes.last_mut() {
                        last_node.comments.push(text.clone());
                    } else if stack.len() == 1 {
                        leading_comments.push(text.clone());
                    }
                }
            }
            Token::Nag(code) => {
                if let Some(frame) = stack.last_mut()
                    && let Some(last_node) = frame.nodes.last_mut()
                {
                    last_node.nags.push(*code);
                }
            }
            Token::RavStart => {
                if stack.len() > MAX_RAV_DEPTH {
                    return Err(AppError::new(
                        ErrorCode::InvalidPgn,
                        ErrorCategory::Validation,
                        "PGN variation nesting exceeds the maximum depth of 16.",
                        false,
                        "RAV depth exceeded MAX_RAV_DEPTH",
                    ));
                }
                let branch_pos = match stack.last() {
                    Some(parent) => parent.last_pos_before_move.clone(),
                    None => {
                        return Err(AppError::new(
                            ErrorCode::InvalidPgn,
                            ErrorCategory::Validation,
                            "PGN variation structure is invalid.",
                            false,
                            "missing parent frame on RavStart",
                        ));
                    }
                };
                stack.push(ParseFrame {
                    nodes: Vec::new(),
                    position: branch_pos.clone(),
                    last_pos_before_move: branch_pos,
                });
            }
            Token::RavEnd => {
                if stack.len() <= 1 {
                    return Err(AppError::new(
                        ErrorCode::InvalidPgn,
                        ErrorCategory::Validation,
                        "PGN contains an unmatched closing parenthesis.",
                        false,
                        "RavEnd with empty variation stack",
                    ));
                }
                let finished = stack.pop().ok_or_else(|| {
                    AppError::new(
                        ErrorCode::InvalidPgn,
                        ErrorCategory::Validation,
                        "PGN variation structure is invalid.",
                        false,
                        "stack pop failed on RavEnd",
                    )
                })?;
                if let Some(parent) = stack.last_mut()
                    && let Some(anchor) = parent.nodes.last_mut()
                {
                    anchor.variations.push(finished.nodes);
                }
            }
            Token::Result(res) => {
                if stack.len() != 1 {
                    return Err(AppError::new(
                        ErrorCode::InvalidPgn,
                        ErrorCategory::Validation,
                        "PGN result marker appeared inside an unclosed variation.",
                        false,
                        "result marker while RAV open",
                    ));
                }
                result_marker = Some(res.clone());
                break;
            }
            Token::San(san_str) => {
                if total_plies >= MAX_PLIES_PER_GAME {
                    return Err(AppError::new(
                        ErrorCode::InputTooLarge,
                        ErrorCategory::Validation,
                        "PGN game exceeds the 1,000-move safety limit.",
                        false,
                        "total plies exceeded MAX_PLIES_PER_GAME",
                    ));
                }
                let frame = stack.last_mut().ok_or_else(|| {
                    AppError::new(
                        ErrorCode::InvalidPgn,
                        ErrorCategory::Validation,
                        "PGN parser encountered an invalid frame state.",
                        false,
                        "missing frame for SAN token",
                    )
                })?;
                let (trimmed_san, suffix_nags) = split_san_glyphs(san_str);
                let mv = parse_san_move(&frame.position, trimmed_san)?;
                let pos_before = frame.position.clone();
                let canonical_san = SanPlus::from_move(pos_before.clone(), mv).to_string();
                let next_pos = pos_before.clone().play(mv).map_err(|_| {
                    AppError::new(
                        ErrorCode::InvalidMove,
                        ErrorCategory::RuleViolation,
                        "PGN move could not be applied to the position.",
                        false,
                        "play failed during PGN parse",
                    )
                })?;
                frame.last_pos_before_move = pos_before;
                frame.position = next_pos;
                frame.nodes.push(PgnNode {
                    san: canonical_san,
                    mv,
                    comments: Vec::new(),
                    nags: suffix_nags,
                    variations: Vec::new(),
                });
                total_plies += 1;
            }
        }
    }

    if stack.len() != 1 {
        return Err(AppError::new(
            ErrorCode::InvalidPgn,
            ErrorCategory::Validation,
            "PGN contains an unclosed variation parenthesis.",
            false,
            "unclosed RAV at EOF",
        ));
    }

    let root = stack.pop().ok_or_else(|| {
        AppError::new(
            ErrorCode::InvalidPgn,
            ErrorCategory::Validation,
            "PGN parser ended with no root game frame.",
            false,
            "missing root frame at EOF",
        )
    })?;

    let result = result_marker
        .or(tag_result)
        .unwrap_or_else(|| "*".to_owned());

    Ok(PgnGame {
        tags,
        leading_comments,
        moves: root.nodes,
        result,
        initial_position,
    })
}

/// Exports a game to PGN text with a canonical Seven-Tag Roster and optional extra tags.
///
/// Uses an explicit stack for RAV serialization so arbitrary valid trees up to
/// [`MAX_RAV_DEPTH`] serialize safely without recursion.
#[must_use]
pub fn export_pgn(
    roster: &SevenTagRoster,
    extra_tags: &[PgnTag],
    initial_position: &Chess,
    moves: &[PgnNode],
) -> String {
    let mut out = String::new();
    let base_tags = [
        ("Event", roster.event.as_str()),
        ("Site", roster.site.as_str()),
        ("Date", roster.date.as_str()),
        ("Round", roster.round.as_str()),
        ("White", roster.white.as_str()),
        ("Black", roster.black.as_str()),
        ("Result", roster.result.as_str()),
    ];
    for (k, v) in base_tags {
        let _ = writeln!(out, "[{k} \"{}\"]", escape_tag_value(v));
    }
    let is_default_start = *initial_position == Chess::default();
    if !is_default_start {
        let fen = shakmaty::fen::Fen::from_position(initial_position, shakmaty::EnPassantMode::Legal);
        let _ = writeln!(out, "[SetUp \"1\"]");
        let _ = writeln!(out, "[FEN \"{}\"]", fen);
    }
    for tag in extra_tags {
        if base_tags.iter().any(|(k, _)| *k == tag.key)
            || tag.key == "SetUp"
            || tag.key == "FEN"
        {
            continue;
        }
        let _ = writeln!(out, "[{} \"{}\"]", tag.key, escape_tag_value(&tag.value));
    }
    out.push('\n');

    enum EmitItem<'a> {
        Node {
            node: &'a PgnNode,
            move_num: u32,
            is_white: bool,
            force_num: bool,
        },
        OpenParen,
        CloseParen,
    }

    let start_num = u32::from(initial_position.fullmoves().get());
    let start_white = initial_position.turn() == shakmaty::Color::White;
    let mut work: Vec<EmitItem<'_>> = Vec::new();
    push_slice_reverse(&mut work, moves, start_num, start_white, true);

    let mut need_space = false;
    while let Some(item) = work.pop() {
        match item {
            EmitItem::OpenParen => {
                if need_space {
                    out.push(' ');
                }
                out.push('(');
                need_space = false;
            }
            EmitItem::CloseParen => {
                out.push(')');
                need_space = true;
            }
            EmitItem::Node {
                node,
                move_num,
                is_white,
                force_num,
            } => {
                if need_space {
                    out.push(' ');
                }
                if is_white {
                    let _ = write!(out, "{move_num}. {}", node.san);
                } else if force_num {
                    let _ = write!(out, "{move_num}... {}", node.san);
                } else {
                    out.push_str(&node.san);
                }
                for nag in &node.nags {
                    let _ = write!(out, " ${nag}");
                }
                for comment in &node.comments {
                    let sanitized = comment.replace(['{', '}'], " ");
                    let _ = write!(out, " {{{sanitized}}}");
                }
                need_space = true;

                // Variations branch from this move's starting position (after mainline move).
                // Push in reverse so first variation emits first.
                for var in node.variations.iter().rev() {
                    work.push(EmitItem::CloseParen);
                    push_slice_reverse(&mut work, var, move_num, is_white, true);
                    work.push(EmitItem::OpenParen);
                }
            }
        }
    }

    if need_space {
        out.push(' ');
    }
    out.push_str(&roster.result);
    out.push('\n');
    return out;

    fn push_slice_reverse<'a>(
        work: &mut Vec<EmitItem<'a>>,
        slice: &'a [PgnNode],
        start_num: u32,
        start_white: bool,
        first_force_num: bool,
    ) {
        let mut meta = Vec::with_capacity(slice.len());
        let mut num = start_num;
        let mut white = start_white;
        for (i, node) in slice.iter().enumerate() {
            let force_num = i == 0 && first_force_num;
            meta.push((node, num, white, force_num));
            if !white {
                num = num.saturating_add(1);
            }
            white = !white;
        }
        for (node, move_num, is_white, force_num) in meta.into_iter().rev() {
            work.push(EmitItem::Node {
                node,
                move_num,
                is_white,
                force_num,
            });
        }
    }
}

struct ParseFrame {
    nodes: Vec<PgnNode>,
    position: Chess,
    last_pos_before_move: Chess,
}

#[derive(Debug, Clone)]
enum Token {
    Tag(String, String),
    MoveNumber,
    Comment(String),
    Nag(u8),
    RavStart,
    RavEnd,
    Result(String),
    San(String),
}

fn tokenize_pgn(input: &str) -> Result<Vec<Token>, AppError> {
    let bytes = input.as_bytes();
    let mut i = 0usize;
    let mut tokens: Vec<Token> = Vec::new();

    while i < bytes.len() {
        let b = bytes[i];
        if b.is_ascii_whitespace() {
            i += 1;
            continue;
        }
        match b {
            b'[' => {
                let (tag, next) = read_tag(input, i)?;
                tokens.push(tag);
                i = next;
            }
            b'{' => {
                let start = i + 1;
                let mut end = start;
                while end < bytes.len() && bytes[end] != b'}' {
                    end += 1;
                }
                if end >= bytes.len() {
                    return Err(AppError::new(
                        ErrorCode::InvalidPgn,
                        ErrorCategory::Validation,
                        "PGN contains an unclosed comment brace.",
                        false,
                        "unclosed '{' in PGN",
                    ));
                }
                tokens.push(Token::Comment(input[start..end].trim().to_owned()));
                i = end + 1;
            }
            b';' => {
                let start = i + 1;
                let mut end = start;
                while end < bytes.len() && bytes[end] != b'\n' {
                    end += 1;
                }
                tokens.push(Token::Comment(input[start..end].trim().to_owned()));
                i = end;
            }
            b'(' => {
                tokens.push(Token::RavStart);
                i += 1;
            }
            b')' => {
                tokens.push(Token::RavEnd);
                i += 1;
            }
            b'$' => {
                let start = i + 1;
                let mut end = start;
                while end < bytes.len() && bytes[end].is_ascii_digit() {
                    end += 1;
                }
                let code: u8 = input[start..end].parse().map_err(|_| {
                    AppError::new(
                        ErrorCode::InvalidPgn,
                        ErrorCategory::Validation,
                        "PGN contains an invalid Numeric Annotation Glyph.",
                        false,
                        "NAG parse out of u8 range",
                    )
                })?;
                tokens.push(Token::Nag(code));
                i = end;
            }
            b'*' => {
                tokens.push(Token::Result("*".to_owned()));
                i += 1;
            }
            _ => {
                let start = i;
                while i < bytes.len()
                    && !bytes[i].is_ascii_whitespace()
                    && !matches!(bytes[i], b'[' | b']' | b'{' | b'}' | b'(' | b')' | b';')
                {
                    i += 1;
                }
                let word = &input[start..i];
                if matches!(word, "1-0" | "0-1" | "1/2-1/2") {
                    tokens.push(Token::Result(word.to_owned()));
                } else if is_move_number_token(word) {
                    tokens.push(Token::MoveNumber);
                } else if let Some(dot_pos) = word.rfind('.') {
                    let after = &word[dot_pos + 1..];
                    tokens.push(Token::MoveNumber);
                    if !after.is_empty() {
                        tokens.push(Token::San(after.to_owned()));
                    }
                } else {
                    tokens.push(Token::San(word.to_owned()));
                }
            }
        }
    }
    Ok(tokens)
}

fn read_tag(input: &str, start: usize) -> Result<(Token, usize), AppError> {
    let bytes = input.as_bytes();
    let mut i = start + 1;
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    let key_start = i;
    while i < bytes.len() && (bytes[i].is_ascii_alphanumeric() || bytes[i] == b'_') {
        i += 1;
    }
    let key = &input[key_start..i];
    if key.is_empty() {
        return Err(AppError::new(
            ErrorCode::InvalidPgn,
            ErrorCategory::Validation,
            "PGN header tag is missing its name.",
            false,
            "empty PGN tag name",
        ));
    }
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    if i >= bytes.len() || bytes[i] != b'"' {
        return Err(AppError::new(
            ErrorCode::InvalidPgn,
            ErrorCategory::Validation,
            "PGN header tag value must be enclosed in double quotes.",
            false,
            "missing opening quote in PGN tag",
        ));
    }
    i += 1;
    let mut value = String::new();
    let mut closed = false;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'\\' && i + 1 < bytes.len() {
            let next_ch = input[i + 1..].chars().next().ok_or_else(|| {
                AppError::new(
                    ErrorCode::InvalidPgn,
                    ErrorCategory::Validation,
                    "PGN header escape sequence is incomplete.",
                    false,
                    "trailing backslash in tag",
                )
            })?;
            value.push(next_ch);
            i += 1 + next_ch.len_utf8();
        } else if b == b'"' {
            i += 1;
            closed = true;
            break;
        } else {
            let ch = input[i..].chars().next().ok_or_else(|| {
                AppError::new(
                    ErrorCode::InvalidEncoding,
                    ErrorCategory::Validation,
                    "PGN header contains invalid UTF-8.",
                    false,
                    "utf-8 char decode failure in tag",
                )
            })?;
            value.push(ch);
            i += ch.len_utf8();
        }
    }
    if !closed {
        return Err(AppError::new(
            ErrorCode::InvalidPgn,
            ErrorCategory::Validation,
            "PGN header tag value is missing its closing quote.",
            false,
            "unclosed quote in PGN tag",
        ));
    }
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    if i >= bytes.len() || bytes[i] != b']' {
        return Err(AppError::new(
            ErrorCode::InvalidPgn,
            ErrorCategory::Validation,
            "PGN header tag is missing its closing bracket.",
            false,
            "missing ']' in PGN tag",
        ));
    }
    Ok((Token::Tag(key.to_owned(), value), i + 1))
}

fn is_move_number_token(word: &str) -> bool {
    let trimmed = word.trim_end_matches('.');
    !trimmed.is_empty() && trimmed.bytes().all(|b| b.is_ascii_digit())
}

fn split_san_glyphs(raw: &str) -> (&str, Vec<u8>) {
    let trimmed = raw.trim_end_matches(['!', '?']);
    let suffix = &raw[trimmed.len()..];
    let nags = match suffix {
        "!" => vec![1],
        "?" => vec![2],
        "!!" => vec![3],
        "??" => vec![4],
        "!?" => vec![5],
        "?!" => vec![6],
        _ => Vec::new(),
    };
    (trimmed, nags)
}

fn escape_tag_value(value: &str) -> String {
    let mut escaped = String::with_capacity(value.len());
    for ch in value.chars() {
        if ch == '\\' || ch == '"' {
            escaped.push('\\');
            escaped.push(ch);
        } else if ch.is_control() {
            escaped.push(' ');
        } else {
            escaped.push(ch);
        }
    }
    escaped
}
