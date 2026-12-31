# ADR-0002: `AGPL-3.0-or-later` Licensing, `deny.toml` Policy, and iOS Deferral

- **Status:** Accepted (Phase 2 Lock — Q35)
- **Date:** 2026-12-30
- **Owners:** Levi's Castle maintainers
- **Related specs / ACT IDs:** `README.md`, `docs/SECURITY_AND_COMPLIANCE.md`, `ACT-036`, `ACT-055`, `ACT-056`, `ACT-057`, `ACT-111`

## Context

Levi's Castle uses `shakmaty 0.31.0` (`GPL-3.0-or-later`) and **Stockfish 19** (`GPL-3.0-or-later`), and is itself free, open-source, ad-free, and anti-proprietary-enclosure software. `AGPL-3.0-or-later` protects both client binaries and any future modified hosted services.

Distributing `GPL-3.0-or-later` / `AGPL-3.0-or-later` apps on Apple's iOS App Store creates well-known tension with GPLv3/AGPLv3 §6/§7 and Apple App Store Terms / FairPlay DRM restrictions.

## Options Considered

1. **MIT / Apache-2.0:** Incompatible with linking `GPL-3.0-or-later` (`shakmaty` / Stockfish 19).
2. **`GPL-3.0-only` allowed:** Unnecessary because `iced` (`MIT`) replaced `Slint`, and mixing `GPL-3.0-only` with `AGPL-3.0-or-later` increases legal complexity.
3. **`AGPL-3.0-or-later` with `GPL-3.0-only` excluded + iOS deferred:** Fully compatible with `GPL-3.0-or-later` (via the "or later" upgrade/compatibility path), `MPL-2.0`, `MIT`, `Apache-2.0`, `BSD-2/3`, `ISC`, `OFL-1.1`, `CC0-1.0`, and `Unicode-3.0`.

## Decision

1. Repository license is **`AGPL-3.0-or-later`**. The full verbatim FSF license text is checked in at [`/LICENSE`](../../LICENSE) (fetched verbatim from `https://www.gnu.org/licenses/agpl-3.0.txt`).
2. **`deny.toml`** allows `AGPL-3.0-or-later`, `GPL-3.0-or-later`, `MPL-2.0`, `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `OFL-1.1`, `CC0-1.0`, and `Unicode-3.0`. It explicitly **excludes / denies `GPL-3.0-only`**, `SSPL-1.0`, `BUSL-1.1`, `CC-BY-NC-*`, and `UNKNOWN`.
3. **iOS distribution is deferred** pending separate legal review of AGPLv3 §6/§7 and App Store DRM compatibility.
4. **Maia-3 weights (`maia3-5m.fp16.onnx`):** Verified `AGPL-3.0` (`10,755,531` B, SHA-256 `ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa`), documented in `THIRD_PARTY_NOTICES.md`, and pinned fail-closed in `assets/models/manifest.json` (`maia3_5m_fp16`).

## Consequences

- **Positive:** Clear, strong copyleft alignment with Stockfish 19, `shakmaty`, and Maia-3 (`AGPL-3.0`); verbatim `/LICENSE` checked in; automated `cargo deny check` catches disallowed licenses before merge.
- **Negative / Trade-offs:** No iOS build in v1.0.
- **Verification / Follow-up:** Run `cargo deny check licenses bans advisories sources` locally/CI once the Rust toolchain and lockfile run in CI (`Unverified` in sandbox).
