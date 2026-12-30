import {getApp, getApps, initializeApp, type FirebaseApp} from 'firebase/app';
import {
  GoogleAuthProvider,
  deleteUser,
  getAuth,
  onAuthStateChanged as fbOnAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut as fbSignOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  runTransaction,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import {
  PuzzleAttemptSchema,
  SavedGameSchema,
  UserProfileSchema,
  err,
  makeAppError,
  ok,
  type AuthPort,
  type AuthUser,
  type FirebasePublicConfig,
  type OfflineSyncItem,
  type PuzzleAttempt,
  type Result,
  type SavedGame,
  type SyncPort,
  type SyncPullResult,
  type UserProfile,
} from '../../packages/contracts/src/index.ts';

function mapFirebaseUser(user: User | null): AuthUser | null {
  if (!user) {
    return null;
  }
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoUrl: user.photoURL,
  };
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.round(val);
  }
  return Date.now();
}

export interface FirebaseRuntimeBundle {
  readonly configured: true;
  readonly auth: AuthPort;
  readonly sync: SyncPort;
}

export function createFirebaseRuntimeBundle(config: FirebasePublicConfig): FirebaseRuntimeBundle {
  const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(config);
  const auth: Auth = getAuth(app);
  const db: Firestore = getFirestore(app);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});

  const authPort: AuthPort = {
    configured: true,
    get currentUser() {
      return mapFirebaseUser(auth.currentUser);
    },
    onAuthStateChanged(listener) {
      return fbOnAuthStateChanged(auth, (u) => listener(mapFirebaseUser(u)));
    },
    async signInWithGoogle(): Promise<Result<AuthUser>> {
      try {
        const credential = await signInWithPopup(auth, provider);
        const mapped = mapFirebaseUser(credential.user);
        if (!mapped) {
          return err(makeAppError('AUTH_FAILED', 'Sign-in returned no user account.', false));
        }
        return ok(mapped);
      } catch (cause) {
        const code =
          typeof cause === 'object' && cause !== null && 'code' in cause
            ? String((cause as {code: unknown}).code)
            : '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return err(makeAppError('AUTH_CANCELLED', 'Sign-in was cancelled.', false, code));
        }
        return err(
          makeAppError(
            'AUTH_FAILED',
            'Google Sign-In failed. Confirm authorized domains and OAuth consent settings.',
            false,
            code || (cause instanceof Error ? cause.message : String(cause)),
          ),
        );
      }
    },
    async reauthenticateWithGoogle(): Promise<Result<AuthUser>> {
      const user = auth.currentUser;
      if (!user) {
        return err(makeAppError('AUTH_REQUIRED', 'Sign in before verifying your account.', false));
      }
      try {
        const credential = await reauthenticateWithPopup(user, provider);
        const mapped = mapFirebaseUser(credential.user);
        if (!mapped) {
          return err(
            makeAppError('AUTH_FAILED', 'Re-authentication returned no user account.', false),
          );
        }
        if (mapped.uid !== user.uid) {
          return err(
            makeAppError(
              'AUTH_FAILED',
              'You selected a different Google account. No cloud or account data was deleted.',
              false,
              'auth/user-mismatch',
            ),
          );
        }
        return ok(mapped);
      } catch (cause) {
        const code =
          typeof cause === 'object' && cause !== null && 'code' in cause
            ? String((cause as {code: unknown}).code)
            : '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return err(
            makeAppError(
              'AUTH_CANCELLED',
              'Re-authentication popup was closed. No cloud or account data was deleted.',
              false,
              code,
            ),
          );
        }
        if (code === 'auth/user-mismatch') {
          return err(
            makeAppError(
              'AUTH_FAILED',
              'Please choose the same Google account you are currently signed in with. No cloud or account data was deleted.',
              false,
              code,
            ),
          );
        }
        return err(
          makeAppError(
            'AUTH_FAILED',
            'Could not re-authenticate with Google. No cloud or account data was deleted.',
            false,
            code || (cause instanceof Error ? cause.message : String(cause)),
          ),
        );
      }
    },
    async signOut(): Promise<Result<void>> {
      try {
        await fbSignOut(auth);
        return ok(undefined);
      } catch (cause) {
        return err(
          makeAppError(
            'AUTH_FAILED',
            'Could not sign out cleanly.',
            true,
            cause instanceof Error ? cause.message : String(cause),
          ),
        );
      }
    },
    async deleteCurrentAccount(): Promise<Result<void>> {
      const user = auth.currentUser;
      if (!user) {
        return err(makeAppError('AUTH_REQUIRED', 'Sign in before deleting an account.', false));
      }
      try {
        await deleteUser(user);
        return ok(undefined);
      } catch (cause) {
        const code =
          typeof cause === 'object' && cause !== null && 'code' in cause
            ? String((cause as {code: unknown}).code)
            : '';
        if (code === 'auth/requires-recent-login') {
          return err(
            makeAppError(
              'AUTH_REQUIRES_RECENT_LOGIN',
              'Please re-authenticate with Google before deleting your account.',
              false,
              code,
            ),
          );
        }
        return err(
          makeAppError(
            'AUTH_FAILED',
            'Account deletion failed. You may need to sign in again first.',
            false,
            code || (cause instanceof Error ? cause.message : String(cause)),
          ),
        );
      }
    },
  };

  const syncPort: SyncPort = {
    configured: true,
    async pushItem(uid: string, item: OfflineSyncItem): Promise<Result<void>> {
      try {
        if (item.entity.entityType === 'profile') {
          const p = item.entity.payload;
          const ref = doc(db, 'users', uid);
          await runTransaction(db, async (tx) => {
            const existing = await tx.get(ref);
            if (!existing.exists()) {
              tx.set(ref, {
                uid,
                displayName: p.displayName,
                photoUrl: p.photoUrl,
                puzzleRating: p.puzzleRating,
                puzzleStreak: p.puzzleStreak,
                bestPuzzleStreak: p.bestPuzzleStreak,
                preferences: p.preferences,
                schemaVersion: p.schemaVersion,
                version: 1,
                createdAt: Timestamp.fromMillis(p.createdAtMs),
                updatedAt: Timestamp.fromMillis(p.updatedAtMs),
              });
            } else {
              const data = existing.data();
              const prevVersion = typeof data.version === 'number' ? data.version : 1;
              const prevSchema = typeof data.schemaVersion === 'number' ? data.schemaVersion : 1;
              tx.set(ref, {
                uid,
                displayName: p.displayName,
                photoUrl: p.photoUrl,
                puzzleRating: p.puzzleRating,
                puzzleStreak: p.puzzleStreak,
                bestPuzzleStreak: p.bestPuzzleStreak,
                preferences: p.preferences,
                schemaVersion: Math.max(prevSchema, p.schemaVersion),
                version: prevVersion + 1,
                createdAt: data.createdAt ?? Timestamp.fromMillis(p.createdAtMs),
                updatedAt: Timestamp.fromMillis(p.updatedAtMs),
              });
            }
          });
          return ok(undefined);
        }

        if (item.entity.entityType === 'game') {
          const g = item.entity.payload;
          const ref = doc(db, 'users', uid, 'games', g.id);
          await runTransaction(db, async (tx) => {
            const existing = await tx.get(ref);
            if (!existing.exists()) {
              tx.set(ref, {
                id: g.id,
                uid,
                mode: g.mode,
                status: g.status,
                result: g.result,
                playerColor: g.playerColor,
                botDifficulty: g.botDifficulty,
                fen: g.fen,
                pgn: g.pgn,
                moveCount: g.moveCount,
                schemaVersion: g.schemaVersion,
                version: 1,
                createdAt: Timestamp.fromMillis(g.createdAtMs),
                updatedAt: Timestamp.fromMillis(g.updatedAtMs),
              });
            } else {
              const data = existing.data();
              const prevVersion = typeof data.version === 'number' ? data.version : 1;
              const prevSchema = typeof data.schemaVersion === 'number' ? data.schemaVersion : 1;
              tx.set(ref, {
                id: g.id,
                uid,
                mode: g.mode,
                status: g.status,
                result: g.result,
                playerColor: g.playerColor,
                botDifficulty: g.botDifficulty,
                fen: g.fen,
                pgn: g.pgn,
                moveCount: g.moveCount,
                schemaVersion: Math.max(prevSchema, g.schemaVersion),
                version: prevVersion + 1,
                createdAt: data.createdAt ?? Timestamp.fromMillis(g.createdAtMs),
                updatedAt: Timestamp.fromMillis(g.updatedAtMs),
              });
            }
          });
          return ok(undefined);
        }

        const a = item.entity.payload;
        const ref = doc(db, 'users', uid, 'puzzleAttempts', a.id);
        await setDoc(ref, {
          id: a.id,
          uid,
          puzzleId: a.puzzleId,
          solved: a.solved,
          ratingBefore: a.ratingBefore,
          ratingAfter: a.ratingAfter,
          durationMs: a.durationMs,
          idempotencyKey: a.idempotencyKey,
          schemaVersion: a.schemaVersion,
          attemptedAt: Timestamp.fromMillis(a.attemptedAtMs),
        });
        return ok(undefined);
      } catch (cause) {
        return err(
          makeAppError(
            'NETWORK_ERROR',
            'Could not sync change to Cloud Firestore.',
            true,
            cause instanceof Error ? cause.message : String(cause),
          ),
        );
      }
    },

    async pullWorkspace(uid: string): Promise<Result<SyncPullResult>> {
      try {
        const profileSnap = await getDoc(doc(db, 'users', uid));
        let profile: UserProfile | null = null;
        if (profileSnap.exists()) {
          const d = profileSnap.data();
          const parsed = UserProfileSchema.safeParse({
            uid: d.uid,
            displayName: d.displayName ?? null,
            photoUrl: d.photoUrl ?? null,
            puzzleRating: d.puzzleRating,
            puzzleStreak: d.puzzleStreak,
            bestPuzzleStreak: d.bestPuzzleStreak,
            preferences: d.preferences,
            schemaVersion: d.schemaVersion,
            version: d.version,
            createdAtMs: toMs(d.createdAt),
            updatedAtMs: toMs(d.updatedAt),
          });
          if (parsed.success) {
            profile = parsed.data;
          }
        }

        const gamesSnap = await getDocs(collection(db, 'users', uid, 'games'));
        const games: SavedGame[] = [];
        for (const row of gamesSnap.docs) {
          const d = row.data();
          const parsed = SavedGameSchema.safeParse({
            id: d.id,
            uid: d.uid,
            mode: d.mode,
            status: d.status,
            result: d.result,
            playerColor: d.playerColor,
            botDifficulty: d.botDifficulty ?? null,
            fen: d.fen,
            pgn: d.pgn,
            moveCount: d.moveCount,
            schemaVersion: d.schemaVersion,
            version: d.version,
            createdAtMs: toMs(d.createdAt),
            updatedAtMs: toMs(d.updatedAt),
          });
          if (parsed.success) {
            games.push(parsed.data);
          }
        }

        const attemptsSnap = await getDocs(collection(db, 'users', uid, 'puzzleAttempts'));
        const puzzleAttempts: PuzzleAttempt[] = [];
        for (const row of attemptsSnap.docs) {
          const d = row.data();
          const parsed = PuzzleAttemptSchema.safeParse({
            id: d.id,
            uid: d.uid,
            puzzleId: d.puzzleId,
            solved: d.solved,
            ratingBefore: d.ratingBefore,
            ratingAfter: d.ratingAfter,
            durationMs: d.durationMs,
            idempotencyKey: d.idempotencyKey,
            schemaVersion: d.schemaVersion,
            attemptedAtMs: toMs(d.attemptedAt),
          });
          if (parsed.success) {
            puzzleAttempts.push(parsed.data);
          }
        }

        return ok({profile, games, puzzleAttempts});
      } catch (cause) {
        return err(
          makeAppError(
            'NETWORK_ERROR',
            'Could not load synced data from Cloud Firestore.',
            true,
            cause instanceof Error ? cause.message : String(cause),
          ),
        );
      }
    },

    async deleteUserCloudData(uid: string): Promise<Result<void>> {
      try {
        const gamesSnap = await getDocs(collection(db, 'users', uid, 'games'));
        for (const row of gamesSnap.docs) {
          await deleteDoc(row.ref);
        }
        const attemptsSnap = await getDocs(collection(db, 'users', uid, 'puzzleAttempts'));
        for (const row of attemptsSnap.docs) {
          await deleteDoc(row.ref);
        }
        await deleteDoc(doc(db, 'users', uid));
        return ok(undefined);
      } catch (cause) {
        return err(
          makeAppError(
            'NETWORK_ERROR',
            'Could not delete all cloud records before removing account.',
            false,
            cause instanceof Error ? cause.message : String(cause),
          ),
        );
      }
    },
  };

  return {configured: true, auth: authPort, sync: syncPort};
}
