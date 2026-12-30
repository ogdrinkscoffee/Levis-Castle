export type SyncItemStatus =
  | 'queued'
  | 'running'
  | 'retry_wait'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export type AppErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_UNCONFIGURED'
  | 'AUTH_REQUIRED'
  | 'AUTH_REQUIRES_RECENT_LOGIN'
  | 'AUTH_CANCELLED'
  | 'AUTH_FAILED'
  | 'STORAGE_ERROR'
  | 'CONFLICT_ERROR'
  | 'NETWORK_ERROR'
  | 'ILLEGAL_MOVE'
  | 'PUZZLE_DATA_ERROR'
  | 'UNKNOWN_ERROR'
  | 'ABORTED'
  | 'ENGINE_NOT_INSTALLED'
  | 'PACK_INTEGRITY_ERROR'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'SYNC_TIMEOUT'
  | 'TIMEOUT'
  | 'INVALID_FEN';


export interface AppError {
  readonly code: AppErrorCode;
  readonly message: string;
  readonly retryable: boolean;
  readonly detail?: string;
}

export type Result<T, E = AppError> =
  | {readonly ok: true; readonly value: T}
  | {readonly ok: false; readonly error: E};

export type LoadState<T> =
  | {readonly status: 'idle'}
  | {readonly status: 'loading'}
  | {readonly status: 'ready'; readonly data: T}
  | {readonly status: 'error'; readonly error: AppError};

export function ok<T>(value: T): Result<T, never> {
  return {ok: true, value};
}

export function err<E = AppError>(error: E): Result<never, E> {
  return {ok: false, error};
}

export function makeAppError(
  code: AppErrorCode,
  message: string,
  retryable = false,
  detail?: string,
): AppError {
  return detail ? {code, message, retryable, detail} : {code, message, retryable};
}
