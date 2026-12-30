import type {
  LocalWorkspaceSnapshot,
  OfflineSyncItem,
  PuzzleAttempt,
  SavedGame,
  UserProfile,
} from './schemas.ts';
import type {Result} from './state.ts';

export interface FirebasePublicConfig {
  readonly apiKey: string;
  readonly authDomain: string;
  readonly projectId: string;
  readonly storageBucket: string;
  readonly messagingSenderId: string;
  readonly appId: string;
}

export interface AuthUser {
  readonly uid: string;
  readonly displayName: string | null;
  readonly email: string | null;
  readonly photoUrl: string | null;
}

export interface AuthPort {
  readonly configured: boolean;
  readonly currentUser: AuthUser | null;
  onAuthStateChanged(listener: (user: AuthUser | null) => void): () => void;
  signInWithGoogle(): Promise<Result<AuthUser>>;
  reauthenticateWithGoogle(): Promise<Result<AuthUser>>;
  signOut(): Promise<Result<void>>;
  deleteCurrentAccount(): Promise<Result<void>>;
}

export interface SyncPullResult {
  readonly profile: UserProfile | null;
  readonly games: readonly SavedGame[];
  readonly puzzleAttempts: readonly PuzzleAttempt[];
}

export interface SyncPort {
  readonly configured: boolean;
  pushItem(uid: string, item: OfflineSyncItem): Promise<Result<void>>;
  pullWorkspace(uid: string): Promise<Result<SyncPullResult>>;
  deleteUserCloudData(uid: string): Promise<Result<void>>;
}

export interface StoragePort {
  load(): Result<LocalWorkspaceSnapshot>;
  save(snapshot: LocalWorkspaceSnapshot): Result<void>;
  clear(): Result<void>;
}

export type EngineKind = 'pure-ts' | 'stockfish-19' | 'maia-2';
export type EngineLifecycleState = 'not_installed' | 'downloading' | 'installing' | 'verifying' | 'ready' | 'error';

export interface MultiPvLine {
  readonly rank: 1 | 2 | 3 | 4 | 5;
  readonly scoreCp: number;
  readonly mate: number | null;
  readonly depth: number;
  readonly nodes?: number;
  readonly nps?: number;
  readonly uci: string;
  readonly san: string;
  readonly pvUci: readonly string[];
  readonly pvSan: readonly string[];
}

export interface EngineMoveRequest {
  readonly fen: string;
  readonly historyPgn?: string;
  readonly difficulty?: 'beginner' | 'casual' | 'club' | 'master' | null;
  readonly botProfileId?: string | null;
  readonly targetElo?: number | null;
  readonly playstyle?: string | null;
  readonly seed?: number;
  readonly moveTimeMs?: number;
  readonly movetimeMs?: number;
  readonly uncapped?: boolean;
}

export interface EngineMoveResult {
  readonly uci: string;
  readonly san: string;
  readonly from: string;
  readonly to: string;
  readonly promotion?: 'q' | 'r' | 'b' | 'n';
  readonly scoreCp: number;
  readonly mate: number | null;
  readonly depth: number;
  readonly nodes?: number;
  readonly nps?: number;
  readonly engineKind: EngineKind;
}

export interface EngineEvalRequest {
  readonly fen: string;
  readonly historyPgn?: string;
  readonly depth?: number;
  readonly multiPv?: number;
  readonly timeoutMs?: number;
  readonly movetimeMs?: number;
}

export interface EngineEvalResult {
  readonly scoreCp: number;
  readonly mate: number | null;
  readonly depth: number;
  readonly nodes?: number;
  readonly nps?: number;
  readonly bestMoveUci: string | null;
  readonly bestMoveSan: string | null;
  readonly lines: readonly MultiPvLine[];
  readonly engineKind: EngineKind;
}

export interface EngineProvider {
  readonly kind: EngineKind;
  readonly label: string;
  getLifecycleState(): EngineLifecycleState;
  chooseMove(request: EngineMoveRequest, signal?: AbortSignal): Promise<Result<EngineMoveResult | null>>;
  evaluatePosition(request: EngineEvalRequest, signal?: AbortSignal): Promise<Result<EngineEvalResult>>;
  dispose(): void;
}

export type PackId = 'stockfish-19-lite' | 'maia-2-blitz';

export interface PackAssetEntry {
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly contentType: string;
}

export interface PackManifestEntry {
  readonly id: PackId;
  readonly name: string;
  readonly version: string;
  readonly license: string;
  readonly sourceUrl: string;
  readonly totalBytes: number;
  readonly description: string;
  readonly availability: 'bundled_fetch' | 'auto_or_import' | 'user_onnx_import';
  readonly assets: readonly PackAssetEntry[];
}

export interface PackRuntimeState {
  readonly id: PackId;
  readonly status: 'not_installed' | 'downloading' | 'installing' | 'verifying' | 'installed' | 'error';
  readonly progressPct: number;
  readonly installedBytes: number;
  readonly verifiedAtMs: number | null;
  readonly version: string | null;
  readonly customFileName?: string | null;
  readonly storageMode?: 'cache' | 'memory' | null;
  readonly errorMessage: string | null;
}


