//! Bundled offline legal notices, Source links, and EU AI Act Art. 50 copy (`RULE-12`, `ACT-063`).
//!
//! Never loads external network resources or web fonts. Notes honestly where verbatim
//! external text (`/LICENSE` FSF AGPLv3) remains `Blocked (Manual)` for release verification.

/// Canonical public source repository URL required by `AGPL-3.0-or-later` and Settings/About.
pub const SOURCE_REPO_URL: &str = "https://github.com/ogdrinkscoffee/Levi-s-Castle";

/// Mandatory EU AI Act Article 50 transparency disclosure for AI opponents & analysis.
pub const EU_AI_ACT_DISCLOSURE: &str =
    "You are playing against an AI chess model (Maia-3 / Stockfish 19), not a human.";

/// Concise license & source summary displayed inside Settings -> Legal & Licenses.
pub const LICENSE_SUMMARY: &str = "\
Levi's Castle is free, open-source software licensed under AGPL-3.0-or-later \
(desktop iced shell uses MIT-compatible components; shakmaty & Stockfish 19 use GPL-3.0-or-later).\n\n\
Full source code is published at: https://github.com/ogdrinkscoffee/Levi-s-Castle\n\
Release Gate Notice: The verbatim FSF GNU AGPLv3 text in /LICENSE remains Blocked (Manual) \
for release packaging and must be fetched before public binary distribution.";

/// Offline-bundled Privacy Policy summary (`docs/SECURITY_AND_COMPLIANCE.md` §C).
pub const PRIVACY_POLICY_TEXT: &str = "\
Local-First Privacy Policy (Zero Tracking):\n\
• Games, move reviews, puzzles, openings progress, and settings stay strictly on your device in SQLite.\n\
• Zero user accounts, zero analytics SDKs, zero telemetry, zero ads, and zero cloud sync.\n\
• Redacted diagnostic exports strictly exclude file paths, usernames, engine stderr, and PGN contents.\n\
• You can export all games/data or wipe all local storage at any time inside Settings.";

/// Offline-bundled Terms of Service summary.
pub const TERMS_OF_SERVICE_TEXT: &str = "\
Terms of Use:\n\
• Provided 'AS IS' without warranty under the terms of AGPL-3.0-or-later.\n\
• Neural models (Maia-3 5m) and chess engines (Stockfish 19) act as AI analysis and sparring tools.\n\
• Locally imported puzzle and opening packs remain subject to their verified upstream licenses (e.g., CC0-1.0).";

/// Offline-bundled Third-Party Notices summary (`THIRD_PARTY_NOTICES.md`).
pub const THIRD_PARTY_NOTICES_SUMMARY: &str = "\
Core Libraries & Runtimes:\n\
• shakmaty 0.31.0 (GPL-3.0-or-later)\n\
• iced 0.14.0 (MIT)\n\
• rusqlite >= 0.41 / libsqlite3-sys >= 0.39.0 (MIT / SQLite Public Domain)\n\
• zip >= 9.0.5 (MIT), blake3 >= 1.8.9 (CC0-1.0 OR Apache-2.0), sha2 (MIT OR Apache-2.0)\n\
• Stockfish 19 (GPL-3.0-or-later)\n\
• ONNX Runtime / ort =2.0.0-rc.15 (MIT OR Apache-2.0)\n\
• Maia-3 5m weights: Blocked (Manual) until official SHA-256 & weight license are verified.";
