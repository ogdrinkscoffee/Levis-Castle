//! Local chess engine runners (Stockfish 19 UCI subprocess + fail-closed Maia-3 session host).

pub mod maia3;
pub mod stockfish;

pub use maia3::{Maia3SessionConfig, Maia3SessionHost};
pub use stockfish::{
    MAX_UCI_LINE_BYTES, StockfishRunner, StockfishSearchParams, UciBestMove, UciEvaluation,
    build_stockfish_strength_commands, parse_uci_bestmove, parse_uci_info_score,
};
