import {
  LocalWorkspaceSnapshotSchema,
  createInitialLocalSnapshot,
  err,
  makeAppError,
  ok,
  type LocalWorkspaceSnapshot,
  type Result,
  type StoragePort,
} from '../../packages/contracts/src/index.ts';

const STORAGE_KEY = 'levis_rook_workspace_v1';

export class LocalWorkspaceStore implements StoragePort {
  load(): Result<LocalWorkspaceSnapshot> {
    if (typeof window === 'undefined' || !window.localStorage) {
      return ok(createInitialLocalSnapshot());
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return ok(createInitialLocalSnapshot());
      }
      const parsedJson: unknown = JSON.parse(raw);
      const validated = LocalWorkspaceSnapshotSchema.safeParse(parsedJson);
      if (!validated.success) {
        return err(
          makeAppError(
            'STORAGE_ERROR',
            'Saved local data was incompatible with this version and needs a reset.',
            false,
            validated.error.issues[0]?.message,
          ),
        );
      }
      return ok(validated.data);
    } catch (cause) {
      return err(
        makeAppError(
          'STORAGE_ERROR',
          'Could not read local saved data.',
          false,
          cause instanceof Error ? cause.message : String(cause),
        ),
      );
    }
  }

  save(snapshot: LocalWorkspaceSnapshot): Result<void> {
    const validated = LocalWorkspaceSnapshotSchema.safeParse(snapshot);
    if (!validated.success) {
      return err(
        makeAppError(
          'VALIDATION_ERROR',
          'Refused to save invalid workspace state.',
          false,
          validated.error.issues[0]?.message,
        ),
      );
    }
    if (typeof window === 'undefined' || !window.localStorage) {
      return ok(undefined);
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(validated.data));
      return ok(undefined);
    } catch (cause) {
      return err(
        makeAppError(
          'STORAGE_ERROR',
          'Could not persist workspace data to local storage.',
          true,
          cause instanceof Error ? cause.message : String(cause),
        ),
      );
    }
  }

  clear(): Result<void> {
    if (typeof window === 'undefined' || !window.localStorage) {
      return ok(undefined);
    }
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      return ok(undefined);
    } catch (cause) {
      return err(
        makeAppError(
          'STORAGE_ERROR',
          'Could not clear local saved data.',
          false,
          cause instanceof Error ? cause.message : String(cause),
        ),
      );
    }
  }
}

export const localStore = new LocalWorkspaceStore();
