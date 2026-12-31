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
   - `maia3-5m.fp16.onnx` (`expectedBytes: 10755531`, `sha256: ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa`, `upstream_license: AGPL-3.0`) is verified directly from the bundled asset in `preview-web/public/maia3/maia3-5m.fp16.onnx` and pinned with `"enabled": true`.
   - Zero fake placeholder hashes: download/import always validates exact byte length and SHA-256 before loading.
   - Zero fake Maia-3 replies: if weights are missing or corrupt on a target, UI honestly falls back or notifies the player without fabricating neural moves.
5. **Unverified Puzzles & Openings (`Q12`/`Q13`):** Do NOT invent unverified puzzles or opening lines. Ship real schemas, parsers, Glicko-2 math, SM-2 lite spaced-repetition engine, and SHA-256 pack loader, plus either a tiny programmatically verified classic set or an honest empty state (`Blocked (Manual)`) awaiting real CC0 Lichess packs.
6. **Out-of-Scope `N/A` Subsystems:** Cloud accounts/sync backends (`ACT-087`), BFF/Passkeys (`ACT-049`), REST `/api/v1` (`ACT-085`), cloud LLM/RAG (`ACT-088`), PCI DSS 4.0, third-party remote web UI registries (`ACT-031`/`ACT-057`/`ACT-084`), Apple Liquid Glass, Fluent 2, and Spline 3D are explicitly marked `N/A` with Phase 2 traceability.

## Consequences

- **Positive:** True offline privacy, minimal attack surface, zero cloud dependencies, and instant Maia-3 browser inference backed by the verified bundled `maia3-5m.fp16.onnx` manifest entry (`10,755,531` bytes, `enabled: true`).
- **Negative / Trade-offs:** Cross-device cloud sync is out of scope in `v1.0`. Native Desktop (`crates/engine-host/src/engines/maia3.rs`) and Android (`Maia3PackManager.kt`) ONNX tensor inference remain unverified/incomplete until `ort`/`onnxruntime-android` tensor bindings and native builds run locally.
- **Verification / Follow-up:** `scripts/check_docs.py` validates `assets/models/manifest.json` JSON integrity and enforces zero accidental cloud-backend leaks in active documentation.
