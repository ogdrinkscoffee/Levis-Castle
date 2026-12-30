import type {
  OfflineSyncEntity,
  OfflineSyncItem,
  PuzzleAttempt,
  SavedGame,
  SyncItemStatus,
} from '../../contracts/src/index.ts';

const MAX_ATTEMPTS = 5;
const BASE_BACKOFF_MS = 2000;
const MAX_BACKOFF_MS = 60_000;

export function buildIdempotencyKey(entity: OfflineSyncEntity): string {
  switch (entity.entityType) {
    case 'profile':
      return `profile:${entity.payload.uid}:v${entity.payload.version}`;
    case 'game':
      return `game:${entity.payload.id}:v${entity.payload.version}`;
    case 'puzzleAttempt':
      return entity.payload.idempotencyKey;
  }
}

export function enqueueSyncItem(
  queue: readonly OfflineSyncItem[],
  entity: OfflineSyncEntity,
  nowMs: number,
  itemId: string,
): OfflineSyncItem[] {
  const idempotencyKey = buildIdempotencyKey(entity);
  const existing = queue.some((item) => item.idempotencyKey === idempotencyKey);
  if (existing) {
    return [...queue];
  }

  const next: OfflineSyncItem = {
    id: itemId,
    idempotencyKey,
    status: 'queued',
    attempts: 0,
    nextRetryAtMs: nowMs,
    lastError: null,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    entity,
  };

  // Deduplicate older queued/retry_wait profile or game versions only when same id
  // and newer version supersedes them; keep unrelated in-flight (running) items intact
  // and keep puzzle attempts strictly append-only.
  const compacted = queue.filter((item) => {
    if (item.status === 'succeeded') {
      return false;
    }
    if (item.status === 'running') {
      return true;
    }
    if (entity.entityType === 'profile' && item.entity.entityType === 'profile') {
      return item.entity.payload.uid !== entity.payload.uid;
    }
    if (entity.entityType === 'game' && item.entity.entityType === 'game') {
      return item.entity.payload.id !== entity.payload.id;
    }
    return true;
  });

  return [...compacted, next];
}

export function computeRetryDelayMs(attempts: number): number {
  const exp = Math.max(0, Math.min(attempts - 1, 6));
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** exp);
}

export function selectDueSyncItems(
  queue: readonly OfflineSyncItem[],
  nowMs: number,
): readonly OfflineSyncItem[] {
  return queue.filter(
    (item) =>
      (item.status === 'queued' || item.status === 'retry_wait') &&
      item.nextRetryAtMs <= nowMs,
  );
}

export function transitionSyncItem(
  queue: readonly OfflineSyncItem[],
  itemId: string,
  nextStatus: SyncItemStatus,
  nowMs: number,
  errorMessage?: string,
  retryable = true,
): OfflineSyncItem[] {
  return queue.map((item) => {
    if (item.id !== itemId) {
      return item;
    }
    if (nextStatus === 'running') {
      return {
        ...item,
        status: 'running',
        attempts: item.attempts + 1,
        updatedAtMs: nowMs,
        lastError: null,
      };
    }
    if (nextStatus === 'succeeded') {
      return {
        ...item,
        status: 'succeeded',
        updatedAtMs: nowMs,
        lastError: null,
      };
    }
    if (nextStatus === 'cancelled') {
      return {
        ...item,
        status: 'cancelled',
        updatedAtMs: nowMs,
      };
    }
    const exhausted = item.attempts >= MAX_ATTEMPTS || !retryable;
    const status: SyncItemStatus = exhausted ? 'failed' : 'retry_wait';
    return {
      ...item,
      status,
      nextRetryAtMs: exhausted ? item.nextRetryAtMs : nowMs + computeRetryDelayMs(item.attempts),
      lastError: (errorMessage ?? 'Sync attempt failed').slice(0, 300),
      updatedAtMs: nowMs,
    };
  });
}

export function countPendingSyncItems(queue: readonly OfflineSyncItem[]): number {
  return queue.filter(
    (item) =>
      item.status === 'queued' || item.status === 'retry_wait' || item.status === 'running',
  ).length;
}

export function pruneSucceededItems(queue: readonly OfflineSyncItem[]): OfflineSyncItem[] {
  return queue.filter((item) => item.status !== 'succeeded');
}

function isPendingStatus(status: SyncItemStatus): boolean {
  return status === 'queued' || status === 'retry_wait' || status === 'running';
}

/**
 * Deterministic merge of local and cloud games by `id`.
 * - Local-only games are always preserved.
 * - Cloud-only games are always added.
 * - If a game has a pending local mutation in `syncQueue`, the local copy wins so
 *   unsynced moves are never silently overwritten by a stale cloud pull.
 * - Otherwise higher integer `version` wins; ties break by newer `updatedAtMs`,
 *   higher `moveCount`, and finally the cloud copy so all devices converge identically.
 */
export function mergeGames(
  localGames: readonly SavedGame[],
  cloudGames: readonly SavedGame[],
  syncQueue: readonly OfflineSyncItem[] = [],
  maxGames = 200,
): SavedGame[] {
  const pendingGameIds = new Set<string>();
  for (const item of syncQueue) {
    if (item.entity.entityType === 'game' && isPendingStatus(item.status)) {
      pendingGameIds.add(item.entity.payload.id);
    }
  }

  const mergedById = new Map<string, SavedGame>();
  for (const local of localGames) {
    mergedById.set(local.id, local);
  }

  for (const cloud of cloudGames) {
    const local = mergedById.get(cloud.id);
    if (!local) {
      mergedById.set(cloud.id, cloud);
      continue;
    }
    if (pendingGameIds.has(cloud.id)) {
      continue;
    }
    if (cloud.version > local.version) {
      mergedById.set(cloud.id, cloud);
    } else if (cloud.version < local.version) {
      continue;
    } else if (cloud.updatedAtMs > local.updatedAtMs) {
      mergedById.set(cloud.id, cloud);
    } else if (cloud.updatedAtMs < local.updatedAtMs) {
      continue;
    } else if (cloud.moveCount > local.moveCount) {
      mergedById.set(cloud.id, cloud);
    } else if (cloud.moveCount < local.moveCount) {
      continue;
    } else {
      // Final deterministic tie-breaker: prefer cloud snapshot.
      mergedById.set(cloud.id, cloud);
    }
  }

  const sorted = [...mergedById.values()].sort((a, b) => {
    if (b.updatedAtMs !== a.updatedAtMs) {
      return b.updatedAtMs - a.updatedAtMs;
    }
    return a.id.localeCompare(b.id);
  });

  if (sorted.length <= maxGames) {
    return sorted;
  }

  // Never evict a game with a pending unsynced mutation when capping history size.
  const kept: SavedGame[] = [];
  const overflowCandidates: SavedGame[] = [];
  for (const game of sorted) {
    if (pendingGameIds.has(game.id)) {
      kept.push(game);
    } else {
      overflowCandidates.push(game);
    }
  }
  const remainingSlots = Math.max(0, maxGames - kept.length);
  const combined = [...kept, ...overflowCandidates.slice(0, remainingSlots)];
  combined.sort((a, b) => {
    if (b.updatedAtMs !== a.updatedAtMs) {
      return b.updatedAtMs - a.updatedAtMs;
    }
    return a.id.localeCompare(b.id);
  });
  return combined;
}

/**
 * Deduplicates append-only puzzle attempts by `id` and `idempotencyKey`,
 * keeping local-only unsynced attempts intact.
 */
export function mergePuzzleAttempts(
  localAttempts: readonly PuzzleAttempt[],
  cloudAttempts: readonly PuzzleAttempt[],
  maxAttempts = 500,
): PuzzleAttempt[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const merged: PuzzleAttempt[] = [];

  for (const attempt of [...cloudAttempts, ...localAttempts]) {
    if (seenIds.has(attempt.id) || seenKeys.has(attempt.idempotencyKey)) {
      continue;
    }
    seenIds.add(attempt.id);
    seenKeys.add(attempt.idempotencyKey);
    merged.push(attempt);
  }

  merged.sort((a, b) => {
    if (b.attemptedAtMs !== a.attemptedAtMs) {
      return b.attemptedAtMs - a.attemptedAtMs;
    }
    return a.id.localeCompare(b.id);
  });

  return merged.slice(0, maxAttempts);
}

/**
 * Applies results of an async flush onto the latest live queue without dropping
 * brand-new items enqueued while network requests were in flight.
 */
export function reconcileSyncQueueAfterFlush(
  currentQueue: readonly OfflineSyncItem[],
  processedById: ReadonlyMap<string, OfflineSyncItem>,
): OfflineSyncItem[] {
  const next: OfflineSyncItem[] = [];
  for (const item of currentQueue) {
    const updated = processedById.get(item.id);
    if (!updated) {
      next.push(item);
      continue;
    }
    if (updated.status !== 'succeeded') {
      next.push(updated);
    }
  }
  return next;
}

