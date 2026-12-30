# `apps/api` — Optional Thin Express API (Phase 0 Skeleton)

- **Stack:** Express + TypeScript (optional / future server-verified endpoints only).
- **Intended Scope:** Future server-verified endpoints using `firebase-admin` (`verifyIdToken`) or offline puzzle tooling.
- **Non-Goal in v1:** Web and mobile clients talk directly to Firebase Auth + Cloud Firestore under strict UID-scoped `firestore.rules`. **No real-time multiplayer, WebSockets, matchmaking, or live network clocks in v1.**
- **Secrets Hygiene:** Service-account JSONs and Admin credentials never enter Git or client bundles.
- **Status:** Phase 0 skeleton only — no server code or `firebase-admin` dependency installed yet.
