# Firestore Rules Emulator Test Scaffold (`demo-levis-rook`)

**Status:** `Unverified` — Phase 0 scaffold only. Dependencies (`@firebase/rules-unit-testing` in the `6.0.0` line and `firebase`) are intentionally **not** installed yet.

## How to Run (Once Dependencies & Firebase CLI + JDK Are Installed)

```sh
firebase emulators:exec --project demo-levis-rook --only firestore "node --test tests/firestore/rules.test.mjs"
```

Never point emulator tests at a live Firebase project ID. Always use the `demo-*` prefix (`demo-levis-rook`).
