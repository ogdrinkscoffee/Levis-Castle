# `packages/contracts` — Shared Schemas & Sync DTOs (Phase 0 Skeleton)

- **Purpose:** Single source of truth shared across `apps/web`, `apps/mobile`, and optional `apps/api`:
  - Cloud Firestore document schemas (`users/{uid}`, `users/{uid}/games/{gameId}`, `users/{uid}/puzzleAttempts/{attemptId}`) aligned with `firestore.rules`.
  - Allowlist runtime validators (e.g., Zod, to be pinned at install time) rejecting unknown fields.
  - Canonical `LoadState`, `AppError`, `Result<T>`, and offline gameplay sync queue DTOs.
- **Constraint:** No platform SDKs, DOM, or Firebase runtime initialization inside this package.
- **Status:** Phase 0 skeleton only — no code or dependencies installed yet.
