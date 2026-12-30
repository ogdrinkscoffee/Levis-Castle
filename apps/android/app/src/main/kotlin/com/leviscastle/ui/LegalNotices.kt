package com.leviscastle.ui

/**
 * Bundled offline legal notices, Source links, and EU AI Act Art. 50 copy (`ACT-063`, `ACT-036`).
 * Zero external network calls or web fonts.
 */
object LegalNotices {
    const val SOURCE_REPO_URL = "https://github.com/ogdrinkscoffee/Levi-s-Castle"

    const val EU_AI_ACT_DISCLOSURE =
        "You are playing against an AI chess model (Maia-3 / Stockfish 19), not a human."

    const val LICENSE_SUMMARY =
        "Levi's Castle is free, open-source software licensed under AGPL-3.0-or-later " +
            "(Jetpack Compose / Material 3 & ONNX Runtime use Apache-2.0 / MIT; shakmaty & Stockfish 19 use GPL-3.0-or-later).\n\n" +
            "Full source code: https://github.com/ogdrinkscoffee/Levi-s-Castle\n" +
            "Release Gate Notice: The verbatim FSF GNU AGPLv3 text in /LICENSE remains Blocked (Manual) " +
            "for release packaging and must be fetched before public binary distribution."

    const val PRIVACY_POLICY_TEXT =
        "Local-First Privacy Policy (Zero Tracking):\n" +
            "- Games, move reviews, puzzles, openings progress, and settings stay strictly on your device in Room/SQLite.\n" +
            "- Zero Firebase, zero user accounts, zero analytics SDKs, zero telemetry, zero ads, and zero cloud sync.\n" +
            "- Android Auto Backup and device-to-device transfer are disabled (allowBackup=false).\n" +
            "- Redacted diagnostic exports strictly exclude file paths, usernames, engine stderr, and PGN contents.\n" +
            "- You can export all games/data or erase all local storage at any time inside Settings."

    const val TERMS_OF_SERVICE_TEXT =
        "Terms of Use:\n" +
            "- Provided 'AS IS' without warranty under AGPL-3.0-or-later.\n" +
            "- Neural models (Maia-3 5m) and engines (Stockfish 19) act as AI analysis and sparring tools.\n" +
            "- Locally imported puzzle and opening packs remain subject to their verified upstream licenses (e.g., CC0-1.0)."

    const val THIRD_PARTY_NOTICES_SUMMARY =
        "Core Libraries & Runtimes:\n" +
            "- shakmaty 0.31.0 (GPL-3.0-or-later)\n" +
            "- Stockfish 19 (GPL-3.0-or-later, in-process JNI bridge)\n" +
            "- ONNX Runtime Android 1.31.1 (MIT)\n" +
            "- Room 2.7.0 / Jetpack Compose BOM 2026.12.00 / Material 3 1.5.0 (Apache-2.0)\n" +
            "- Maia-3 5m weights: Blocked (Manual) until official SHA-256 & weight license are verified."
}
