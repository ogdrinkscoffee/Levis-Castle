//! Editable PGN variation tree preserving nested sidelines, comments, NAGs, and clock/eval tags.
//!
//! Enforces strict depth and size bounds (`MAX_RAV_DEPTH = 16`) so deeply nested hostile
//! branches fail closed rather than exhausting memory or stack depth (`RULE-07`).

use std::fmt::Write as _;

use shakmaty::san::SanPlus;
use shakmaty::{Chess, Move, Position};

use crate::codec::{MAX_RAV_DEPTH, PgnGame, PgnNode, SevenTagRoster};
use crate::error::{AppError, ErrorCategory, ErrorCode};

/// Identifier path locating a node inside a [`PgnNode`] tree.
///
/// Each element is `(variation_index, move_index)` where `variation_index = 0` denotes
/// the mainline and `>= 1` indexes `node.variations[variation_index - 1]`.
pub type VariationPath = Vec<(usize, usize)>;

/// Appends a legal move onto the mainline or creates a new sideline branching at `parent_path`.
pub fn insert_variation_move(
    game: &mut PgnGame,
    at_path: &[(usize, usize)],
    mv: Move,
    comment: Option<String>,
    nag: Option<u8>,
) -> Result<VariationPath, AppError> {
    if at_path.len() > MAX_RAV_DEPTH {
        return Err(AppError::new(
            ErrorCode::InvalidPgn,
            ErrorCategory::Validation,
            "Too many nested sidelines in this game.",
            false,
            "variation depth exceeded",
        ));
    }

    let mut pos = game.initial_position.clone();
    let mut target_vec: &mut Vec<PgnNode> = &mut game.moves;

    for (depth_idx, &(var_idx, move_idx)) in at_path.iter().enumerate() {
        let limit = if depth_idx + 1 == at_path.len() {
            move_idx
        } else {
            move_idx + 1
        };
        for step in 0..limit {
            let node = target_vec.get(step).ok_or_else(|| invalid_path_err())?;
            pos.play_unchecked(node.mv);
        }
        if depth_idx + 1 == at_path.len() {
            if var_idx == 0 {
                // Continuing or branching off the mainline at `move_idx`.
                let san = SanPlus::from_move(pos.clone(), mv).to_string();
                let mut new_node = PgnNode {
                    san,
                    mv,
                    comments: comment.into_iter().collect(),
                    nags: nag.into_iter().collect(),
                    variations: Vec::new(),
                };
                if let Some(existing) = target_vec.get_mut(move_idx) {
                    if existing.mv == mv {
                        let mut out = at_path.to_vec();
                        out[depth_idx] = (0, move_idx);
                        return Ok(out);
                    }
                    // Branch as a new sideline off `existing`.
                    if let Some(alt_idx) = existing
                        .variations
                        .iter()
                        .position(|v| v.first().is_some_and(|n| n.mv == mv))
                    {
                        let mut out = at_path.to_vec();
                        out[depth_idx] = (alt_idx + 1, 0);
                        return Ok(out);
                    }
                    new_node.variations = Vec::new();
                    existing.variations.push(vec![new_node]);
                    let mut out = at_path.to_vec();
                    out[depth_idx] = (existing.variations.len(), 0);
                    return Ok(out);
                }
                target_vec.push(new_node);
                let mut out = at_path.to_vec();
                out[depth_idx] = (0, target_vec.len() - 1);
                return Ok(out);
            }
            let anchor = target_vec.get_mut(move_idx).ok_or_else(|| invalid_path_err())?;
            let branch = anchor
                .variations
                .get_mut(var_idx - 1)
                .ok_or_else(|| invalid_path_err())?;
            for node in branch.iter() {
                pos.play_unchecked(node.mv);
            }
            let san = SanPlus::from_move(pos, mv).to_string();
            branch.push(PgnNode {
                san,
                mv,
                comments: comment.into_iter().collect(),
                nags: nag.into_iter().collect(),
                variations: Vec::new(),
            });
            let mut out = at_path.to_vec();
            out.push((0, branch.len() - 1));
            return Ok(out);
        }

        let anchor = target_vec.get_mut(move_idx).ok_or_else(|| invalid_path_err())?;
        if var_idx == 0 {
            return Err(invalid_path_err());
        }
        target_vec = anchor
            .variations
            .get_mut(var_idx - 1)
            .ok_or_else(|| invalid_path_err())?;
    }

    // Empty path appends directly at end of mainline.
    for node in game.moves.iter() {
        pos.play_unchecked(node.mv);
    }
    let san = SanPlus::from_move(pos, mv).to_string();
    game.moves.push(PgnNode {
        san,
        mv,
        comments: comment.into_iter().collect(),
        nags: nag.into_iter().collect(),
        variations: Vec::new(),
    });
    Ok(vec![(0, game.moves.len() - 1)])
}

/// Attaches a sanitized comment string to a mainline move index (`0`-based ply).
pub fn attach_comment(game: &mut PgnGame, ply: usize, comment: &str) -> Result<(), AppError> {
    let cleaned = comment.replace(['{', '}', '\0'], " ").trim().to_owned();
    if cleaned.is_empty() {
        return Ok(());
    }
    let node = game.moves.get_mut(ply).ok_or_else(|| invalid_path_err())?;
    node.comments.push(cleaned);
    Ok(())
}

/// Attaches a standard PGN Numeric Annotation Glyph (`$1` = `!`, `$2` = `?`, `$3` = `!!`, `$4` = `??`).
pub fn attach_nag(game: &mut PgnGame, ply: usize, nag: u8) -> Result<(), AppError> {
    let node = game.moves.get_mut(ply).ok_or_else(|| invalid_path_err())?;
    if !node.nags.contains(&nag) {
        node.nags.push(nag);
    }
    Ok(())
}

/// Formats a complete annotated PGN including nested variations, comments, NAGs, and roster tags.
#[must_use]
pub fn export_annotated_pgn(roster: &SevenTagRoster, game: &PgnGame) -> String {
    let mut out = String::new();
    let _ = writeln!(out, "[Event \"{}\"]", escape_tag(&roster.event));
    let _ = writeln!(out, "[Site \"{}\"]", escape_tag(&roster.site));
    let _ = writeln!(out, "[Date \"{}\"]", escape_tag(&roster.date));
    let _ = writeln!(out, "[Round \"{}\"]", escape_tag(&roster.round));
    let _ = writeln!(out, "[White \"{}\"]", escape_tag(&roster.white));
    let _ = writeln!(out, "[Black \"{}\"]", escape_tag(&roster.black));
    let _ = writeln!(out, "[Result \"{}\"]", escape_tag(&roster.result));
    let _ = writeln!(out);

    let mut movetext = String::new();
    for c in &game.leading_comments {
        let _ = write!(movetext, "{{{}}} ", c.replace(['{', '}'], " "));
    }
    write_branch(&mut movetext, &game.initial_position, &game.moves, 0, true);
    let _ = write!(movetext, "{}", roster.result);
    out.push_str(movetext.trim_end());
    out.push('\n');
    out
}

fn write_branch(
    out: &mut String,
    start_pos: &Chess,
    nodes: &[PgnNode],
    depth: usize,
    force_number: bool,
) {
    if depth > MAX_RAV_DEPTH {
        return;
    }
    let mut pos = start_pos.clone();
    let mut need_num = force_number;
    for node in nodes {
        let fullmove = pos.fullmoves().get();
        if pos.turn() == shakmaty::Color::White {
            let _ = write!(out, "{fullmove}. ");
        } else if need_num {
            let _ = write!(out, "{fullmove}... ");
        }
        need_num = false;

        let _ = write!(out, "{} ", node.san);
        for &nag in &node.nags {
            let _ = write!(out, "${nag} ");
        }
        for c in &node.comments {
            let _ = write!(out, "{{{}}} ", c.replace(['{', '}'], " "));
        }
        for var in &node.variations {
            out.push('(');
            write_branch(out, &pos, var, depth + 1, true);
            if out.ends_with(' ') {
                out.pop();
            }
            out.push_str(") ");
            need_num = true;
        }
        pos.play_unchecked(node.mv);
    }
}

/// Formats optional clock/eval metadata tags for PGN comments (e.g., `[%clk 0:04:58] [%eval 0.42]`).
#[must_use]
pub fn format_move_annotation_tag(clock_ms: Option<u64>, eval_cp: Option<i32>) -> Option<String> {
    let mut parts = Vec::new();
    if let Some(ms) = clock_ms {
        let total_s = ms / 1000;
        let h = total_s / 3600;
        let m = (total_s % 3600) / 60;
        let s = total_s % 60;
        parts.push(format!("[%%clk {h}:{m:02}:{s:02}]"));
    }
    if let Some(cp) = eval_cp {
        parts.push(format!("[%%eval {:.2}]", f64::from(cp) / 100.0));
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join(" "))
    }
}

fn escape_tag(raw: &str) -> String {
    raw.replace('\\', "\\\\").replace('"', "\\\"")
}

fn invalid_path_err() -> AppError {
    AppError::new(
        ErrorCode::InvalidPgn,
        ErrorCategory::Validation,
        "Could not locate that move or sideline in the game tree.",
        false,
        "invalid variation path",
    )
}
