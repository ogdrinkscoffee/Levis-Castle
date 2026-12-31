//! Supervised Stockfish 19 UCI subprocess runner (`RULE-05`, `RULE-06`, `RULE-07`, `ACT-068`).
//!
//! Spawns the configured local binary with:
//! - Cleared environment (`Command::env_clear()`), preventing ambient secret/PATH leakage.
//! - `Stdio::null()` on stderr so noisy child output (>64 KiB) can never deadlock OS pipes.
//! - Bounded line reading (`MAX_UCI_LINE_BYTES`) on a dedicated reader thread using channels
//!   so hard command deadlines and cancellation abort cleanly without blocking.
//! - Graceful `stop`/`quit` + grace window before forced kill and deterministic reap on `Drop`.

use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use chess_core::{EngineKind, StrengthSelection};

use crate::error::{HostError, HostErrorCode};
use crate::timeouts::EngineTimeoutsConfig;

/// Maximum permitted length in bytes for any single UCI protocol line (`RULE-07`).
pub const MAX_UCI_LINE_BYTES: usize = 8_192;

const MAX_FEN_INPUT_BYTES: usize = 256;
const MIN_HASH_MB: u16 = 16;
const MAX_HASH_MB: u16 = 2_048;
const MIN_THREADS: u8 = 1;
const MAX_THREADS: u8 = 64;

/// Parameters controlling a single Stockfish move search.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StockfishSearchParams {
    /// Target engine strength selection (`Elo(250..=3190)` or `Max`).
    pub strength: StrengthSelection,
    /// Optional fixed search depth (`1..=64`).
    pub depth: Option<u8>,
    /// Optional move-time budget in milliseconds.
    pub movetime_ms: Option<u64>,
    /// Transposition table size in MiB (clamped to `16..=2048`).
    pub hash_mb: u16,
    /// Search thread count (clamped to `1..=64`).
    pub threads: u8,
}

impl Default for StockfishSearchParams {
    fn default() -> Self {
        Self {
            strength: StrengthSelection::Elo(1500),
            depth: Some(12),
            movetime_ms: Some(1_000),
            hash_mb: 64,
            threads: 1,
        }
    }
}

/// Parsed UCI `bestmove` result.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UciBestMove {
    /// Selected move in UCI coordinate notation (e.g., `"e2e4"` or `"e7e8q"`).
    pub best_move: String,
    /// Optional predicted opponent reply.
    pub ponder: Option<String>,
}

/// Combined UCI position evaluation result from `info` and `bestmove` lines.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UciEvaluation {
    /// Best move returned by the engine.
    pub best_move: String,
    /// Optional predicted opponent reply.
    pub ponder: Option<String>,
    /// Highest reported search depth.
    pub depth: u8,
    /// Centipawn score from side-to-move perspective when not a mate score.
    pub score_cp: Option<i32>,
    /// Moves to mate from side-to-move perspective when a mate score was reported.
    pub mate_in: Option<i32>,
    /// Primary variation moves in UCI notation (bounded).
    pub pv: Vec<String>,
}

/// Builds deterministic UCI `setoption` strength commands for a normalized [`StrengthSelection`].
///
/// - `Max`: disables `UCI_LimitStrength` and sets `Skill Level 20`.
/// - `Elo(1320..=3190)`: enables `UCI_LimitStrength` with exact `UCI_Elo`.
/// - `Elo(250..=1319)`: maps linearly onto Stockfish `Skill Level 0..=6` because upstream
///   Stockfish `UCI_Elo` bottoms out at `1320`.
#[must_use]
pub fn build_stockfish_strength_commands(strength: StrengthSelection) -> Vec<String> {
    match strength {
        StrengthSelection::Max => vec![
            "setoption name UCI_LimitStrength value false".to_owned(),
            "setoption name Skill Level value 20".to_owned(),
        ],
        StrengthSelection::Elo(raw_elo) => {
            let clamped = raw_elo.clamp(
                chess_core::STOCKFISH_ELO_MIN,
                chess_core::STOCKFISH_ELO_MAX,
            );
            if clamped < 1_320 {
                // Smoothly map 250..=1319 onto Skill Level 0..=6.
                let span = 1_320u32.saturating_sub(u32::from(chess_core::STOCKFISH_ELO_MIN));
                let offset = u32::from(clamped).saturating_sub(u32::from(chess_core::STOCKFISH_ELO_MIN));
                let skill = ((offset.saturating_mul(6)) / span.max(1)).min(6);
                vec![
                    "setoption name UCI_LimitStrength value false".to_owned(),
                    format!("setoption name Skill Level value {skill}"),
                ]
            } else {
                vec![
                    "setoption name UCI_LimitStrength value true".to_owned(),
                    format!("setoption name UCI_Elo value {clamped}"),
                ]
            }
        }
    }
}

/// Parses a single UCI `bestmove` line with strict length and token validation.
///
/// Returns `Ok(None)` for non-`bestmove` lines, and `Err` for oversized lines,
/// malformed tokens, or `bestmove (none)`.
pub fn parse_uci_bestmove(line: &str) -> Result<Option<UciBestMove>, HostError> {
    if line.len() > MAX_UCI_LINE_BYTES {
        return Err(HostError::new(
            HostErrorCode::EngineFailure,
            "Engine output exceeded safe size limit.",
            false,
            "uci line exceeds MAX_UCI_LINE_BYTES",
        ));
    }
    let trimmed = line.trim();
    if !trimmed.starts_with("bestmove ") {
        return Ok(None);
    }
    let mut parts = trimmed.split_whitespace();
    let _keyword = parts.next();
    let mv = parts.next().ok_or_else(|| {
        HostError::new(
            HostErrorCode::EngineFailure,
            "Engine returned an incomplete bestmove line.",
            true,
            "missing bestmove token",
        )
    })?;
    if mv == "(none)" || mv == "0000" {
        return Err(HostError::new(
            HostErrorCode::EngineFailure,
            "Engine reported no legal move for this position.",
            false,
            "bestmove none",
        ));
    }
    if !is_valid_uci_move_token(mv) {
        return Err(HostError::new(
            HostErrorCode::EngineFailure,
            "Engine returned an unreadable move notation.",
            true,
            "invalid bestmove token",
        ));
    }

    let mut ponder = None;
    if let Some(next_kw) = parts.next()
        && next_kw == "ponder"
        && let Some(p_tok) = parts.next()
        && is_valid_uci_move_token(p_tok)
    {
        ponder = Some(p_tok.to_owned());
    }

    Ok(Some(UciBestMove {
        best_move: mv.to_owned(),
        ponder,
    }))
}

/// Parses depth, centipawn/mate score, and optional PV from a UCI `info` line.
///
/// Returns `(depth, score_cp, mate_in, pv)` or `None` if the line is not an `info` line
/// containing a `score`.
#[must_use]
pub fn parse_uci_info_score(line: &str) -> Option<(u8, Option<i32>, Option<i32>, Vec<String>)> {
    if line.len() > MAX_UCI_LINE_BYTES {
        return None;
    }
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.first().copied() != Some("info") {
        return None;
    }

    let mut depth: u8 = 0;
    let mut score_cp: Option<i32> = None;
    let mut mate_in: Option<i32> = None;
    let mut pv: Vec<String> = Vec::new();

    let mut i = 1usize;
    while i < tokens.len() {
        match tokens[i] {
            "depth" => {
                if let Some(v) = tokens.get(i + 1).and_then(|s| s.parse::<u8>().ok()) {
                    depth = v;
                    i += 2;
                    continue;
                }
            }
            "score" => {
                if let (Some(kind), Some(raw_val)) = (tokens.get(i + 1), tokens.get(i + 2)) {
                    if let Ok(parsed) = raw_val.parse::<i32>() {
                        if *kind == "cp" {
                            score_cp = Some(parsed);
                            mate_in = None;
                            i += 3;
                            continue;
                        } else if *kind == "mate" {
                            mate_in = Some(parsed);
                            score_cp = None;
                            i += 3;
                            continue;
                        }
                    }
                }
            }
            "pv" => {
                for tok in tokens.iter().skip(i + 1).take(16) {
                    if is_valid_uci_move_token(tok) {
                        pv.push((*tok).to_owned());
                    } else {
                        break;
                    }
                }
                break;
            }
            _ => {}
        }
        i += 1;
    }

    if score_cp.is_some() || mate_in.is_some() {
        Some((depth, score_cp, mate_in, pv))
    } else {
        None
    }
}

fn is_valid_uci_move_token(tok: &str) -> bool {
    let bytes = tok.as_bytes();
    if bytes.len() != 4 && bytes.len() != 5 {
        return false;
    }
    let is_file = |b: u8| matches!(b, b'a'..=b'h');
    let is_rank = |b: u8| matches!(b, b'1'..=b'8');
    let promo_ok = bytes.len() == 4 || matches!(bytes[4], b'q' | b'r' | b'b' | b'n');
    is_file(bytes[0]) && is_rank(bytes[1]) && is_file(bytes[2]) && is_rank(bytes[3]) && promo_ok
}

fn validate_single_line(input: &str, max_bytes: usize) -> Result<(), HostError> {
    if input.is_empty()
        || input.len() > max_bytes
        || input.contains('\n')
        || input.contains('\r')
        || input.contains('\0')
    {
        return Err(HostError::new(
            HostErrorCode::InvalidInput,
            "Invalid chess position or engine command.",
            false,
            "uci input failed validation",
        ));
    }
    Ok(())
}

/// Messages produced by the dedicated stdout reader thread.
enum ReaderEvent {
    Line(String),
    Oversized,
    Eof,
    Error,
}

/// Supervised local Stockfish 19 subprocess runner over stdin/stdout UCI pipes.
pub struct StockfishRunner {
    child: Child,
    stdin: Option<ChildStdin>,
    rx: Receiver<ReaderEvent>,
    reader_thread: Option<JoinHandle<()>>,
    timeouts: EngineTimeoutsConfig,
    last_used: Instant,
    terminated: bool,
}

impl StockfishRunner {
    /// Spawns a Stockfish-compatible UCI subprocess with stripped environment and `Stdio::null()` stderr,
    /// then completes the `uci` / `uciok` and `isready` / `readyok` handshake within the command deadline.
    pub fn spawn(binary_path: &Path, timeouts: EngineTimeoutsConfig) -> Result<Self, HostError> {
        if !binary_path.is_file() {
            return Err(HostError::new(
                HostErrorCode::NotFound,
                "Stockfish executable was not found at the selected location.",
                false,
                "stockfish binary missing",
            ));
        }

        let mut child = Command::new(binary_path)
            .env_clear()
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| {
                HostError::new(
                    HostErrorCode::EngineFailure,
                    "Could not start the chess engine process.",
                    false,
                    "spawn failed",
                )
            })?;

        let stdin = child.stdin.take().ok_or_else(|| {
            let _ = child.kill();
            let _ = child.wait();
            HostError::new(
                HostErrorCode::EngineFailure,
                "Could not open input stream to the chess engine.",
                false,
                "missing child stdin",
            )
        })?;
        let stdout = child.stdout.take().ok_or_else(|| {
            let _ = child.kill();
            let _ = child.wait();
            HostError::new(
                HostErrorCode::EngineFailure,
                "Could not open output stream from the chess engine.",
                false,
                "missing child stdout",
            )
        })?;

        let (tx, rx) = mpsc::channel();
        let reader_thread = thread::Builder::new()
            .name("stockfish-uci-reader".to_owned())
            .spawn(move || {
                let mut reader = BufReader::new(stdout);
                let mut buf: Vec<u8> = Vec::with_capacity(256);
                loop {
                    buf.clear();
                    match read_bounded_line(&mut reader, &mut buf, MAX_UCI_LINE_BYTES) {
                        Ok(BoundedLine::Eof) => {
                            let _ = tx.send(ReaderEvent::Eof);
                            break;
                        }
                        Ok(BoundedLine::Oversized) => {
                            let _ = tx.send(ReaderEvent::Oversized);
                            break;
                        }
                        Ok(BoundedLine::Line) => {
                            let text = String::from_utf8_lossy(&buf).into_owned();
                            if tx.send(ReaderEvent::Line(text)).is_err() {
                                break;
                            }
                        }
                        Err(_) => {
                            let _ = tx.send(ReaderEvent::Error);
                            break;
                        }
                    }
                }
            })
            .map_err(|_| {
                let _ = child.kill();
                let _ = child.wait();
                HostError::new(
                    HostErrorCode::EngineFailure,
                    "Could not start the engine reader thread.",
                    false,
                    "reader thread spawn failed",
                )
            })?;

        let mut runner = Self {
            child,
            stdin: Some(stdin),
            rx,
            reader_thread: Some(reader_thread),
            timeouts,
            last_used: Instant::now(),
            terminated: false,
        };

        runner.send_line("uci")?;
        runner.wait_for_token("uciok", runner.timeouts.stockfish_command_timeout)?;
        runner.send_line("isready")?;
        runner.wait_for_token("readyok", runner.timeouts.stockfish_command_timeout)?;
        runner.last_used = Instant::now();
        Ok(runner)
    }

    /// Searches `fen` with the requested strength and resource caps, returning the best move.
    pub fn search_position(
        &mut self,
        fen: &str,
        params: StockfishSearchParams,
    ) -> Result<UciBestMove, HostError> {
        let eval = self.run_search_internal(fen, params)?;
        Ok(UciBestMove {
            best_move: eval.best_move,
            ponder: eval.ponder,
        })
    }

    /// Evaluates `fen` at full strength for post-game review, capturing depth, score, and PV.
    pub fn evaluate_position(
        &mut self,
        fen: &str,
        depth: u8,
        movetime_ms: Option<u64>,
        hash_mb: u16,
        threads: u8,
    ) -> Result<UciEvaluation, HostError> {
        self.run_search_internal(
            fen,
            StockfishSearchParams {
                strength: StrengthSelection::Max,
                depth: Some(depth.clamp(1, 64)),
                movetime_ms,
                hash_mb,
                threads,
            },
        )
    }

    /// Sends a cooperative `stop` command if the process is still alive.
    pub fn force_stop(&mut self) {
        if !self.terminated {
            let _ = self.send_line("stop");
        }
    }

    /// Returns `true` when the runner has been idle longer than `stockfish_idle_unload`.
    #[must_use]
    pub fn is_idle_expired(&self) -> bool {
        self.terminated || self.last_used.elapsed() >= self.timeouts.stockfish_idle_unload
    }

    fn run_search_internal(
        &mut self,
        fen: &str,
        params: StockfishSearchParams,
    ) -> Result<UciEvaluation, HostError> {
        if self.terminated {
            return Err(HostError::new(
                HostErrorCode::EngineFailure,
                "Chess engine session is closed.",
                true,
                "runner already terminated",
            ));
        }
        validate_single_line(fen, MAX_FEN_INPUT_BYTES)?;
        let normalized = params
            .strength
            .normalize(EngineKind::Stockfish19)
            .map_err(HostError::from)?;
        let hash_mb = params.hash_mb.clamp(MIN_HASH_MB, MAX_HASH_MB);
        let threads = params.threads.clamp(MIN_THREADS, MAX_THREADS);

        self.send_line(&format!("setoption name Hash value {hash_mb}"))?;
        self.send_line(&format!("setoption name Threads value {threads}"))?;
        for cmd in build_stockfish_strength_commands(normalized) {
            self.send_line(&cmd)?;
        }
        self.send_line("isready")?;
        self.wait_for_token("readyok", self.timeouts.stockfish_command_timeout)?;

        self.send_line(&format!("position fen {fen}"))?;
        let go_cmd = build_go_command(params.depth, params.movetime_ms);
        self.send_line(&go_cmd)?;

        let deadline = Instant::now() + self.timeouts.stockfish_command_timeout;
        let mut best_depth: u8 = 0;
        let mut score_cp: Option<i32> = None;
        let mut mate_in: Option<i32> = None;
        let mut pv: Vec<String> = Vec::new();

        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                self.abort_and_reap();
                return Err(HostError::new(
                    HostErrorCode::EngineFailure,
                    "Chess engine took too long to respond and was stopped.",
                    true,
                    "uci search deadline exceeded",
                ));
            }
            match self.rx.recv_timeout(remaining) {
                Ok(ReaderEvent::Line(line)) => {
                    if let Some((d, cp, mate, line_pv)) = parse_uci_info_score(&line)
                        && d >= best_depth
                    {
                        best_depth = d;
                        score_cp = cp;
                        mate_in = mate;
                        if !line_pv.is_empty() {
                            pv = line_pv;
                        }
                    }
                    if let Some(bm) = parse_uci_bestmove(&line)? {
                        self.last_used = Instant::now();
                        return Ok(UciEvaluation {
                            best_move: bm.best_move,
                            ponder: bm.ponder,
                            depth: best_depth,
                            score_cp,
                            mate_in,
                            pv,
                        });
                    }
                }
                Ok(ReaderEvent::Oversized) => {
                    self.abort_and_reap();
                    return Err(HostError::new(
                        HostErrorCode::EngineFailure,
                        "Engine output exceeded safe size limit.",
                        false,
                        "oversized uci line",
                    ));
                }
                Ok(ReaderEvent::Eof | ReaderEvent::Error) | Err(RecvTimeoutError::Disconnected) => {
                    self.abort_and_reap();
                    return Err(HostError::new(
                        HostErrorCode::EngineFailure,
                        "Chess engine stopped unexpectedly.",
                        true,
                        "uci stdout closed",
                    ));
                }
                Err(RecvTimeoutError::Timeout) => {
                    self.abort_and_reap();
                    return Err(HostError::new(
                        HostErrorCode::EngineFailure,
                        "Chess engine took too long to respond and was stopped.",
                        true,
                        "uci search timeout",
                    ));
                }
            }
        }
    }

    fn send_line(&mut self, line: &str) -> Result<(), HostError> {
        validate_single_line(line, MAX_UCI_LINE_BYTES)?;
        let stdin = self.stdin.as_mut().ok_or_else(|| {
            HostError::new(
                HostErrorCode::EngineFailure,
                "Chess engine input pipe is closed.",
                true,
                "stdin missing",
            )
        })?;
        stdin
            .write_all(line.as_bytes())
            .and_then(|()| stdin.write_all(b"\n"))
            .and_then(|()| stdin.flush())
            .map_err(|_| {
                HostError::new(
                    HostErrorCode::EngineFailure,
                    "Failed sending command to the chess engine.",
                    true,
                    "stdin write failed",
                )
            })
    }

    fn wait_for_token(&mut self, expected: &str, timeout: Duration) -> Result<(), HostError> {
        let deadline = Instant::now() + timeout;
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                self.abort_and_reap();
                return Err(HostError::new(
                    HostErrorCode::EngineFailure,
                    "Chess engine did not answer in time.",
                    true,
                    "handshake timeout",
                ));
            }
            match self.rx.recv_timeout(remaining) {
                Ok(ReaderEvent::Line(line)) => {
                    if line.trim() == expected {
                        return Ok(());
                    }
                }
                Ok(ReaderEvent::Oversized) => {
                    self.abort_and_reap();
                    return Err(HostError::new(
                        HostErrorCode::EngineFailure,
                        "Engine output exceeded safe size limit.",
                        false,
                        "oversized handshake line",
                    ));
                }
                Ok(ReaderEvent::Eof | ReaderEvent::Error)
                | Err(RecvTimeoutError::Disconnected)
                | Err(RecvTimeoutError::Timeout) => {
                    self.abort_and_reap();
                    return Err(HostError::new(
                        HostErrorCode::EngineFailure,
                        "Chess engine did not finish starting.",
                        true,
                        "handshake interrupted",
                    ));
                }
            }
        }
    }

    fn abort_and_reap(&mut self) {
        if self.terminated {
            return;
        }
        self.terminated = true;
        if let Some(mut stdin) = self.stdin.take() {
            let _ = stdin.write_all(b"stop\nquit\n");
            let _ = stdin.flush();
        }
        let deadline = Instant::now() + self.timeouts.stockfish_stop_grace;
        loop {
            match self.child.try_wait() {
                Ok(Some(_)) => break,
                Ok(None) if Instant::now() < deadline => {
                    thread::sleep(Duration::from_millis(15));
                }
                _ => {
                    let _ = self.child.kill();
                    let _ = self.child.wait();
                    break;
                }
            }
        }
        if let Some(handle) = self.reader_thread.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for StockfishRunner {
    fn drop(&mut self) {
        self.abort_and_reap();
    }
}

fn build_go_command(depth: Option<u8>, movetime_ms: Option<u64>) -> String {
    match (depth, movetime_ms) {
        (Some(d), Some(ms)) => format!("go depth {} movetime {}", d.clamp(1, 64), ms.clamp(10, 60_000)),
        (Some(d), None) => format!("go depth {}", d.clamp(1, 64)),
        (None, Some(ms)) => format!("go movetime {}", ms.clamp(10, 60_000)),
        (None, None) => "go depth 12".to_owned(),
    }
}

enum BoundedLine {
    Line,
    Oversized,
    Eof,
}

fn read_bounded_line<R: BufRead>(
    reader: &mut R,
    out: &mut Vec<u8>,
    limit: usize,
) -> std::io::Result<BoundedLine> {
    loop {
        let available = reader.fill_buf()?;
        if available.is_empty() {
            return Ok(if out.is_empty() {
                BoundedLine::Eof
            } else {
                BoundedLine::Line
            });
        }
        if let Some(pos) = available.iter().position(|&b| b == b'\n') {
            let slice = &available[..pos];
            if out.len().saturating_add(slice.len()) > limit {
                reader.consume(pos + 1);
                return Ok(BoundedLine::Oversized);
            }
            out.extend_from_slice(slice);
            reader.consume(pos + 1);
            return Ok(BoundedLine::Line);
        }
        let chunk_len = available.len();
        if out.len().saturating_add(chunk_len) > limit {
            reader.consume(chunk_len);
            return Ok(BoundedLine::Oversized);
        }
        out.extend_from_slice(available);
        reader.consume(chunk_len);
    }
}
