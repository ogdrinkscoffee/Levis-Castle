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
        "Levi's Castle is free, open-source software licensed under GNU AGPL-3.0-or-later " +
            "(Jetpack Compose / Material 3 & ONNX Runtime use Apache-2.0 / MIT; shakmaty & Stockfish 19 use GPL-3.0-or-later).\n\n" +
            "The complete license text is included in the repository LICENSE file and at:\n" +
            "https://github.com/ogdrinkscoffee/Levi-s-Castle"

    const val PRIVACY_POLICY_TEXT =
        "Privacy Policy:\n" +
            "- Games, move reviews, puzzles, openings progress, and settings stay saved privately on your device.\n" +
            "- Zero user accounts, zero analytics SDKs, zero telemetry, zero ads, and zero cloud sync.\n" +
            "- Android Auto Backup and device-to-device transfer are disabled (allowBackup=false).\n" +
            "- You can export your games or erase all local game data at any time inside Settings."

    const val TERMS_OF_SERVICE_TEXT =
        "Terms of Use:\n" +
            "- Provided 'AS IS' without warranty under AGPL-3.0-or-later.\n" +
            "- Neural models (Maia-3 5m fp16) and chess engines (Stockfish 19) act as AI analysis and sparring tools.\n" +
            "- Locally imported puzzle and opening packs remain subject to their verified upstream licenses (e.g., CC0-1.0)."

    const val THIRD_PARTY_NOTICES_SUMMARY =
        "Core Libraries, Engines & Weights:\n" +
            "- shakmaty 0.31.0 (GPL-3.0-or-later)\n" +
            "- Stockfish 19 (GPL-3.0-or-later)\n" +
            "- ONNX Runtime Android 1.31.1 (MIT)\n" +
            "- Room 2.7.0 / Jetpack Compose BOM 2026.12.00 / Material 3 1.5.0 (Apache-2.0)\n" +
            "- Maia-3 5m fp16 weights (maia3-5m.fp16.onnx, AGPL-3.0 · CSSLab/maia3 & bqrio/maia3-onnx)\n" +
            "- Crescent-finial Staunton piece SVGs derived from lichess-org/lila cburnett set (GPL-2.0-or-later / CC-BY-SA-4.0)"
}
