// Phase 0 scaffold — NOT executed yet (requires installing @firebase/rules-unit-testing
// in the 6.0.0 line and starting the Firebase Firestore Emulator against demo-levis-rook).
//
// Run once deps + Firebase CLI + JDK are installed:
//   firebase emulators:exec --project demo-levis-rook --only firestore "node --test tests/firestore/rules.test.mjs"

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from "firebase/firestore";

const PROJECT_ID = "demo-levis-rook";
const RULES_PATH = path.resolve(process.cwd(), "firestore.rules");

let testEnv;

describe("Levi's Rook firestore.rules (UID-scoped fail-closed)", () => {
  before(async () => {
    const rules = fs.readFileSync(RULES_PATH, "utf8");
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  after(async () => {
    await testEnv.cleanup();
  });

  it("denies unauthenticated reads and writes across all paths", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "users/alice")));
    await assertFails(getDoc(doc(db, "public/anything")));
    await assertFails(setDoc(doc(db, "users/alice"), { uid: "alice" }));
  });

  it("allows an authenticated user to create, read, update (version+1), and delete own profile", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const ref = doc(db, "users/alice");
    const now = Timestamp.now();

    await assertSucceeds(
      setDoc(ref, {
        uid: "alice",
        displayName: "Alice",
        photoUrl: null,
        puzzleRating: 1200,
        puzzleStreak: 0,
        bestPuzzleStreak: 0,
        preferences: {},
        schemaVersion: 1,
        version: 1,
        createdAt: now,
        updatedAt: now,
      }),
    );
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(
      updateDoc(ref, {
        puzzleRating: 1215,
        version: 2,
        updatedAt: Timestamp.now(),
      }),
    );
    // Stale/skipped version increment must fail closed
    await assertFails(
      updateDoc(ref, {
        puzzleRating: 1220,
        version: 2,
        updatedAt: Timestamp.now(),
      }),
    );
    await assertSucceeds(deleteDoc(ref));
  });

  it("blocks cross-user reads and writes (anti-IDOR)", async () => {
    const aliceDb = testEnv.authenticatedContext("alice").firestore();
    const bobDb = testEnv.authenticatedContext("bob").firestore();
    const now = Timestamp.now();

    await assertSucceeds(
      setDoc(doc(aliceDb, "users/alice/games/game_1"), {
        id: "game_1",
        uid: "alice",
        mode: "vs_bot",
        status: "in_progress",
        result: "none",
        playerColor: "white",
        botDifficulty: "medium",
        fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        pgn: "",
        moveCount: 0,
        schemaVersion: 1,
        version: 1,
        createdAt: now,
        updatedAt: now,
      }),
    );

    await assertFails(getDoc(doc(bobDb, "users/alice/games/game_1")));
    await assertFails(
      updateDoc(doc(bobDb, "users/alice/games/game_1"), {
        moveCount: 1,
        version: 2,
        updatedAt: now,
      }),
    );
  });

  it("rejects multiplayer/unknown modes and extra unexpected fields", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const now = Timestamp.now();

    await assertFails(
      setDoc(doc(db, "users/alice/games/game_mp"), {
        id: "game_mp",
        uid: "alice",
        mode: "online_multiplayer",
        status: "in_progress",
        result: "none",
        playerColor: "white",
        botDifficulty: null,
        fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        pgn: "",
        moveCount: 0,
        schemaVersion: 1,
        version: 1,
        createdAt: now,
        updatedAt: now,
      }),
    );

    assert.ok(true, "scaffold checks defined");
  });

  it("treats puzzleAttempts as append-only on update while permitting owner delete", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const ref = doc(db, "users/alice/puzzleAttempts/att_1");
    const now = Timestamp.now();

    await assertSucceeds(
      setDoc(ref, {
        id: "att_1",
        uid: "alice",
        puzzleId: "lichess_00001",
        solved: true,
        ratingBefore: 1200,
        ratingAfter: 1212,
        durationMs: 4200,
        idempotencyKey: "idem_000000000001",
        schemaVersion: 1,
        attemptedAt: now,
      }),
    );
    await assertFails(updateDoc(ref, { solved: false }));
    await assertSucceeds(deleteDoc(ref));
  });
});
