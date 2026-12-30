# `apps/web` — Desktop Web Client (Phase 0 Skeleton)

- **Stack:** React + Vite + TypeScript + Firebase JS SDK (`firebase` — confirm exact pinned version at install time, currently `13.5.1` line).
- **Auth:** Google Sign-In via `signInWithPopup` on desktop (or custom `authDomain` / `/__/auth` proxy if using `signInWithRedirect` to avoid third-party cookie issues).
- **Data:** Talks directly to Firebase Auth + Cloud Firestore under strict UID-scoped `firestore.rules` + App Check. Treat Firebase Web config as public project identifiers — never put server secrets in `VITE_*`.
- **Modes (v1):** Accounts (profile, cross-device history/progress sync, puzzle rating & streaks, saved games), vs Bots, Pass & Play (local 2P), Puzzles. **No real-time multiplayer, WebSockets, matchmaking, or live network clocks in v1.**
- **Status:** Phase 0 skeleton only. The existing root Vite starter (`src/`, `index.html`, `vite.config.ts`) remains intact until Phase 1 migration.
