# ADR-0004: Local-First Storage, Zero Firebase, and Fail-Closed Model Packs

- **Status:** Accepted (Phase 2 Lock — Q4, Q12, Q13, Q30)
- **Date:** 2026-12-30
- **Owners:** Levi's Castle maintainers
- **Related specs / ACT IDs:** `chess.md`, `docs/SPEC.md`, `docs/SECURITY_AND_COMPLIANCE.md`, `ACT-049`, `ACT-074`, `ACT-085`, `ACT-087`, `ACT-088`

## Context

Levi's Castle is a private, offline, ad-free chess parlor with no forced login, no subscriptions, no cloud database, and no server-side LLM/RAG features. Prior template docs carried optional Firebase/Firestore, BFF/Passkey, REST `/api/v1`, and LLM/RAG sections, plus an unverified `maia3_5m.onnx` pack manifest.

## Options Considered

1. **Firebase/Firestore cloud sync:** Adds network dependencies, privacy footprint, Auth friction, and violates the zero-Firebase requirement.
2. **Placeholder SHA-256 hash or synthetic Maia-3 replies:** Violates `RULE-03` (zero fabricated data) and `SEC-09` (fail-closed integrity checks).
3. **Pure local-first SQLite/Room + unimplemented `SyncRepository` seam + fail-closed model manifest:** Keeps core functionality 100% offline with zero cloud lock-in, preserves a clean future sync boundary without speculative code, and refuses to load/download unverified ONNX weights.

## Decision

1. **Zero Firebase:** No Firebase Auth, Firestore, Hosting, `firebase.json`, `firestore.rules`, or `COOP`/`COEP` headers anywhere in the repository.
2. **Local Persistence:** Desktop uses **SQLite (`rusqlite >= 0.41`, `libsqlite3-sys >= 0.39.0`)**; Android uses **Room** (exact patch verified during `M2` Gradle lock). All persistence operations stay atomic/transactional with a clean **Erase All Local Data** action (`FR-012`) and PGN export.
3. **Future Sync Seam:** Define an intentionally unimplemented `SyncRepository` trait/interface seam only when `M1`/`M2` lands — zero network calls or speculative cloud backends.
4. **Fail-Closed Model Packs (`assets/models/manifest.json`):**
   - `maia3_5m.onnx` (`expectedBytes: 22550022`) ships with `"enabled": false` and `"sha256": null`.
   - Zero fake placeholder hashes. Download/import refuses to activate until the official upstream SHA-256 hash and weight distribution license are verified and pinned.
   - Zero fake Maia-3 replies: if `maia3_5m.onnx` is unavailable, UI clearly informs the user that Maia-3 weights are not installed/verified and lets them play Stockfish 19 or Pass & Play honestly.
5. **Unverified Puzzles & Openings (`Q12`/`Q13`):** Do NOT invent unverified puzzles or opening lines. Ship real schemas, parsers, Glicko-2 math, SM-2 lite spaced-repetition engine, and SHA-256 pack loader, plus either a tiny programmatically verified classic set or an honest empty state (`Blocked (Manual)`) awaiting real CC0 Lichess packs.
6. **Out-of-Scope `N/A` Subsystems:** Firebase/Firestore (`ACT-087`), BFF/Passkeys (`ACT-049`), REST `/api/v1` (`ACT-085`), LLM/RAG (`ACT-088`), PCI DSS 4.0, web UI registries (`@aceternity`/`@react-bits`, `ACT-031`/`ACT-057`/`ACT-084`), Apple Liquid Glass, Fluent 2, and Spline 3D are explicitly marked `N/A` with Phase 2 traceability.

## Consequences

- **Positive:** True offline privacy, minimal attack surface, zero cloud billing, zero supply-chain risk from unverified ONNX weights.
- **Negative / Trade-offs:** Cross-device sync is not available in v1.0. Users cannot download Maia-3 automatically until the upstream SHA-256 hash and license are pinned (`Blocked (Manual)`).
- **Verification / Follow-up:** `scripts/check_docs.py` verifies `assets/models/manifest.json` stays valid JSON with no fake SHA-256 and zero accidental `firestore.rules`/`firebase.json` references outside explicit non-goal statements.
