//! Bundled offline legal notices, source links, and EU AI Act Art. 50 copy (`RULE-12`, `ACT-063`).
//!
//! Never loads external network resources or web fonts.

/// Canonical public source repository URL required by `AGPL-3.0-or-later` and Settings/About.
pub const SOURCE_REPO_URL: &str = "https://github.com/ogdrinkscoffee/Levi-s-Castle";

/// Mandatory EU AI Act Article 50 transparency disclosure for AI opponents & analysis.
pub const EU_AI_ACT_DISCLOSURE: &str =
    "You are playing against an AI chess model (Maia-3 / Stockfish 19), not a human.";

/// Concise license & source summary displayed inside Settings -> Legal & Licenses.
pub const LICENSE_SUMMARY: &str = "\
Levi's Castle is free, open-source software licensed under GNU AGPL-3.0-or-later \
(desktop iced shell uses MIT-compatible components; shakmaty & Stockfish 19 use GPL-3.0-or-later).\n\n\
The complete license text is included in the repository LICENSE file and at:\n\
https://github.com/ogdrinkscoffee/Levi-s-Castle";

/// Offline-bundled Privacy Policy summary (`docs/SECURITY_AND_COMPLIANCE.md` §C).
pub const PRIVACY_POLICY_TEXT: &str = "\
Privacy Policy:\n\
• Games, move reviews, puzzles, openings progress, and settings stay saved on your device.\n\
• Zero user accounts, zero analytics SDKs, zero telemetry, zero ads, and zero cloud sync.\n\
• You can export your games or reset your game data at any time inside Settings.";

/// Offline-bundled Terms of Service summary.
pub const TERMS_OF_SERVICE_TEXT: &str = "\
Terms of Use:\n\
• Provided 'AS IS' without warranty under the terms of AGPL-3.0-or-later.\n\
• Neural models (Maia-3 5m fp16) and chess engines (Stockfish 19) act as AI analysis and sparring tools.\n\
• Locally imported puzzle and opening packs remain subject to their verified upstream licenses (e.g., CC0-1.0).";

/// Offline-bundled Third-Party Notices summary (`THIRD_PARTY_NOTICES.md`).
pub const THIRD_PARTY_NOTICES_SUMMARY: &str = "\
Core Libraries, Engines & Weights:\n\
• shakmaty 0.31.0 (GPL-3.0-or-later)\n\
• iced 0.14.0 (MIT)\n\
• rusqlite >= 0.41 / libsqlite3-sys >= 0.39.0 (MIT / SQLite Public Domain)\n\
• zip >= 9.0.5 (MIT), blake3 >= 1.8.9 (CC0-1.0 OR Apache-2.0), sha2 (MIT OR Apache-2.0)\n\
• Stockfish 19 (GPL-3.0-or-later)\n\
• ONNX Runtime / ort =2.0.0-rc.15 (MIT OR Apache-2.0)\n\
• Maia-3 5m fp16 weights (maia3-5m.fp16.onnx, AGPL-3.0 · CSSLab/maia3 & bqrio/maia3-onnx)\n\
• Crescent-finial Staunton piece SVGs derived from lichess-org/lila cburnett set (GPL-2.0-or-later / CC-BY-SA-4.0)";
