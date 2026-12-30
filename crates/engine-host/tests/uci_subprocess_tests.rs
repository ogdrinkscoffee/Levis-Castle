//! Cross-platform live mocked UCI subprocess test harness (`ACT-101`).
//!
//! Strictly confined to `crates/engine-host/tests/` (`RULE-03` — zero test doubles in `src/`).
//! Compiles a tiny standalone Rust mock UCI binary using `rustc` so it works identically on
//! Linux, Windows, and macOS even under `StockfishRunner`'s `Command::env_clear()` isolation.
//! Uses `?` error propagation (zero `.unwrap()`, `.expect()`, or `panic!()`).

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use chess_core::StrengthSelection;
use engine_host::engines::{StockfishRunner, StockfishSearchParams};
use engine_host::error::{HostError, HostErrorCode};
use engine_host::timeouts::EngineTimeoutsConfig;

const START_FEN: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
// Valid legal FEN used as sentinel in our mock UCI binary to trigger a simulated timeout hang.
const HANG_TRIGGER_FEN: &str = "8/8/8/8/8/8/4K3/4k2R w - - 0 1";

const MOCK_UCI_BIN_SOURCE: &str = r#"
use std::io::{self, BufRead, Write};
use std::thread;
use std::time::Duration;

fn main() {
    let env_count = std::env::vars_os().count();
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    let mut stderr = io::stderr();
    let mut should_hang = false;

    // Emit >64 KiB on stderr during startup to confirm StockfishRunner uses Stdio::null()
    // and never deadlocks waiting on an unread OS stderr pipe.
    let noise = vec![b's'; 70 * 1024];
    let _ = stderr.write_all(&noise);
    let _ = stderr.flush();

    for line_res in stdin.lock().lines() {
        let Ok(line) = line_res else { break };
        let trimmed = line.trim();
        if trimmed == "uci" {
            let _ = writeln!(stdout, "id name MockUciHarness env_count={env_count}");
            let _ = writeln!(stdout, "uciok");
            let _ = stdout.flush();
        } else if trimmed == "isready" {
            let _ = writeln!(stdout, "readyok");
            let _ = stdout.flush();
        } else if trimmed.starts_with("position fen ") {
            should_hang = trimmed.contains("4k2R");
        } else if trimmed.starts_with("go") {
            if should_hang {
                // Sleep past the test timeout until runner sends stop/quit or kills process.
                thread::sleep(Duration::from_secs(5));
                break;
            } else if env_count == 0 {
                let _ = writeln!(stdout, "info depth 10 score cp 42 pv e2e4 e7e5");
                let _ = writeln!(stdout, "bestmove e2e4 ponder e7e5");
                let _ = stdout.flush();
            } else {
                // Fail closed if env_clear() was ever bypassed!
                let _ = writeln!(stdout, "bestmove (none)");
                let _ = stdout.flush();
            }
        } else if trimmed == "quit" {
            break;
        }
    }
}
"#;

struct TempHarnessDir(PathBuf);

impl TempHarnessDir {
    fn new(tag: &str) -> Result<Self, HostError> {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = env::temp_dir().join(format!("levis_castle_uci_{tag}_{nanos}"));
        fs::create_dir_all(&dir).map_err(|_| {
            HostError::new(HostErrorCode::IoFailure, "failed creating temp harness dir", false, "tmp")
        })?;
        Ok(Self(dir))
    }

    fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempHarnessDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn compile_mock_uci_binary(dir: &Path) -> Result<PathBuf, HostError> {
    let src_path = dir.join("mock_uci.rs");
    let exe_name = if cfg!(windows) {
        "mock_uci.exe"
    } else {
        "mock_uci"
    };
    let bin_path = dir.join(exe_name);
    fs::write(&src_path, MOCK_UCI_BIN_SOURCE).map_err(|_| {
        HostError::new(HostErrorCode::IoFailure, "failed writing mock uci source", false, "src")
    })?;

    let rustc = env::var_os("RUSTC").unwrap_or_else(|| "rustc".into());
    let status = Command::new(rustc)
        .arg(&src_path)
        .arg("-O")
        .arg("-o")
        .arg(&bin_path)
        .status()
        .map_err(|_| {
            HostError::new(HostErrorCode::EngineFailure, "failed invoking rustc", false, "rustc")
        })?;

    if !status.success() {
        return Err(HostError::new(
            HostErrorCode::EngineFailure,
            "rustc failed compiling mock uci harness",
            false,
            "rustc status",
        ));
    }
    Ok(bin_path)
}

#[test]
fn stockfish_runner_subprocess_env_clear_stderr_null_search_eval_and_timeout() -> Result<(), HostError> {
    let harness_dir = TempHarnessDir::new("subproc")?;
    let bin_path = compile_mock_uci_binary(harness_dir.path())?;

    let timeouts = EngineTimeoutsConfig {
        stockfish_command_timeout: Duration::from_millis(350),
        stockfish_stop_grace: Duration::from_millis(120),
        ..EngineTimeoutsConfig::default()
    };

    // 1. Handshake succeeds with stripped env and >64 KiB stderr ignored safely via Stdio::null().
    let mut runner = StockfishRunner::spawn(&bin_path, timeouts)?;

    // 2. Search returns parsed bestmove & ponder move.
    let best = runner.search_position(
        START_FEN,
        StockfishSearchParams {
            strength: StrengthSelection::Elo(1500),
            depth: Some(10),
            movetime_ms: Some(100),
            hash_mb: 32,
            threads: 1,
        },
    )?;
    assert_eq!(best.best_move, "e2e4");
    assert_eq!(best.ponder.as_deref(), Some("e7e5"));

    // 3. Evaluate position captures depth and centipawn score.
    let eval = runner.evaluate_position(START_FEN, 10, Some(100), 32, 1)?;
    assert_eq!(eval.best_move, "e2e4");
    assert_eq!(eval.score_cp, Some(42));
    assert_eq!(eval.depth, 10);

    // 4. Hung engine command aborts cleanly at deadline and kills/reaps subprocess without hanging.
    let err = runner
        .search_position(HANG_TRIGGER_FEN, StockfishSearchParams::default())
        .err()
        .ok_or_else(|| {
            HostError::new(
                HostErrorCode::EngineFailure,
                "expected timeout error from hung mock uci process",
                false,
                "missing timeout err",
            )
        })?;
    assert_eq!(err.code, HostErrorCode::EngineFailure);

    Ok(())
}
