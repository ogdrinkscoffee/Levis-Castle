# `packages/core` — Pure Chess Domain & Rules (L0–L1, Phase 0 Skeleton)

- **Layer Rule (`RULE-08`):** Pure L0–L1 logic only. **Zero** DOM, WebView, Firebase, Express, or mobile-SDK imports.
- **Candidate Tier-A Dependencies (install later after audit):**
  - `chess.js` (`1.4.0` line, `BSD-2-Clause`) — chess rules, FEN/PGN parsing & move legality.
  - `js-chess-engine` (`MIT`, optional) — built-in bot opponent.
- **Puzzle Data Note:** Candidate puzzle source is a curated subset of the Lichess `CC0` puzzle DB — **always apply the first setup move in `Moves` before presenting the board to the player**.
- **Engine License Constraint:** Do **not** statically link GPL-licensed Stockfish into proprietary code. If added later, isolate as a separate UCI process/worker with GPL notice and source offer.
- **Status:** Phase 0 skeleton only — no code or dependencies installed yet.
